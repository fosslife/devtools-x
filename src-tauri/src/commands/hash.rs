pub mod hash {
  use std::collections::HashMap;
  use std::fs::File;
  use std::io::Read;
  use std::path::Path;

  use anyhow::{Context, Result};
  use md5::{Digest, Md5};
  use rayon::prelude::*;
  use serde::Serialize;
  use sha1::Sha1;
  use sha2::{Sha224, Sha256, Sha512};

  use crate::commands::run_blocking;

  /// Hashes of one text, as uppercase hex. Field names match what the Hash tool shows.
  #[derive(Debug, Serialize)]
  pub struct TextHashes {
    md5: String,
    sha1: String,
    sha224: String,
    sha256: String,
    sha512: String,
  }

  /// Returns the MD5, SHA-1, SHA-224, SHA-256 and SHA-512 of the text's UTF-8 bytes.
  #[tauri::command]
  pub async fn hash_text(text: String) -> Result<TextHashes, String> {
    run_blocking(move || Ok(text_hashes(text.as_bytes()))).await
  }

  fn text_hashes(data: &[u8]) -> TextHashes {
    TextHashes {
      md5: upper_hex::<Md5>(data),
      sha1: upper_hex::<Sha1>(data),
      sha224: upper_hex::<Sha224>(data),
      sha256: upper_hex::<Sha256>(data),
      sha512: upper_hex::<Sha512>(data),
    }
  }

  fn upper_hex<D: Digest>(data: &[u8]) -> String {
    base16ct::upper::encode_string(&D::digest(data))
  }

  /// Returns the MD5 hash of each file, keyed by path. Fails if any file can't be read.
  #[tauri::command]
  pub async fn hash(filenames: Vec<String>) -> Result<HashMap<String, String>, String> {
    run_blocking(move || {
      filenames
        .into_par_iter()
        .map(|file| {
          let hash = md5_file(Path::new(&file))?;
          Ok((file, hash))
        })
        .collect()
    })
    .await
  }

  fn md5_file(path: &Path) -> Result<String> {
    let mut f = File::open(path).with_context(|| format!("Couldn't open {}", path.display()))?;
    let mut hasher = Md5::new();
    // digest 0.11 no longer implements io::Write, so feed the hasher in chunks.
    let mut buf = [0u8; 64 * 1024];
    loop {
      let n = f
        .read(&mut buf)
        .with_context(|| format!("Couldn't read {}", path.display()))?;
      if n == 0 {
        break;
      }
      hasher.update(&buf[..n]);
    }
    Ok(base16ct::lower::encode_string(&hasher.finalize()))
  }

  #[cfg(test)]
  #[allow(clippy::unwrap_used)]
  mod tests {
    use super::*;

    #[test]
    fn missing_file_is_an_error() {
      let err = md5_file(Path::new("/definitely/not/here.txt")).unwrap_err();
      assert!(format!("{err:#}").contains("/definitely/not/here.txt"));
    }

    #[test]
    fn hashes_known_content() {
      let path = std::env::temp_dir().join("devtools-x-hash-test.txt");
      std::fs::write(&path, "hello").unwrap();
      assert_eq!(md5_file(&path).unwrap(), "5d41402abc4b2a76b9719d911017c592");
      std::fs::remove_file(&path).unwrap();
    }

    #[test]
    fn text_hashes_match_known_vectors() {
      let h = text_hashes(b"hello");
      assert_eq!(h.md5, "5D41402ABC4B2A76B9719D911017C592");
      assert_eq!(h.sha1, "AAF4C61DDCC5E8A2DABEDE0F3B482CD9AEA9434D");
      assert_eq!(
        h.sha256,
        "2CF24DBA5FB0A30E26E83B2AC5B9E29E1B161E5C1FA7425E73043362938B9824"
      );

      let empty = text_hashes(b"");
      assert_eq!(
        empty.sha224,
        "D14A028C2A3A2BC9476102BB288234C415A2B01F828EA62AC5B3E42F"
      );
      assert_eq!(
        empty.sha512,
        "CF83E1357EEFB8BDF1542850D66D8007D620E4050B5715DC83F4A921D36CE9CE\
         47D0D13C5D85F2B0FF8318D2877EEC2F63B931BD47417A81A538327AF927DA3E"
      );
    }
  }
}
