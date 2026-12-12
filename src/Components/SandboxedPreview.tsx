type SandboxedPreviewProps = {
  /** Markup to show. It may come from the clipboard or a downloaded file, so it is untrusted. */
  html: string;
  /** Accessible name for the frame. */
  title: string;
};

/**
 * Renders untrusted HTML, SVG or CSS in an `<iframe sandbox>` with no flags: scripts, forms,
 * popups and plugins are off, and the frame has an opaque origin, so it can't reach the app's
 * DOM or the Tauri IPC. Its styles also stay inside the frame instead of leaking into the app.
 */
export function SandboxedPreview({ html, title }: SandboxedPreviewProps) {
  const document = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff;color:#000}</style></head><body>${html}</body></html>`;

  return (
    <iframe
      title={title}
      sandbox=""
      srcDoc={document}
      style={{
        border: 0,
        display: "block",
        width: "100%",
        height: "100%",
        background: "#fff",
      }}
    />
  );
}
