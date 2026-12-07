pub mod hash {
  use std::fs;
  use std::io::Read;

  use dashmap::DashMap;
  use md5::{Digest, Md5};
  use rayon::prelude::*;

  #[tauri::command]
  pub fn hash(filenames: Vec<String>) -> DashMap<String, String> {
    let map = DashMap::new();
    filenames.into_par_iter().for_each(|file| {
      let mut hasher = Md5::new();

      let mut f = fs::File::open(&file).unwrap();
      // digest 0.11 no longer implements io::Write, so feed the hasher in chunks.
      let mut buf = [0u8; 64 * 1024];
      loop {
        let n = f.read(&mut buf).unwrap();
        if n == 0 {
          break;
        }
        hasher.update(&buf[..n]);
      }

      let hash = hasher.finalize();
      let hex_hash = base16ct::lower::encode_string(&hash);

      map.insert(file, hex_hash);
    });
    map
  }
}
