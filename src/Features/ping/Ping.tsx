import {
  Button,
  Group,
  NumberInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { errorMessage } from "@/utils/functions";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

import "@mantine/charts/styles.css";
import { LineChart } from "@mantine/charts";

type PingResponse = {
  size: number;
  source: string;
  sequence: number;
  ttl: number | null;
  time: number;
};

type PingSummary = {
  transmitted: number;
  received: number;
  // null when no replies arrived
  min: number | null;
  avg: number | null;
  max: number | null;
  mdev: number | null;
};

export default function Ping() {
  const [url, setUrl] = useState("github.com");
  const [count, setCount] = useState(4);
  // const [timeout, setTimeout] = useState(1); TODO: add timeout

  const [res, setRes] = useState<PingResponse[]>();
  const [summary, setSummary] = useState<PingSummary>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unlisten = listen<PingResponse>("ping-response", (e) => {
      setRes((prev) => (prev ? [...prev, e.payload] : [e.payload]));
    });

    return () => {
      unlisten.then((u) => u());
    };
  }, []);

  useEffect(() => {
    const unlisten = listen<PingSummary>("ping-summary", (e) => {
      setSummary(e.payload);
    });

    return () => {
      unlisten.then((u) => u());
    };
  }, []);

  return (
    <Stack
      h="100%"
      style={{
        overflow: "auto",
      }}
    >
      <Group wrap="nowrap" align="flex-start">
        <TextInput
          w={"90%"}
          placeholder="Hostname or IP address, like github.com"
          value={url}
          error={error}
          onChange={(e) => {
            setUrl(e.currentTarget.value);
            setError(null);
          }}
        />
        <Button
          onClick={() => {
            setRes(undefined);
            setSummary(undefined);
            setError(null);
            invoke("ping", { url: url, count: count, timeout: 1 }).catch((e) =>
              setError(errorMessage(e))
            );
          }}
        >
          Ping
        </Button>
      </Group>
      <Group>
        <NumberInput
          label="Count"
          value={count}
          onChange={(value) => setCount(Number(value))}
          min={1}
          max={10}
          step={1}
        />
      </Group>

      {res && (
        <LineChart
          h={300}
          data={res?.map((r) => ({ seq: r.sequence, time: r.time })) || []}
          series={[{ name: "time", color: "blue", label: "Time (ms)" }]}
          dataKey="seq"
          curveType="natural"
          gridAxis="x"
          tickLine="x"
        />
      )}
      {summary && (
        <Stack>
          <Text>
            {summary.transmitted} packets transmitted, {summary.received}{" "}
            packets received,{" "}
            {(
              ((summary.transmitted - summary.received) / summary.transmitted) *
              100
            ).toFixed(2)}
            % packet loss
          </Text>
          {summary.received > 1 && (
            <>
              <Text>round-trip min = {summary.min?.toFixed(2)} ms</Text>
              <Text>round-trip avg = {summary.avg?.toFixed(2)} ms</Text>
              <Text>round-trip max = {summary.max?.toFixed(2)} ms</Text>
              <Text>round-trip mdev = {summary.mdev?.toFixed(2)} ms</Text>
            </>
          )}
        </Stack>
      )}
    </Stack>
  );
}
