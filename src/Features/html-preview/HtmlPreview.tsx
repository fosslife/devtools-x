import { Group, Stack } from "@mantine/core";
import { useState } from "react";
import { Monaco } from "@/Components/MonacoWrapper";
import { SandboxedPreview } from "@/Components/SandboxedPreview";

const input = `<h2>HTML Preview</h2>
<p>Enter HTML in the textarea below and see the preview here</p>
<i>HTML and CSS render as in a browser. Scripts are turned off.</i>
`;

export default function HtmlPreview() {
  const [html, setHtml] = useState(input);
  return (
    <Stack h="100%">
      <Group h="100%" wrap="nowrap" grow align="start">
        <Monaco
          value={html}
          setValue={(e) => setHtml(e as string)}
          language="html"
        />
        <SandboxedPreview title="HTML preview" html={html} />
      </Group>
    </Stack>
  );
}
