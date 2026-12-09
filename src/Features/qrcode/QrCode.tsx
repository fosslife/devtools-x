import { Button, Group, Select, Stack, Textarea } from "@mantine/core";
import {} from "@tauri-apps/api";
import { save } from "@tauri-apps/plugin-dialog";
import QRCodeJS, { QRCodeErrorCorrectionLevel } from "qrcode";
import { useEffect, useState } from "react";
import * as fs from "@tauri-apps/plugin-fs";
import { showError } from "@/utils/functions";

export default function QrCode() {
  const [input, setInput] = useState("https://fosslife.com");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  const [scale, setScale] = useState(4);
  const [errorCorrectionLevel, setErrorCorrectionLevel] =
    useState<QRCodeErrorCorrectionLevel>("medium"); // ["low", "medium", "quartile", "high"

  useEffect(() => {
    if (input)
      QRCodeJS.toDataURL(input, {
        errorCorrectionLevel: errorCorrectionLevel,
        scale: scale,
      })
        .then((url) => {
          setErr("");
          setUrl(url);
        })
        .catch((e) => {
          setErr(e.message);
        });
  }, [input, errorCorrectionLevel, scale]);

  const download = async () => {
    let downloadPath = await save({
      defaultPath: "qrcode.png",
      filters: [{ name: "images", extensions: ["png"] }],
      title: "Select location",
    });

    if (!downloadPath) return;
    if (!url) return;

    try {
      // Decode the data URL directly: fetch() on a data: URL is blocked by the CSP (connect-src).
      const base64 = url.slice(url.indexOf(",") + 1);
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      await fs.writeFile(downloadPath, bytes);
    } catch (e) {
      showError("Couldn't save the QR code", e);
    }
  };

  return (
    <Stack h="calc(100vh - 60px)" style={{ overflow: "auto" }}>
      <Textarea
        label="Input"
        placeholder="Enter text"
        value={input}
        onChange={(e) => setInput(e.currentTarget.value)}
        minRows={5}
        autosize
        error={err}
        maxRows={7}
      />
      <Group>
        <Select
          data={["low", "medium", "quartile", "high"]}
          value={errorCorrectionLevel}
          onChange={(e) =>
            setErrorCorrectionLevel(e as QRCodeErrorCorrectionLevel)
          }
          label="Error Correction Level"
          allowDeselect={false}
        />
        <Select
          data={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => i.toString())}
          value={scale.toString()}
          onChange={(e) => setScale(parseInt(e as string, 10))}
          label="Scale"
          allowDeselect={false}
        />
      </Group>
      <Stack align="center" justify="center">
        <img
          style={{
            margin: "auto",
            objectFit: "contain",
          }}
          src={url}
          alt="QR Code"
        />
        <Button w="fit-content" onClick={download}>
          Download
        </Button>
      </Stack>
    </Stack>
  );
}
