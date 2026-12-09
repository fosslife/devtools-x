import { Box, Stack } from "@mantine/core";
import { useDebouncedCallback } from "@mantine/hooks";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";

import { Monaco } from "@/Components/MonacoWrapper";
import { db } from "@/utils";
import { showError } from "@/utils/functions";
import { HashBox } from "./HashBox";

const init = {
  md5: "",
  sha1: "",
  sha256: "",
  sha512: "",
  sha224: "",
};

type Hashes = typeof init;

const Hash = () => {
  const [hashes, setHashes] = useState<Hashes>(init);
  const [editorText, setEditorText] = useState("Hello World");
  // Only the newest request may update the boxes, in case replies arrive out of order.
  const latestRequest = useRef(0);

  useEffect(() => {
    // calculate dummy hashes of first text
    async function firsthashes() {
      const firstText = await db.get<string>("hash");
      if (firstText) {
        onChange(firstText);
        return;
      }
      onChange("Enter Text");
    }
    firsthashes();
  }, []);

  // Hashing runs in Rust (`hash_text`). Debounced so fast typing in a large text does not send
  // the whole text over IPC on every keystroke.
  const updateHashes = useDebouncedCallback(async (val: string) => {
    const request = ++latestRequest.current;
    if (!val) {
      setHashes({ ...init });
      return;
    }
    try {
      const result = await invoke<Hashes>("hash_text", { text: val });
      if (request === latestRequest.current) setHashes(result);
    } catch (e) {
      if (request === latestRequest.current)
        showError("Couldn't hash the text", e);
    }
  }, 150);

  const onChange = (val: string | undefined) => {
    updateHashes(val ?? "");
    if (!val) return;
    db.set("hash", val);
    setEditorText(val);
  };

  return (
    <Stack
      style={{
        height: "100%",
      }}
    >
      <Monaco
        language="text"
        height="100%"
        width="100%"
        value={editorText}
        setValue={onChange}
      />
      <Stack gap={"lg"} pr={"sm"}>
        <Stack>
          <Box>
            <HashBox value={hashes.md5} hashtype="MD5" />
          </Box>
          <Box>
            <HashBox value={hashes.sha1} hashtype="SHA1" />
          </Box>
          <Box>
            <HashBox value={hashes.sha224} hashtype="SHA224" />
          </Box>
          <Box>
            <HashBox value={hashes.sha256} hashtype="SHA256" />
          </Box>
          <Box>
            <HashBox value={hashes.sha512} hashtype="SHA512" />
          </Box>
        </Stack>
      </Stack>
    </Stack>
  );
};

export default Hash;
