import { Alert, Button, Group, Stack, Text } from "@mantine/core";
import {
  IconAlertTriangle,
  IconBrandGithub,
  IconCheck,
  IconCopy,
  IconRefresh,
  IconSettingsX,
} from "@tabler/icons-react";
import { getVersion } from "@tauri-apps/api/app";
import * as clipboard from "@tauri-apps/plugin-clipboard-manager";
import { confirm, message } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Component, type ErrorInfo, type ReactNode, useState } from "react";

import { navitems } from "@/Layout/Navbar/items";
import { resetSettings } from "@/utils/db";
import { errorMessage, showError } from "@/utils/functions";

const NEW_ISSUE_URL = "https://github.com/fosslife/devtools-x/issues/new";
/** GitHub rejects very long prefilled URLs, so the issue body drops the stacks past this. */
const MAX_ISSUE_URL_LENGTH = 7000;
const MAX_STACK_LINES = 15;

type CrashInfo = {
  error: unknown;
  componentStack: string;
  /** The route that was showing when the crash happened. */
  path: string;
  /** "tool": a single tool crashed and the rest of the app still works. "app": the app shell crashed. */
  scope: "tool" | "app";
};

type ErrorBoundaryProps = {
  children: ReactNode;
  scope: CrashInfo["scope"];
  /** The route being shown. When it changes, the error is cleared so the next tool can render. */
  path: string;
  /** What "Try again" does. By default the children render again. */
  onRetry?: () => void;
};

type ErrorBoundaryState = {
  hasError: boolean;
  error: unknown;
  componentStack: string;
  path: string;
};

/**
 * Catches errors thrown while rendering its children, so one broken tool does not blank the
 * whole window. Errors in event handlers and async code are not caught here: they never
 * unmount the tree.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    componentStack: "",
    path: this.props.path,
  };

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, error };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState
  ): Partial<ErrorBoundaryState> | null {
    if (props.path !== state.path) {
      return {
        hasError: false,
        error: null,
        componentStack: "",
        path: props.path,
      };
    }
    return null;
  }

  componentDidCatch(_error: unknown, info: ErrorInfo) {
    this.setState({ componentStack: info.componentStack ?? "" });
  }

  reset = () => {
    if (this.props.onRetry) {
      this.props.onRetry();
      return;
    }
    this.setState({ hasError: false, error: null, componentStack: "" });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <CrashScreen
        crash={{
          error: this.state.error,
          componentStack: this.state.componentStack,
          path:
            this.props.scope === "app"
              ? window.location.pathname
              : this.props.path,
          scope: this.props.scope,
        }}
        onRetry={this.reset}
      />
    );
  }
}

function toolName(crash: CrashInfo): string {
  if (crash.scope === "app") return "DevTools-X";
  if (crash.path === "/") return "Home";
  return navitems.find((item) => item.to === crash.path)?.text ?? crash.path;
}

function firstLines(text: string, count: number): string {
  const lines = text.trim().split("\n");
  if (lines.length <= count) return lines.join("\n");
  return [...lines.slice(0, count), "..."].join("\n");
}

function stackOf(error: unknown): string {
  return error instanceof Error && error.stack ? error.stack : "";
}

async function appVersion(): Promise<string> {
  try {
    return await getVersion();
  } catch {
    return "unknown";
  }
}

/** The text copied by "Copy error details" and used as the GitHub issue body. */
async function crashReport(
  crash: CrashInfo,
  maxStackLines = Infinity
): Promise<string> {
  const stack = stackOf(crash.error);
  const sections = [
    `**Tool:** ${toolName(crash)} (\`${crash.path}\`)`,
    `**App version:** ${await appVersion()}`,
    `**Platform:** ${navigator.userAgent}`,
    `**Error:** ${errorMessage(crash.error)}`,
  ];
  if (stack && maxStackLines > 0) {
    sections.push(
      "**Stack:**\n```\n" + firstLines(stack, maxStackLines) + "\n```"
    );
  }
  if (crash.componentStack && maxStackLines > 0) {
    sections.push(
      "**Component stack:**\n```\n" +
        firstLines(crash.componentStack, maxStackLines) +
        "\n```"
    );
  }
  return sections.join("\n\n");
}

async function issueUrl(crash: CrashInfo): Promise<string> {
  const title =
    `Crash in ${toolName(crash)}: ${errorMessage(crash.error)}`.slice(0, 120);
  const build = (body: string) =>
    `${NEW_ISSUE_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;

  const full = build(await crashReport(crash, MAX_STACK_LINES));
  if (full.length <= MAX_ISSUE_URL_LENGTH) return full;
  return build(
    (await crashReport(crash, 0)) +
      "\n\n_The stack trace was too long for the link. Use **Copy error details** in the app and paste it here._"
  );
}

function CrashScreen({
  crash,
  onRetry,
}: {
  crash: CrashInfo;
  onRetry: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copyDetails = async () => {
    try {
      await clipboard.writeText(await crashReport(crash));
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch (e) {
      showError("Could not copy the error details", e);
    }
  };

  const report = async () => {
    try {
      await openUrl(await issueUrl(crash));
    } catch (e) {
      showError("Could not open GitHub", e);
    }
  };

  const resetAllSettings = async () => {
    try {
      const yes = await confirm(
        "This clears pinned tools, sidebar order, editor themes and saved tool inputs. Snippets are kept. A copy of the current settings is saved first.",
        {
          title: "Reset settings?",
          kind: "warning",
          okLabel: "Reset",
          cancelLabel: "Cancel",
        }
      );
      if (!yes) return;
      const copy = await resetSettings();
      await message(
        copy
          ? `Settings were reset. The old settings were kept as ${copy}`
          : "Settings were reset.",
        { title: "Settings reset" }
      );
      window.location.reload();
    } catch (e) {
      showError("Could not reset settings", e);
    }
  };

  const name = toolName(crash);
  const hint =
    crash.scope === "tool"
      ? "Your other tools still work. Pick one from the sidebar, or try this one again."
      : "Reloading the app usually fixes this. If it keeps happening, reset settings.";

  return (
    <Stack p="xl" maw={720} gap="md">
      <Alert
        color="red"
        variant="light"
        icon={<IconAlertTriangle />}
        title={`${name} ran into a problem`}
      >
        <Stack gap="xs">
          <Text size="sm" ff="monospace" style={{ wordBreak: "break-word" }}>
            {errorMessage(crash.error)}
          </Text>
          <Text size="sm" c="dimmed">
            {hint}
          </Text>
        </Stack>
      </Alert>
      <Group gap="sm">
        <Button leftSection={<IconRefresh size={16} />} onClick={onRetry}>
          {crash.scope === "tool" ? "Try again" : "Reload app"}
        </Button>
        <Button
          variant="default"
          leftSection={
            copied ? <IconCheck size={16} /> : <IconCopy size={16} />
          }
          onClick={copyDetails}
        >
          {copied ? "Copied" : "Copy error details"}
        </Button>
        <Button
          variant="default"
          leftSection={<IconBrandGithub size={16} />}
          onClick={report}
        >
          Report on GitHub
        </Button>
        {crash.scope === "app" && (
          <Button
            variant="light"
            color="red"
            leftSection={<IconSettingsX size={16} />}
            onClick={resetAllSettings}
          >
            Reset settings
          </Button>
        )}
      </Group>
    </Stack>
  );
}
