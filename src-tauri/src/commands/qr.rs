pub mod qr {
  use std::str::from_utf8;

  use anyhow::{bail, Context, Result};

  use crate::commands::run_blocking;

  #[tauri::command]
  pub async fn read_qr(path: String) -> Result<String, String> {
    run_blocking(move || decode_qr(&path)).await
  }

  fn decode_qr(path: &str) -> Result<String> {
    let image = image::open(path).context("Failed to open image")?;
    let img_gray = image.to_luma8();

    let mut decoder = quircs::Quirc::default();
    let codes = decoder.identify(
      img_gray.width() as usize,
      img_gray.height() as usize,
      &img_gray,
    );

    let mut ret = String::new();
    let mut has_error = false;

    for code in codes {
      match code {
        Ok(code) => match code.decode() {
          Ok(decoded) => match from_utf8(&decoded.payload) {
            Ok(text) => ret.push_str(text),
            Err(_) => has_error = true,
          },
          Err(_) => has_error = true,
        },
        Err(_) => has_error = true,
      }
    }

    if !ret.is_empty() {
      Ok(ret)
    } else if has_error {
      bail!("Invalid QR code or image format")
    } else {
      bail!("No QR code found in image")
    }
  }
}
