// The release profile uses `panic = "abort"`, so a panic in any command closes the whole app.
// Commands must return errors instead; `cargo clippy` enforces that for this module tree.
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
// Each command file wraps its code in `pub mod <name> { ... }` (e.g. `commands::hash::hash`) on purpose.
#![allow(clippy::module_inception)]

pub mod base64_image;
pub mod compress;
pub mod hash;
pub mod image;
pub mod image_compressor;
pub mod minify;
pub mod ping;
pub mod qr;
pub mod settings;

/// Runs CPU-heavy or blocking work on Tauri's blocking thread pool, so it neither freezes the
/// window nor stalls the async runtime, and turns any error into a message the UI can show.
pub async fn run_blocking<T, F>(work: F) -> Result<T, String>
where
  F: FnOnce() -> anyhow::Result<T> + Send + 'static,
  T: Send + 'static,
{
  tauri::async_runtime::spawn_blocking(work)
    .await
    .map_err(|e| format!("Background task failed: {e}"))?
    .map_err(|e| format!("{e:#}"))
}
