import "./markdown.css";

import MarkdownPreview, {
  type MarkdownPreviewProps,
} from "@uiw/react-markdown-preview";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import React from "react";

import "katex/dist/katex.min.css";

/**
 * GitHub's sanitize schema, so the preview keeps what a README on GitHub keeps and drops the
 * rest (scripts, iframes, event handlers). Also lets through the math classes from remark-math
 * and the code-block meta that the preview's own plugins pass along.
 */
const schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [
      ["className", /^language-./, "math-inline", "math-display"],
      "dataMeta",
    ],
  },
};

/**
 * The preview turns raw HTML into elements with its own rehype-raw, then adds heading anchors and
 * copy buttons. Sanitize right after rehype-raw: before that there is nothing to check, and after
 * it the preview's own markup would be stripped.
 */
const sanitizeAfterRaw: NonNullable<MarkdownPreviewProps["pluginsFilter"]> = (
  type,
  plugins
) => {
  if (type !== "rehype") return plugins;
  const sanitize: (typeof plugins)[number] = [rehypeSanitize, schema];
  const raw = plugins.indexOf(rehypeRaw);
  if (raw === -1) return [rehypeRaw, sanitize, ...plugins];
  return [...plugins.slice(0, raw + 1), sanitize, ...plugins.slice(raw + 1)];
};

const MdPreview = ({
  source,
  style,
}: {
  source: string;
  style?: React.CSSProperties;
}) => {
  return (
    <MarkdownPreview
      source={source}
      style={style}
      remarkPlugins={[remarkMath]}
      rehypePlugins={[rehypeKatex]}
      pluginsFilter={sanitizeAfterRaw}
      rehypeRewrite={(node) => {
        if (hackyCast(node)?.tagName === "a") {
          hackyCast(node).properties.target = "_blank";
          hackyCast(node).properties.rel = "noopener noreferrer";
        }
      }}
    />
  );
};

const hackyCast = (node: any): any => node;

export default MdPreview;
