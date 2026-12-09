pub mod hash {
  use std::collections::HashMap;
  use std::fs::File;
  use std::io::Read;
  use std::path::Path;

  use anyhow::{Context, Result};
  use md5::{Digest, Md5};
  use rayon::prelude::*;

  use crate::commands::run_blocking;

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
  }
}
