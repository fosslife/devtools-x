pub mod base64_image {
  use base64::{engine::general_purpose, prelude::*};

  use crate::commands::run_blocking;

  #[tauri::command]
  pub async fn base64_image(file_path: String) -> Result<String, String> {
    let image = tokio::fs::read(&file_path)
      .await
      .map_err(|e| format!("Couldn't read {file_path}: {e}"))?;
    run_blocking(move || Ok(general_purpose::STANDARD.encode(&image))).await
  }
}
