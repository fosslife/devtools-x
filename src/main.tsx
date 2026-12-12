import "./index.css";
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";

import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import { ErrorBoundary } from "./Components/ErrorBoundary";
import { AppContextProvider } from "./Contexts/AppContextProvider";
import { theme } from "./Theme";

const root = createRoot(document.getElementById("root") as Element);

root.render(
  <React.StrictMode>
    <BrowserRouter>
      <MantineProvider theme={theme} defaultColorScheme={"dark"}>
        <Notifications position="top-right" />
        <ErrorBoundary
          scope="app"
          path={window.location.pathname}
          onRetry={() => window.location.reload()}
        >
          <AppContextProvider>
            <App />
          </AppContextProvider>
        </ErrorBoundary>
      </MantineProvider>
    </BrowserRouter>
  </React.StrictMode>
);
