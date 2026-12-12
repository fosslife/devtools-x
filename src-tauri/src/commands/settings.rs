pub mod settings {
  use std::fs;
  use std::io::ErrorKind;
  use std::path::{Path, PathBuf};
  use std::sync::Mutex;
  use std::time::{SystemTime, UNIX_EPOCH};

  use anyhow::Context;
  use tauri::{AppHandle, Manager, Runtime, State};

  use crate::commands::run_blocking;

  /// The file the frontend's `LazyStore` uses (`src/utils/db.ts`). tauri-plugin-store keeps it in
  /// the app data folder.
  const SETTINGS_FILE: &str = "settings.json";

  /// Where a settings file that could not be parsed at startup was moved to, until the frontend
  /// asks for it (once) to tell the user.
  #[derive(Default)]
  pub struct SettingsRecovery(pub Mutex<Option<PathBuf>>);

  pub fn settings_path<R: Runtime>(app: &AppHandle<R>) -> anyhow::Result<PathBuf> {
    let dir = app
      .path()
      .app_data_dir()
      .context("Could not find the app data folder")?;
    Ok(dir.join(SETTINGS_FILE))
  }

  /// `settings.<label>-<unix seconds>.json`, next to the settings file.
  fn sibling(path: &Path, label: &str) -> PathBuf {
    let seconds = SystemTime::now()
      .duration_since(UNIX_EPOCH)
      .map(|d| d.as_secs())
      .unwrap_or_default();
    path.with_file_name(format!("settings.{label}-{seconds}.json"))
  }

  /// tauri-plugin-store ignores a file it cannot parse and starts empty, and the frontend then
  /// writes the defaults over it. To keep the user's data, a file that is not a JSON object is
  /// renamed first. Returns the new path. A missing or blank file is left alone: nothing is lost.
  pub fn set_aside_if_corrupt(path: &Path) -> anyhow::Result<Option<PathBuf>> {
    let bytes = match fs::read(path) {
      Ok(bytes) => bytes,
      Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
      Err(e) => return Err(e).with_context(|| format!("Could not read {}", path.display())),
    };
    if bytes.iter().all(u8::is_ascii_whitespace)
      || serde_json::from_slice::<serde_json::Map<String, serde_json::Value>>(&bytes).is_ok()
    {
      return Ok(None);
    }
    let target = sibling(path, "corrupt");
    fs::rename(path, &target)
      .with_context(|| format!("Could not move {} to {}", path.display(), target.display()))?;
    Ok(Some(target))
  }

  /// Returns the path of a settings file that was set aside at startup, once.
  #[tauri::command]
  pub async fn take_settings_recovery(
    state: State<'_, SettingsRecovery>,
  ) -> Result<Option<String>, String> {
    let mut recovered = state
      .0
      .lock()
      .map_err(|_| "Settings recovery state is unavailable".to_string())?;
    Ok(recovered.take().map(|p| p.display().to_string()))
  }

  /// Copies the settings file next to itself, before the frontend clears the store. Returns the
  /// copy's path, or `None` when there is no settings file.
  #[tauri::command]
  pub async fn backup_settings(app: AppHandle) -> Result<Option<String>, String> {
    let path = settings_path(&app).map_err(|e| format!("{e:#}"))?;
    run_blocking(move || {
      if !path.exists() {
        return Ok(None);
      }
      let target = sibling(&path, "backup");
      fs::copy(&path, &target)
        .with_context(|| format!("Could not copy {} to {}", path.display(), target.display()))?;
      Ok(Some(target.display().to_string()))
    })
    .await
  }

  #[cfg(test)]
  #[allow(clippy::unwrap_used)]
  mod tests {
    use super::*;

    /// A fresh folder under the system temp folder, holding `settings.json` with `contents`.
    fn settings_file(name: &str, contents: Option<&str>) -> PathBuf {
      let dir =
        std::env::temp_dir().join(format!("devtools-x-settings-{name}-{}", std::process::id()));
      let _ = fs::remove_dir_all(&dir);
      fs::create_dir_all(&dir).unwrap();
      let path = dir.join(SETTINGS_FILE);
      if let Some(contents) = contents {
        fs::write(&path, contents).unwrap();
      }
      path
    }

    #[test]
    fn keeps_a_valid_file() {
      let path = settings_file("valid", Some(r#"{"pinned":["hash"]}"#));
      assert_eq!(set_aside_if_corrupt(&path).unwrap(), None);
      assert!(path.exists());
    }

    #[test]
    fn ignores_a_missing_file() {
      let path = settings_file("missing", None);
      assert_eq!(set_aside_if_corrupt(&path).unwrap(), None);
    }

    #[test]
    fn ignores_a_blank_file() {
      let path = settings_file("blank", Some(" \n"));
      assert_eq!(set_aside_if_corrupt(&path).unwrap(), None);
      assert!(path.exists());
    }

    #[test]
    fn sets_aside_invalid_json() {
      let path = settings_file("invalid", Some(r#"{"pinned": ["hash""#));
      let moved = set_aside_if_corrupt(&path).unwrap().unwrap();
      assert!(!path.exists());
      assert_eq!(fs::read_to_string(&moved).unwrap(), r#"{"pinned": ["hash""#);
      let name = moved.file_name().unwrap().to_string_lossy();
      assert!(name.starts_with("settings.corrupt-") && name.ends_with(".json"));
    }

    #[test]
    fn sets_aside_json_that_is_not_an_object() {
      let path = settings_file("array", Some("[1, 2, 3]"));
      assert!(set_aside_if_corrupt(&path).unwrap().is_some());
      assert!(!path.exists());
    }
  }
}
