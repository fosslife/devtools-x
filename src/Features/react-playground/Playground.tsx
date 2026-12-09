import { Alert, Box, Group, Stack } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import React, { Component, type ReactNode, useMemo, useState } from "react";
import { transform } from "sucrase";
import Sval from "sval";

import { Monaco } from "@/Components/MonacoWrapper";
import { errorMessage } from "@/utils/functions";

const boilerplate = `// Define a component named App. \`React\` is available; imports are not.
// TypeScript and JSX work. The code runs in an interpreter, so it is slower than normal JS.

function App() {
  const [count, setCount] = React.useState(0);

  return (
    <div>
      <h4>Counter: {count}</h4>
      <button onClick={() => setCount(count + 1)}>add1</button>
    </div>
  );
}
`;

type Compiled = { App: React.ComponentType } | { error: string };

/**
 * The app's CSP has no 'unsafe-eval' (release builds refuse eval and new Function), so the code
 * is not evaluated. Sucrase turns TSX into plain JS, and sval, a JavaScript interpreter written in
 * JavaScript, runs it with React passed in. sval is not a security sandbox: the code runs in the
 * app's window, like any code the user types into this tool.
 */
function compile(source: string): Compiled {
  try {
    const { code } = transform(source, {
      transforms: ["jsx", "typescript"],
      jsxRuntime: "classic",
      production: true,
    });
    // sval's sandbox mode swaps `window` for a stand-in object, which breaks calls such as
    // window.setInterval ("Can only call Window.setInterval on instances of Window"). It is
    // not isolation anyway, so use the real window, as react-live did. Top-level declarations
    // still stay in sval's own scope.
    const interpreter = new Sval({
      ecmaVer: "latest",
      sourceType: "script",
      sandBox: false,
    });
    interpreter.import({ React });
    // The wrapper function keeps the user's top-level `var`s off the real window.
    interpreter.run(
      `(function () {\n${code}\nexports.App = typeof App === "undefined" ? undefined : App;\n})();`
    );
    const App = interpreter.exports.App;
    if (typeof App !== "function") {
      return {
        error:
          "Define a component named App, for example: function App() { return <div />; }",
      };
    }
    return { App };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Shows errors thrown while rendering the user's component instead of the tool's crash screen. */
class PreviewBoundary extends Component<
  { children: ReactNode },
  { error: unknown; hasError: boolean }
> {
  state = { error: null as unknown, hasError: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <PreviewError message={errorMessage(this.state.error)} />;
    }
    return this.props.children;
  }
}

function PreviewError({ message }: { message: string }) {
  return (
    <Alert color="red" variant="light" title="Error">
      <Box ff="monospace" fz="sm" style={{ whiteSpace: "pre-wrap" }}>
        {message}
      </Box>
    </Alert>
  );
}

function Playground() {
  const [source, setSource] = useState(boilerplate);
  const [debounced] = useDebouncedValue(source, 400);
  const compiled = useMemo(() => compile(debounced), [debounced]);

  return (
    <Group h="100%" w="100%" wrap="nowrap" align="start">
      <Box h="100%" w="50%">
        <Monaco
          language="typescript"
          path="playground.tsx"
          value={source}
          setValue={(e) => setSource(e ?? "")}
        />
      </Box>
      <Stack h="100%" w="50%" p="md" style={{ overflow: "auto" }}>
        {"error" in compiled ? (
          <PreviewError message={compiled.error} />
        ) : (
          // A new key per compile resets the boundary after the code is fixed.
          <PreviewBoundary key={debounced}>
            <compiled.App />
          </PreviewBoundary>
        )}
      </Stack>
    </Group>
  );
}

export default Playground;
