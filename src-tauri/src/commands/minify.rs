pub mod minify {
  use minify_html::{minify, Cfg};

  use crate::commands::run_blocking;

  #[tauri::command]
  pub async fn minifyhtml(input: String) -> Result<String, String> {
    run_blocking(move || {
      let minified = minify(input.as_bytes(), &Cfg::new());
      Ok(String::from_utf8(minified)?)
    })
    .await
  }
}
