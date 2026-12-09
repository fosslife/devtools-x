pub mod compress {
  use anyhow::{bail, Result};
  use base64::engine::general_purpose;
  use base64::Engine;
  use flate2::write::{DeflateEncoder, GzEncoder, ZlibEncoder};
  use flate2::Compression;
  use std::io::prelude::*;

  use crate::commands::run_blocking;

  #[tauri::command]
  pub async fn compress(
    input: String,
    compression_level: u32,
    algorithm: String,
  ) -> Result<String, String> {
    run_blocking(move || compress_text(&input, compression_level, &algorithm)).await
  }

  /// Compresses `input` and returns the result as base64.
  pub fn compress_text(input: &str, compression_level: u32, algorithm: &str) -> Result<String> {
    if compression_level > 9 {
      bail!("Invalid compression level {compression_level}: use 0 to 9");
    }
    let compression = Compression::new(compression_level);

    let compressed_bytes = match algorithm {
      "deflate" => {
        let mut encoder = DeflateEncoder::new(Vec::new(), compression);
        encoder.write_all(input.as_bytes())?;
        encoder.finish()?
      }
      "gzip" => {
        let mut encoder = GzEncoder::new(Vec::new(), compression);
        encoder.write_all(input.as_bytes())?;
        encoder.finish()?
      }
      "zlib" => {
        let mut encoder = ZlibEncoder::new(Vec::new(), compression);
        encoder.write_all(input.as_bytes())?;
        encoder.finish()?
      }
      _ => bail!("Unknown compression algorithm \"{algorithm}\": use gzip, deflate or zlib"),
    };
    Ok(general_purpose::STANDARD.encode(&compressed_bytes))
  }

  #[cfg(test)]
  #[allow(clippy::unwrap_used)]
  mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_level() {
      assert!(compress_text("abc", 10, "gzip").is_err());
    }

    #[test]
    fn rejects_unknown_algorithm() {
      assert!(compress_text("abc", 6, "brotli").is_err());
    }

    #[test]
    fn compresses_with_every_algorithm() {
      for algorithm in ["gzip", "deflate", "zlib"] {
        assert!(!compress_text("hello hello hello", 6, algorithm)
          .unwrap()
          .is_empty());
      }
    }
  }
}
