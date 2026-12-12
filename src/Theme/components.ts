import { MantineThemeComponents } from "@mantine/core";

export const customComponents: MantineThemeComponents = {
  TextInput: {
    defaultProps: {
      styles: {
        label: {
          marginBlock: 10,
        },
      },
    },
  },
  PasswordInput: {
    defaultProps: {
      styles: {
        label: {
          marginBlock: 10,
        },
      },
    },
  },
  Select: {
    defaultProps: {
      styles: {
        label: {
          marginBottom: 10,
        },
      },
    },
  },
  NativeSelect: {
    defaultProps: {
      styles: {
        label: {
          marginBottom: 10,
        },
      },
    },
  },
  NumberInput: {
    defaultProps: {
      styles: {
        label: {
          marginBottom: 10,
        },
      },
    },
  },
  Tabs: {
    defaultProps: {
      // Mantine 9 hides inactive panels with React's <Activity> by default. A hidden Activity
      // runs effect cleanups, which disposes a Monaco editor while @monaco-editor/react keeps
      // its reference, so showing the tab again throws "InstantiationService has been
      // disposed". display: none keeps the editor alive.
      keepMountedMode: "display-none",
    },
  },
};
