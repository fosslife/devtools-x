# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

DevTools-X is a cross-platform desktop app that collects developer utilities (formatters, hashes, image tools, converters, etc.). It is built with **Tauri v2**: a React 19 + Mantine frontend in `src/` and a Rust backend in `src-tauri/`. It is not Electron. Rust is used only for work that is performance-sensitive or needs the OS (file hashing, image compression, ping, QR decoding, HTML minify). Most modules are pure JS.

## Commands

The package manager is **pnpm**. CI, `tauri.conf.json` (`beforeDevCommand: pnpm dev`) and `pnpm-lock.yaml` all use it. CONTRIBUTING.md and README still say `yarn`, but that is out of date.

```sh
pnpm install
pnpm start            # tauri dev: runs Vite on :3000 and opens the native window (devtools open automatically in debug)
pnpm dev              # Vite only (in a plain browser, Tauri APIs such as the store, invoke and the fs plugin will fail)
pnpm build            # tsc + vite build into dist/
pnpm tauri build      # full native bundle
pnpm type-check       # tsc (no emit)
pnpm lint             # prettier --write on everything, then eslint ./src --fix
pnpm bump <major|minor|patch>   # bumps version in package.json, tauri.conf.json and Cargo.toml together
```

Rust lives in `src-tauri/` (`cargo check` / `cargo fmt` there; `rustfmt.toml` uses 2-space indentation).

Rust commands have unit tests (`cd src-tauri && cargo test`; one test: `cargo test <name>`). There are no frontend tests. Run `cargo clippy --all-targets` after changing Rust commands: it enforces the no-panic rule below.

A Husky pre-commit hook runs lint-staged. It runs prettier over the whole repo and `eslint --fix` on `src`.

`.github/workflows/ci.yml` runs on every pull request and on pushes to `master` (Linux only). The frontend job runs `pnpm format:check`, `eslint ./src --max-warnings 0` and `pnpm build`. The Rust job runs `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` and `cargo test`, so any clippy warning fails CI.

### TypeScript 7 / typescript-eslint quirk

`tsc` is TypeScript 7 (the Go port), which has no JS compiler API. `.pnpmfile.cjs` rewrites typescript-eslint's dependencies during install so that it gets TypeScript 6 privately. Do not remove this hook until typescript-eslint supports TS 7.

## Architecture

### Adding or changing a tool (module)

A tool is wired up in three places:

1. **Component**: `src/Features/<area>/<Name>.tsx`.
2. **Route**: `src/App.tsx`. Import it with `loadable(() => import(...))`, then add a `<Route path=... />`. Every tool is lazy-loaded except `Nums` (number converter), which is imported eagerly on purpose to avoid a crash.
3. **Nav entry**: add a `NavItem` (`id`, `to`, `icon`, `text`, `group`) to the `navitems` array in `src/Layout/Navbar/items.tsx`. CONTRIBUTING.md says `Navbar.tsx`, which is out of date. This array also feeds the Spotlight (`mod+k`) actions in `App.tsx`.

The user's drag-and-drop sidebar order is saved as a list of nav `id`s. If the saved list length differs from `navitems.length`, `Navbar/index.tsx` resets the order to the default. So adding or removing a nav item resets every user's custom order.

### Persistence (two separate stores)

- **`src/utils/db.ts`**: a `LazyStore("settings.json")` from `@tauri-apps/plugin-store`. It holds app settings and per-tool state (`pinned`, `sidebar`, `config`, `firstTime`, and per-tool keys such as `epoch` and `password`). Defaults are seeded on first run. Uses top-level `await`. In dev it is exposed as `window.db`. A corrupt `settings.json` is the usual cause of "app shows a blank screen".
- **SQLite** (`sqlite:devtools.db`) via `@tauri-apps/plugin-sql`. Only Snippets uses it. Its schema migrations (including an FTS5 table with triggers) are defined inline in `src-tauri/src/main.rs`. To change the schema, append a new `Migration` with the next version. Never edit an existing migration.

`src/Contexts/AppContextProvider.tsx` holds the React-side copy of `pinned` and `config` (editor themes). The Navbar loads them from `db` on mount.

### Rust commands

Each command is in `src-tauri/src/commands/<name>.rs`, written as `pub mod <name> { #[tauri::command] pub fn ... }`. It is declared in `commands/mod.rs`, imported in `main.rs`, and registered in `tauri::generate_handler![...]`. The frontend calls it with `invoke("<name>", { ...args })` from `@tauri-apps/api/core`. Plugin permissions live in `src-tauri/capabilities/*.json`. A new plugin API usually needs a permission entry there.

Rules for commands, because release builds use `panic = "abort"` and any panic closes the whole app:

- Return `Result<T, String>`. Never `unwrap()`, `expect()` or `panic!`; `commands/mod.rs` denies these through clippy (tests may `#[allow]` them).
- Make commands `async` and run CPU-heavy or blocking work through `run_blocking` (`commands/mod.rs`). It runs the work off the main thread and turns an `anyhow` error into a message. Add `.with_context(...)` that names the file or input, because that message is shown to the user.
- On the frontend, catch every `invoke` and reset loading state. Use `showError(title, e)` from `src/utils/functions.ts` (a red notification), or show `errorMessage(e)` inline where a field has an obvious place for it (Ping, QR Reader).

### Frontend details

- Path alias `@/*` → `src/*`.
- Monaco is wrapped in `src/Components/MonacoWrapper.tsx`. For production builds, a custom Vite plugin (`vite/copyAssets.ts`) copies `monaco-editor/min/vs` into `dist/vs`, and `App.tsx` points the Monaco loader at `/vs`. The editor needs no CDN.
- `src/utils/analytics.ts` contains only `console.log` stubs (Aptabase is disabled).
- The first-run Shepherd tour (`src/utils/steps.ts`) attaches to DOM selectors in the navbar.
- The updater checks for updates on startup (`App.tsx`). Its public key is in `main.rs`.

### Release

Pushing to the `release` branch triggers `.github/workflows/release.yml`, which builds macOS (arm and x86), Linux and Windows. `updater.yml` / `scripts/sign.mjs` then publish the updater `release.json`. `cliff.toml` configures changelog generation (git-cliff), so use conventional commit messages (`feat:`, `fix:`, …).
