import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  NativeSelect,
  Stack,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconCheck,
  IconCircleCheck,
  IconCopy,
  IconExternalLink,
} from "@tabler/icons-react";
import * as clipboard from "@tauri-apps/plugin-clipboard-manager";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useState } from "react";

import { Monaco } from "@/Components/MonacoWrapper";
import { notifications } from "@mantine/notifications";
import { fetch } from "@tauri-apps/plugin-http";
import { showError } from "@/utils/functions";

const langs = [
  "JavaScript",
  "TypeScript",
  "Rust",
  "Python",
  "C#",
  "Go",
  "Java",
  "C",
  "C++",
  "Text",
  "PHP",
];
function Pastebin() {
  const [codeValue, setCodeValue] =
    useState(`const call = async () => {\n\treturn "Works!"\n}
`);

  const [lang, setLang] = useState("typescript");
  const [link, setLink] = useState("");
  // Whether the new link was copied automatically, and whether the copy button was just used.
  const [autoCopied, setAutoCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiKey, setApiKey] = useState(
    localStorage.getItem("github-api-key") || ""
  );
  const [description, setDescription] = useState("Example gist");
  const [publicGist, setPublicGist] = useState(false);
  const [filename, setFilename] = useState("paste.txt");

  const copyLink = async () => {
    try {
      await clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      showError("Couldn't copy the link", e);
    }
  };

  const openLink = async () => {
    try {
      await openUrl(link);
    } catch (e) {
      showError("Couldn't open the link", e);
    }
  };

  const createPaste = async () => {
    setLoading(true);
    setLink("");
    if (!apiKey) {
      notifications.show({
        message: "Please enter a valid GitHub API key",
        title: "Error",
        color: "red",
      });
      setLoading(false);
      return;
    }

    try {
      // Sent from Rust by tauri-plugin-http, so the app's CSP (connect-src) doesn't block it.
      const res = await fetch("https://api.github.com/gists", {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${apiKey}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({
          description: description,
          public: publicGist,
          files: {
            [filename]: {
              content: codeValue,
            },
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.html_url) {
        throw new Error(
          `GitHub returned ${res.status}${data?.message ? `: ${data.message}` : ""}`
        );
      }
      setLink(data.html_url);
      try {
        await clipboard.writeText(data.html_url);
        setAutoCopied(true);
      } catch {
        setAutoCopied(false);
      }
    } catch (e) {
      showError("Couldn't create the gist", e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack
      h="100%"
      style={{
        overflow: "auto",
      }}
    >
      <Group>
        <NativeSelect
          label="Language"
          value={lang}
          data={langs.map((e) => e.toUpperCase())}
          onChange={(e) => {
            setLang(e.target.value);
          }}
        ></NativeSelect>
        <TextInput
          label="API Key"
          value={apiKey}
          placeholder="Enter GitHub API key"
          onChange={(e) => {
            localStorage.setItem("github-api-key", e.currentTarget.value);
            setApiKey(e.currentTarget.value);
          }}
        ></TextInput>
      </Group>
      <Monaco
        setValue={(e) => setCodeValue(e || "")}
        value={codeValue}
        language={lang.toLowerCase()}
        height="60%"
        extraOptions={{
          fontSize: 15,
        }}
      />
      <Group align="end">
        <TextInput
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.currentTarget.value)}
        ></TextInput>
        <TextInput
          label="Filename"
          value={filename}
          onChange={(e) => setFilename(e.currentTarget.value)}
        ></TextInput>
        <Checkbox
          label="Public"
          type="checkbox"
          checked={publicGist}
          onChange={(e) => setPublicGist(e.currentTarget.checked)}
        />
      </Group>
      <Button loading={loading} onClick={createPaste}>
        Create Paste
      </Button>
      {link ? (
        <Alert
          color="teal"
          variant="light"
          icon={<IconCircleCheck />}
          title={
            autoCopied
              ? "Gist created. Link copied to clipboard"
              : "Gist created"
          }
        >
          <Group gap="xs" wrap="nowrap">
            <Anchor
              component="button"
              onClick={openLink}
              ff="monospace"
              fz="sm"
              style={{ wordBreak: "break-all", textAlign: "left" }}
            >
              {link}
            </Anchor>
            <Tooltip label={copied ? "Copied" : "Copy link"}>
              <ActionIcon variant="subtle" color="teal" onClick={copyLink}>
                {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Open in browser">
              <ActionIcon variant="subtle" color="teal" onClick={openLink}>
                <IconExternalLink size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Alert>
      ) : null}
    </Stack>
  );
}

export default Pastebin;

// TODO: store settings to db -> Would be nice for OpenAi/ api keys too
// TODO: store prev generated URLS?
