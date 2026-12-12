import "./anim.css";
import classes from "./App.module.css";
import "@mantine/spotlight/styles.css";
import "shepherd.js/dist/css/shepherd.css";

import loadable from "@loadable/component";
import {
  Box,
  Drawer,
  Group,
  Kbd,
  Modal,
  Stack,
  Table,
  Text,
  useMantineColorScheme,
} from "@mantine/core";
import { Spotlight } from "@mantine/spotlight";
import { loader } from "@monaco-editor/react";
import { useEffect, useState } from "react";
import { IconSearch } from "@tabler/icons-react";
import Shepherd from "shepherd.js";
import steps from "./utils/steps";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  Group as PanelGroup,
  Panel,
  Separator,
  useDefaultLayout,
  usePanelRef,
} from "react-resizable-panels";
import { check } from "@tauri-apps/plugin-updater";

// NOTE: keep Num converter here, do not lazy load. there's a rare crashing bug.
import Nums from "./Features/number-tools/Nums";
import { data, Navbar } from "./Layout/Navbar";
import { Settings } from "./Layout/Settings";
import { useDisclosure, useWindowEvent } from "@mantine/hooks";
import { trackOtherEvent, trackPageView } from "./utils/analytics";
import { db, startupNotices } from "./utils";
import { notifications } from "@mantine/notifications";
import { ErrorBoundary } from "./Components/ErrorBoundary";
import { ask } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";

// Lazy load components
const Welcome = loadable(() => import("./Components/Welcome"));
const Hash = loadable(() => import("./Features/hash/Hash"));
const FileHash = loadable(() => import("./Features/hash/FileHash"));
const JsonFormatter = loadable(() => import("./Features/json/JsonFormatter"));
const Random = loadable(() => import("./Features/random/Random"));
const JWT = loadable(() => import("./Features/jwt/JWT"));
// const Nums = loadable(() => import("./Features/nums/Nums"));
const Sql = loadable(() => import("./Features/sql/Sql"));
const Colors = loadable(() => import("./Features/colors/Colors"));
const ColorHarmonies = loadable(
  () => import("./Features/colors/ColorHarmonies")
);
const ColorTesting = loadable(() => import("./Features/colors/ColorTesting"));

const RegexTester = loadable(() => import("./Features/regex/RegexTester"));
const TextDiff = loadable(() => import("./Features/text/TextDiff"));
const TextUtils = loadable(() => import("./Features/text/TextUtils"));
const Markdown = loadable(() => import("./Features/markdown/Markdown"));
const Readme = loadable(() => import("./Features/markdown/Readme"));
const Snippets = loadable(() => import("./Features/snippets/Snippets"));
const YamlJson = loadable(() => import("./Features/json-yaml/Yaml"));
const Pastebin = loadable(() => import("./Features/pastebin/Pastebin"));
const Repl = loadable(() => import("./Features/repl/Repl"));
const Image = loadable(() => import("./Features/image/Image"));
const Playground = loadable(
  () => import("./Features/react-playground/Playground")
);
const Rest = loadable(() => import("./Features/rest/Rest"));
const UnitConverter = loadable(
  () => import("./Features/unit-converter/UnitConverter")
);
const Epoch = loadable(() => import("./Features/epoch/Epoch"));
const Stateless = loadable(() => import("./Features/password"));
const Base64Image = loadable(() => import("./Features/base64/Base64Image"));
const Base64Text = loadable(() => import("./Features/base64/Base64Text"));
const Quicktpe = loadable(() => import("./Features/quicktype/Quicktype"));
const Ping = loadable(() => import("./Features/ping/Ping"));
const HtmlMinifier = loadable(() => import("./Features/minifiers/html"));
const CssMinifier = loadable(() => import("./Features/minifiers/css"));
const JsMinifier = loadable(() => import("./Features/minifiers/js"));
const UrlParser = loadable(() => import("./Features/url/UrlParser"));
const UrlEncoder = loadable(() => import("./Features/url/UrlEncoder"));
const HtmlPreview = loadable(
  () => import("./Features/html-preview/HtmlPreview")
);
const BulkImage = loadable(() => import("./Features/image/BulkImage"));
const Lorem = loadable(() => import("./Features/lorem/Lorem"));
const QrCode = loadable(() => import("./Features/qrcode/QrCode"));
const PdfReader = loadable(() => import("./Features/pdf/PdfReader"));
const Cron = loadable(() => import("./Features/cron/Cron"));
const Ids = loadable(() => import("./Features/ids/Ids"));
const Compress = loadable(() => import("./Features/text/TextCompress"));
const Faker = loadable(() => import("./Features/faker/Faker"));
const CssPlayground = loadable(() => import("./Features/css/CssPlayground"));
const SvgPreview = loadable(() => import("./Features/svg/Svg"));

