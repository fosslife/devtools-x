import { invoke } from "@tauri-apps/api/core";
import { LazyStore } from "@tauri-apps/plugin-store";
import {
  type AppConfigType,
  defaultConfig,
} from "@/Contexts/AppContextProvider";
import { errorMessage } from "./functions";

const db = new LazyStore("settings.json");

const defaults: Record<string, unknown> = {
  firstTime: true,
  jsoneditor: {},
  hashes: "",
  pinned: [],
  epoch: {},
  password: {},
  sidebar: [],
  config: defaultConfig,
};

const isStringArray = (value: unknown) =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isConfig = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as AppConfigType).editorThemeDark === "string" &&
  typeof (value as AppConfigType).editorThemeLight === "string";

/**
 * Settings the app shell reads on every start. A value of the wrong type here crashes the
 * Navbar or the Welcome screen, and the crash repeats on every reload.
 */
const shellChecks: Record<string, (value: unknown) => boolean> = {
  firstTime: (value) => typeof value === "boolean",
  pinned: isStringArray,
  sidebar: isStringArray,
  config: isConfig,
};

/** The shell settings in `settings` that are present but have the wrong type. */
export function invalidSettingsKeys(settings: Record<string, unknown>) {
  return Object.keys(shellChecks).filter(
    (key) => key in settings && !shellChecks[key](settings[key])
  );
}

type Notice = { title: string; message: string };

/** Problems found while loading settings. App.tsx shows them once the UI is up. */
export const startupNotices: Notice[] = [];

async function init() {
  // A settings file that could not be parsed is moved aside by Rust before the store loads.
  const setAside = await invoke<string | null>("take_settings_recovery");
  if (setAside) {
    startupNotices.push({
      title: "Settings were reset",
      message: `The settings file could not be read, so DevTools-X started with default settings. The old file was kept as ${setAside}`,
    });
  }

  if (!(await db.length())) {
    await Promise.all(
      Object.entries(defaults).map(([key, value]) => db.set(key, value))
    );
    await db.save();
    return;
  }

  const invalid = invalidSettingsKeys(Object.fromEntries(await db.entries()));
  if (invalid.length > 0) {
    await Promise.all(invalid.map((key) => db.set(key, defaults[key])));
    await db.save();
    startupNotices.push({
      title: "Some settings were reset",
      message: `These settings had invalid values and were reset to their defaults: ${invalid.join(", ")}`,
    });
  }
}

// The whole app waits for this, so a failure must not stop it from rendering.
try {
  await init();
} catch (e) {
  console.error("Could not load settings", e);
  startupNotices.push({
    title: "Could not load settings",
    message: `DevTools-X is using default settings. ${errorMessage(e)}`,
  });
}

/**
 * Last resort when bad settings crash the app on every start. Copies settings.json aside, then
 * empties the store; the defaults are written again on the next start. Snippets live in SQLite
 * and are not affected. Returns the copy's path, or null when there was no settings file.
 */
export async function resetSettings(): Promise<string | null> {
  const copy = await invoke<string | null>("backup_settings");
  await db.clear();
  await db.save();
  return copy;
}

if (import.meta.env.DEV) {
  (window as any).db = db;
}
export { db };
