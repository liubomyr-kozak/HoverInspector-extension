import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { defineConfig, UserConfig } from "wxt";

import Svgr from "vite-plugin-svgr";

/**
 * Public key of local (staging) builds. Chrome derives an unpacked extension's id from its folder, so every
 * dist folder used to get its own id and its own empty storage. With a fixed key the id stays
 * pficbcchdnnpggiiklmbfjenfnlabiil and saved data survives rebuilds. Only the public half is here: it cannot
 * publish anything. The store build keeps the store's own id.
 */
const STAGING_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAibyghzckI4YExkdI4H5hMjxzmsH3I2zOWrotasTP0XwRp8LFHPWceUyPFYf6b5et9bKymHPaKAZUr8Vn1fTBzyKp7mZElrQfQSN+MuIzKapJog4qfxC6Kksnm/MXA/oQA/dCA/I5ZxKXmGDybrykHpKFg++smQwPRx0/8lBw6S7hPosRFOwcbMc3RB4PmEcMpPqZj7YnsM8fTMkDJv1FCrJlPwnHYjcx9kOD07dHCvLrDBSSEudJ7oBnK5G99GNHr6IWLAwvEwjr3LHJc2M1amI0NwpXuB6Y9whqr6GNhn3lWoMuAct8n7KQTylBI4KoRRXJ0o3PAkQNQR1hIiIRbQIDAQAB";

const isChromium = (browser: string) => browser !== "firefox" && browser !== "safari";

/**
 * Identifies this build. The background knows the one it was built with (`__HI_BUILD_ID__`) and an extension loaded
 * from a folder reloads itself when build-info.json there names a newer one (background/devReload.ts).
 */
const BUILD_ID = String(Date.now());
const BUILD_INFO_FILE = "build-info.json";

// See https://wxt.dev/api/config.html
export default defineConfig({
  manifest: ({ mode, browser }) => ({
    ...(mode === "staging" && isChromium(browser) ? { key: STAGING_KEY } : {}),
    name: "Hover inspector",
    short_name: "Inspector",
    description:
      "Inspector is the tool which mimic display dimension between selected and hover element. It would be good for designers, QA",
    homepage_url: "https://github.com/liubomyr-kozak/HoverInspector-extension",
    update_url: "https://clients2.google.com/service/update2/crx",
    manifest_version: 3,
    // <all_urls> rather than *://*/*: chrome.tabs.captureVisibleTab (MCP screenshots) accepts only <all_urls>
    // or activeTab. Chrome shows the same "all websites" permission for both.
    host_permissions: ["<all_urls>"],
    action: {
      default_icon: "icon/32.png",
    },
    permissions: [
      "activeTab",
      "scripting",
      "background",
      "storage",
      "unlimitedStorage",
      "alarms",
      // Backup auto-save builds its file in an offscreen document: the service worker cannot make blob URLs
      ...(isChromium(browser) ? ["offscreen"] : []),
      // Groups the tab an AI agent works in; Firefox has no tab groups API
      ...(isChromium(browser) ? ["tabGroups"] : []),
      // GIF frames and agent screenshots of a background tab, only while the user's "Record GIFs in background
      // tabs" setting is on. Chrome does not allow it as an optional permission; Firefox and Safari have none.
      ...(isChromium(browser) ? ["debugger"] : []),
    ],
    // Backup auto-save; asked for only when the user turns it on, so updates do not need a new approval
    optional_permissions: ["downloads"],
    browser_specific_settings: {
      gecko: {
        id: "https://liubomyr-kozak.github.io/hover-inspector/",
      },
    },
  }),
  manifestVersion: 3,
  // yarn dev keeps one Chrome profile in .wxt/ (git-ignored), so the extension's data survives restarts
  webExt: {
    chromiumArgs: ["--user-data-dir=./.wxt/chrome-data"],
  },
  modules: ["@wxt-dev/module-react"],
  outDir: "dist",
  // Release zips go to archives/ (git-ignored), named by version
  zip: {
    artifactTemplate: "../archives/{{packageVersion}}-{{browser}}.zip",
  },
  alias: {
    "@": "./",
    "@assets": "./assets",
    "@components": "./components",
    "@composables": "./composables",
    "@entrypoints": "./entrypoints",
    "@hooks": "./hooks",
    "@modules": "./modules",
    "@utils": "./utils",
  },
  // WXT sets NODE_ENV to the mode: "production" is the store build, "staging" is the local build of
  // the installed extension (not minified, with source maps). "development" belongs to the standalone page; see the scripts in package.json.
  vite: ({ mode }) => ({
    build: mode === "production" ? {} : { minify: false, sourcemap: true },
    define: { __HI_BUILD_ID__: JSON.stringify(BUILD_ID) },
    // React (and its hot reload) comes from @wxt-dev/module-react; adding react() here too injects the
    // refresh preamble twice and the dev server fails with "inWebWorker has already been declared".
    plugins: [Svgr()],
    resolve: {
      // The default react-toastify build injects its stylesheet (and :root variables) into the page's
      // <head>. Our toasts live in the shadow root, which gets the CSS separately (see content/app.tsx).
      alias: [{ find: /^react-toastify$/, replacement: "react-toastify/unstyled" }],
    },
  }),
  test: {
    environment: "jsdom", // provides window, document, etc.
  },
  hooks: {
    // Written last, once every other file of the build is in place: a reload never picks up a half-written build
    "build:done": (wxt) => {
      const info = { buildId: BUILD_ID, builtAt: new Date(Number(BUILD_ID)).toISOString() };
      writeFileSync(join(wxt.config.outDir, BUILD_INFO_FILE), `${JSON.stringify(info)}\n`);
    },
  },
} as UserConfig);
