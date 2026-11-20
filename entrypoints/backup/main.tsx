import React from "react";
import { createRoot } from "react-dom/client";
import { ConfigProvider } from "antd";

import { antdTheme } from "@entrypoints/shared/styles/tokens";
import { BackupAction, isBackupAction } from "@entrypoints/core/backup/messages";

import { BackupPage } from "./BackupPage";
import "./style.css";

const hash = window.location.hash.slice(1);
const action = isBackupAction(hash) ? hash : BackupAction.LOAD;
const container = document.getElementById("root");

// Only the components this page uses: the full theme carries a Cascader token antd's types reject
const theme = {
  token: antdTheme.token,
  components: { Button: antdTheme.components.Button },
};

if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <ConfigProvider theme={theme}>
        <BackupPage action={action} />
      </ConfigProvider>
    </React.StrictMode>,
  );
}
