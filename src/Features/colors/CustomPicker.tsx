import { ColorPicker } from "@mantine/core";

interface Props {
  /** The colour as hex, with or without a leading `#`. */
  hexCode: string;
  /** Called while the user drags, with the colour as `#rrggbb`. */
  onChange: (color: { hex: string }) => void;
}

/** Saturation and hue picker shared by the Colors, Color Testing and Color Harmonies tools. */
const CustomPicker = ({ hexCode, onChange }: Props) => {
  const value = hexCode.startsWith("#") ? hexCode : `#${hexCode}`;
  return (
    <ColorPicker
      format="hex"
      value={value}
      onChange={(hex) => onChange({ hex })}
      fullWidth
      size="xl"
    />
  );
};

export default CustomPicker;