const QrReadcer = loadable(() => import("./Features/qrcode/QrCodeReader"));
const HmacGenerator = loadable(() => import("./Features/hash/HmacGenerator"));
const ImageCrop = loadable(() => import("./Features/image/ImageCrop"));

const shortCuts = [
  {
    key: "mod + k",
    action: "Open spotlight",
  },
  {
    key: "/",
    action: "Open spotlight",
  },
  {
    key: "shift + ?",
    action: "Open shortcuts and help",
  },
  {
    key: "mod + t",
    action: "Toggle theme",
  },
  {
    key: "mod + b",
    action: "toggle sidebar collapse",
  },
  {
    key: "(mod + k) + (mod + d)",
    action: "editor dark theme, anywhere",
  },
  {
    key: "(mod + k) + (mod + l)",
    action: "editor light theme, anywhere",
  },
];

function App() {
  const location = useLocation();
  const nav = useNavigate();
  const [opened, { open, close }] = useDisclosure();

  const { toggleColorScheme } = useMantineColorScheme();

  const [tour] = useState(
    () =>
      new Shepherd.Tour({
        defaultStepOptions: {
          cancelIcon: {
            enabled: true,
          },
        },
        useModalOverlay: true,
        steps: steps,
      })
  );

  const [displayLocation, setDisplayLocation] = useState(location);
  const [transitionStage, setTransistionStage] = useState("fadeIn");
  const [settingsOpened, setSettingsOpened] = useState(false);

  useEffect(() => {
    // splice empties the list, so StrictMode's second run shows nothing twice.
    for (const notice of startupNotices.splice(0)) {
      notifications.show({ ...notice, color: "yellow", autoClose: false });
    }
  }, []);

  useEffect(() => {
    async function init() {
      const update = await check();
      if (update === null) {
        console.log("no update");
        // can re use this logic to manually check for updates
      } else if (update?.available) {
        const yes = await ask(
          `Update to ${update.version} is available!\n\nRelease notes: ${update.body}`,
          {
            title: "Update Available",
            kind: "info",
            okLabel: "Update",
            cancelLabel: "Cancel",
          }
        );
        if (yes) {
          await update.downloadAndInstall();
          await relaunch();
        }
      }

      const isFirstTime = await db.get("firstTime");
      if (isFirstTime === true) {
        tour.start();
        await db.set("firstTime", false);
        await db.save();
      }
    }

    init();
  }, []);

  useEffect(() => {
    if (location.pathname !== displayLocation.pathname)
      setTransistionStage("fadeOut");
  }, [location, displayLocation]);

  useEffect(() => {
    // monaco loader setup
    if (process.env.NODE_ENV === "production") {
      loader.config({ paths: { vs: "/vs" } });
    }
  }, []);

  useEffect(() => {
    trackPageView(location.pathname);
  }, [location]);

  const listener = (e: KeyboardEvent) => {
    if (e.shiftKey && e.key === "?") {
      trackOtherEvent("shortcut", {
        key: "shift + ?",
        action: "open-shortcut",
      });
      open();
    }
    if (e.key === "Escape") {
      close();
    }
    if (e.ctrlKey && e.key === "t") {
      trackOtherEvent("shortcut", {
        key: "mod + t",
        action: "toggle-theme",
      });
      toggleColorScheme();
    }
  };

  useWindowEvent("keydown", listener);

  const [iconMode, setIconMode] = useState(false);

  const panelRef = usePanelRef();
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: "navbar-layout",
    storage: localStorage,
  });

  useEffect(() => {
    if (panelRef.current) {
      panelRef.current.resize("50%");
    }
  }, []);

  return (
    <Box className={classes.container}>
      <PanelGroup
        orientation="horizontal"
        defaultLayout={defaultLayout}
        onLayoutChanged={onLayoutChanged}
      >
        <Panel
          id="navbar"
          defaultSize="5%"
          maxSize="20%"
          minSize="8%"
          collapsible
          collapsedSize="5%"
          panelRef={panelRef}
          onResize={() => {
            setIconMode(panelRef.current?.isCollapsed() ?? false);
          }}
        >
          <Navbar iconMode={iconMode} setIconMode={(v) => setIconMode(v)} />
        </Panel>
        <Separator
          style={{ backgroundColor: "var(--mantine-color-brand-5)", width: 1 }}
        />
        <Panel>
          <Group
            className={`${transitionStage} ${classes.body}`}
            grow
            align="start"
            onAnimationEnd={() => {
              if (transitionStage === "fadeOut") {
                setTransistionStage("fadeIn");
                setDisplayLocation(location);
              }
            }}
          >
            <Stack gap={2} h="100%">
              <ErrorBoundary scope="tool" path={displayLocation.pathname}>
                <Routes location={displayLocation}>
                  <Route
                    path="/"
                    element={
                      <Welcome
                        openSettings={(t: boolean) => setSettingsOpened(t)}
                      />
                    }
                  ></Route>
                  <Route
                    path="/json-formatter"
                    element={<JsonFormatter />}
                  ></Route>
                  <Route path="/hash-text" element={<Hash />}></Route>
                  <Route path="/hash-file" element={<FileHash />}></Route>
                  <Route path="/password" element={<Random />}></Route>
                  <Route path="/jwt" element={<JWT />}></Route>
                  <Route path="/nums" element={<Nums />}></Route>
                  <Route path="/sql" element={<Sql />}></Route>
                  <Route path="/colors" element={<Colors />}></Route>
                  <Route path="/harmonies" element={<ColorHarmonies />}></Route>
                  <Route
                    path="/color-testing"
                    element={<ColorTesting />}
                  ></Route>
                  <Route path="/regex" element={<RegexTester />}></Route>
                  <Route path="/diff" element={<TextDiff />}></Route>
                  <Route path="/text" element={<TextUtils />}></Route>
                  <Route path="/markdown" element={<Markdown />}></Route>
                  <Route path="/readme" element={<Readme />}></Route>
                  <Route path="/yamljson" element={<YamlJson />}></Route>
                  <Route path="/snippets" element={<Snippets />}></Route>
                  <Route path="/pastebin" element={<Pastebin />}></Route>
                  <Route path="/repl" element={<Repl />}></Route>
                  <Route path="/image" element={<Image />}></Route>
                  <Route path="/bulk-image" element={<BulkImage />}></Route>
                  <Route path="/units" element={<UnitConverter />}></Route>
                  <Route path="/playground" element={<Playground />}></Route>
                  <Route path="/rest" element={<Rest />}></Route>
                  <Route path="/epoch" element={<Epoch />}></Route>
                  <Route path="/stateless" element={<Stateless />}></Route>
                  <Route path="/base64-image" element={<Base64Image />}></Route>
                  <Route path="/base64-text" element={<Base64Text />}></Route>
                  <Route path="/quicktype" element={<Quicktpe />}></Route>
                  <Route path="/ping" element={<Ping />}></Route>
                  <Route
                    path="/html-minifier"
                    element={<HtmlMinifier />}
                  ></Route>
                  <Route path="/css-minifier" element={<CssMinifier />}></Route>
                  <Route path="/js-minifier" element={<JsMinifier />}></Route>
                  <Route path="/url-parser" element={<UrlParser />}></Route>
                  <Route path="/url-encoder" element={<UrlEncoder />}></Route>
                  <Route path="/html-preview" element={<HtmlPreview />}></Route>
                  <Route path="/lorem" element={<Lorem />}></Route>
                  <Route path="/qrcode" element={<QrCode />}></Route>
                  <Route path="/pdf-reader" element={<PdfReader />}></Route>
                  <Route path="/cron" element={<Cron />}></Route>
                  <Route path="/ids" element={<Ids />}></Route>
                  <Route path="/compress" element={<Compress />}></Route>
                  <Route path="/faker" element={<Faker />}></Route>
                  <Route
                    path="/cssplayground"
                    element={<CssPlayground />}
                  ></Route>
                  <Route path="/svg-preview" element={<SvgPreview />}></Route>
                  <Route path="/qrcode-reader" element={<QrReadcer />}></Route>
                  <Route
                    path="/hmac-generator"
                    element={<HmacGenerator />}
                  ></Route>
                  <Route path="/image-crop" element={<ImageCrop />}></Route>
                </Routes>
              </ErrorBoundary>
            </Stack>
          </Group>
        </Panel>
      </PanelGroup>
      <Drawer
        position="right"
        opened={settingsOpened}
        onClose={() => setSettingsOpened(false)}
        title="Settings"
        padding="xl"
      >
        <Settings />
      </Drawer>
      <Spotlight
        shortcut={["mod + k", "/"]}
        searchProps={{
          leftSection: <IconSearch />,
          placeholder: "Jump to",
        }}
        actions={data.map((a) => ({
          id: a.to,
          label: a.text,
          onClick: () => {
            trackOtherEvent("shortcut", {
              key: "mod + k",
              action: "spotlight-search",
              to: a.to,
            });
            nav(a.to);
          },
          icon: a.icon,
        }))}
      ></Spotlight>
      <Modal
        opened={opened}
        onClose={close}
        size="75%"
        title="Shortcuts and help"
      >
        <Modal.Body>
          <Text c="dimmed">
            <Kbd>mod</Kbd> is <Kbd>Ctrl</Kbd> on windows/linux
          </Text>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Shortcut</Table.Th>
                <Table.Th>Action</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shortCuts.map((s) => (
                <Table.Tr key={s.key}>
                  <Table.Td>
                    <Kbd>{s.key}</Kbd>
                  </Table.Td>
                  <Table.Td>{s.action}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <br />
        </Modal.Body>
      </Modal>
    </Box>
  );
}

export default App;
