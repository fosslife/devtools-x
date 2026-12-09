pub mod ping {
  use serde::{Deserialize, Serialize};
  use std::{net::IpAddr, time::Duration};
  use surge_ping::{Client, Config, IcmpPacket, PingIdentifier, PingSequence, ICMP};
  use tauri::{Emitter, Runtime};
  use tokio::time;

  #[derive(Debug, Clone, Deserialize, Serialize)]
  struct Response {
    size: usize,
    source: std::net::IpAddr,
    sequence: u16,
    ttl: Option<u8>,
    time: u128,
  }

  #[derive(Debug, Clone, Deserialize, Serialize)]
  struct Summary {
    host: String,
    transmitted: usize,
    received: usize,
    min: Option<f64>,
    avg: Option<f64>,
    max: Option<f64>,
    mdev: Option<f64>,
  }

  #[derive(Default, Debug)]
  struct Answer {
    host: String,
    transmitted: usize,
    received: usize,
    durations: Vec<Duration>,
  }
  impl Answer {
    fn new(host: &str) -> Answer {
      Answer {
        host: host.to_owned(),
        transmitted: 0,
        received: 0,
        durations: Vec::new(),
      }
    }

    fn update(&mut self, dur: Option<Duration>) {
      match dur {
        Some(dur) => {
          self.transmitted += 1;
          self.received += 1;
          self.durations.push(dur);
        }
        None => self.transmitted += 1,
      }
    }

    fn min(&self) -> Option<f64> {
      let min = self
        .durations
        .iter()
        .min()
        .map(|dur| dur.as_secs_f64() * 1000f64);
      min
    }

    fn max(&self) -> Option<f64> {
      let max = self
        .durations
        .iter()
        .max()
        .map(|dur| dur.as_secs_f64() * 1000f64);
      max
    }

    fn avg(&self) -> Option<f64> {
      let sum: Duration = self.durations.iter().sum();
      let avg = sum
        .checked_div(self.durations.iter().len() as u32)
        .map(|dur| dur.as_secs_f64() * 1000f64);
      avg
    }

    fn mdev(&self) -> Option<f64> {
      if let Some(avg) = self.avg() {
        let tmp_sum = self.durations.iter().fold(0_f64, |acc, x| {
          acc + x.as_secs_f64() * x.as_secs_f64() * 1000000f64
        });
        let tmdev = tmp_sum / self.durations.iter().len() as f64 - avg * avg;
        Some(tmdev.sqrt())
      } else {
        None
      }
    }

    fn output(&self) -> Summary {
      // With no replies, the round-trip stats are None and are sent to the UI as null.
      Summary {
        host: self.host.clone(),
        transmitted: self.transmitted,
        received: self.received,
        min: self.min(),
        avg: self.avg(),
        max: self.max(),
        mdev: self.mdev(),
      }
    }
  }

  /// Accepts a bare hostname or an IP address. URLs (with a scheme, port or path) are rejected.
  fn parse_host(input: &str) -> Result<Host, String> {
    let input = input.trim();
    if let Ok(ip) = input.parse::<IpAddr>() {
      return Ok(Host::Ip(ip));
    }
    let valid = !input.is_empty()
      && input.len() <= 253
      && input.split('.').all(|label| {
        !label.is_empty()
          && label.len() <= 63
          && !label.starts_with('-')
          && !label.ends_with('-')
          && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
      });
    if valid {
      Ok(Host::Name(input.to_owned()))
    } else {
      Err("Enter a hostname or IP address, like github.com or 1.1.1.1".to_owned())
    }
  }

  #[derive(Debug, PartialEq)]
  enum Host {
    Ip(IpAddr),
    Name(String),
  }

  async fn resolve(host: Host) -> Result<IpAddr, String> {
    match host {
      Host::Ip(ip) => Ok(ip),
      Host::Name(name) => tokio::net::lookup_host(format!("{name}:0"))
        .await
        .map_err(|e| format!("Couldn't resolve {name}: {e}"))?
        .next()
        .map(|addr| addr.ip())
        .ok_or_else(|| format!("Couldn't resolve {name}: no addresses found")),
    }
  }

  #[tauri::command]
  pub async fn ping<R: Runtime>(
    url: String,
    timeout: u64,
    count: u16,
    window: tauri::Window<R>,
  ) -> Result<(), String> {
    let ip = resolve(parse_host(&url)?).await?;

    let mut interval = time::interval(Duration::from_secs(1));

    let mut config_builder = Config::builder();
    if ip.is_ipv6() {
      config_builder = config_builder.kind(ICMP::V6);
    }
    let config = config_builder.build();

    let client =
      Client::new(&config).map_err(|e| format!("Couldn't open a socket for ping: {e}"))?;
    let mut pinger = client.pinger(ip, PingIdentifier(111)).await;
    pinger.timeout(Duration::from_secs(timeout));

    let payload = vec![0; 56];
    let mut answer = Answer::new(url.trim());

    for idx in 0..count {
      interval.tick().await;
      let response = match pinger.ping(PingSequence(idx), &payload).await {
        Ok((IcmpPacket::V4(reply), dur)) => Some((
          Response {
            size: reply.get_size(),
            source: IpAddr::V4(reply.get_source()),
            sequence: reply.get_sequence().0,
            ttl: reply.get_ttl(),
            time: dur.as_millis(),
          },
          dur,
        )),
        Ok((IcmpPacket::V6(reply), dur)) => Some((
          Response {
            size: reply.get_size(),
            source: IpAddr::V6(reply.get_source()),
            sequence: reply.get_sequence().0,
            ttl: Some(reply.get_max_hop_limit()),
            time: dur.as_millis(),
          },
          dur,
        )),
        Err(_) => None,
      };
      match response {
        Some((response, dur)) => {
          window
            .emit("ping-response", response)
            .map_err(|e| e.to_string())?;
          answer.update(Some(dur));
        }
        None => answer.update(None),
      }
    }

    window
      .emit("ping-summary", answer.output())
      .map_err(|e| e.to_string())?;
    Ok(())
  }

  #[cfg(test)]
  #[allow(clippy::unwrap_used)]
  mod tests {
    use super::*;

    #[test]
    fn summary_without_replies_has_no_stats() {
      let mut answer = Answer::new("example.com");
      answer.update(None);
      answer.update(None);
      let summary = answer.output();
      assert_eq!((summary.transmitted, summary.received), (2, 0));
      assert!(summary.min.is_none() && summary.avg.is_none() && summary.mdev.is_none());
    }

    #[test]
    fn summary_with_replies_has_stats() {
      let mut answer = Answer::new("example.com");
      answer.update(Some(Duration::from_millis(10)));
      answer.update(Some(Duration::from_millis(20)));
      let summary = answer.output();
      assert_eq!(summary.min, Some(10.0));
      assert_eq!(summary.max, Some(20.0));
    }

    #[test]
    fn accepts_hostnames_and_ips() {
      assert_eq!(
        parse_host(" github.com ").unwrap(),
        Host::Name("github.com".into())
      );
      assert_eq!(
        parse_host("localhost").unwrap(),
        Host::Name("localhost".into())
      );
      assert!(matches!(parse_host("1.1.1.1").unwrap(), Host::Ip(_)));
      assert!(matches!(parse_host("::1").unwrap(), Host::Ip(_)));
    }

    #[test]
    fn rejects_urls_and_junk() {
      for input in [
        "",
        "https://github.com",
        "github.com/foo",
        "github.com:443",
        "a b.com",
        "-bad.com",
        "github..com",
      ] {
        assert!(parse_host(input).is_err(), "{:?} should be rejected", input);
      }
    }
  }
}
