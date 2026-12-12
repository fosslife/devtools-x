import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Convert, getRandomColor } from "@/utils/colors";
import type { ColorType, ColorValue, Hex } from "@/types/colors";

export type Output = {
  type: ColorType;
  value: ColorValue;
  renderValue: string;
  editableValue: string;
  onChange: (value: string) => void;
};
type UseColorStateReturnType = [
  string,
  React.Dispatch<React.SetStateAction<string>>,
  Output[],
];

/** Returns `#rrggbb` for a complete hex colour (`#rgb` or `#rrggbb`, `#` optional), else null. */
const parseHex = (text: string): Hex | null => {
  const digits = text.trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(digits)) return `#${digits}`;
  if (/^[0-9a-f]{3}$/i.test(digits)) {
    return `#${[...digits].map((d) => d + d).join("")}`;
  }
  return null;
};

export const useColorState = (): UseColorStateReturnType => {
  const [color, setColorState] = useState<Hex>("#000000");
  // What the user is typing in the hex field. Kept apart from `color` so a half-typed value
  // (e.g. "#8C67") neither turns the page black nor gets reformatted under the cursor.
  const [hexDraft, setHexDraft] = useState<string | null>(null);

  // Any change that does not come from the hex field (picker, randomize) drops the draft.
  const setColor: React.Dispatch<React.SetStateAction<string>> = useCallback(
    (value) => {
      setHexDraft(null);
      setColorState(value);
    },
    []
  );

  const randomize = useCallback(() => {
    setColor(getRandomColor());
  }, [setColor]);

  useEffect(() => {
    // Randomize the color on load
    randomize();

    const keypress = (e: KeyboardEvent) => {
      if (e.code === "Space") randomize();
    };

    window.addEventListener("keydown", keypress);

    return () => {
      window.removeEventListener("keydown", keypress);
    };
  }, []);

  const onHexChange = useCallback((text: string) => {
    setHexDraft(text);
    const hex = parseHex(text);
    if (hex) setColorState(hex);
  }, []);

  // Derived during render, not in an effect: a controlled input that renders one stale value
  // after each keystroke loses its cursor position.
  const conversions = useMemo(() => {
    try {
      const convert = new Convert();
      const hexConverted = [
        { type: "hex", value: color as Hex, onChange: onHexChange },
        { type: "rgb", value: convert.trueHex2rgb(color) },
        { type: "hsl", value: convert.hex2hsl(color) },
        // { type: "hsv", value: convert.hex2hsv(color) }, // css doesn't support hsv
        { type: "lch", value: convert.hex2lch(color) },
        { type: "lab", value: convert.hex2lab(color) },
        // { type: "xyz", value: convert.hex2xyz(color) }, // cs s doesn't support xyz
        // { type: "cmyk", value: convert.hex2cmyk(color) }, // css doesn't support cmyk
      ] as Partial<Output>[];

      return hexConverted.map(({ type, value, onChange }) => {
        const output = { type, onChange, ...convert.values(type!, value!) };
        if (type === "hex" && hexDraft !== null)
          output.editableValue = hexDraft;
        return output;
      }) as Output[];
    } catch (e) {
      console.error(e);
      return [];
    }
  }, [color, hexDraft, onHexChange]);

  return [color, setColor, conversions];
};
