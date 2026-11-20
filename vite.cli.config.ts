import { mergeConfig } from "vite";
import { resolve } from "path";

import mcpConfig from "./vite.mcp.config";

// The Hover Inspector CLI (mcp-server/cli.ts) next to the MCP server in dist/mcp-server/, bundled the
// same way: yarn mcp:build runs this after the server build, which empties the folder first.
export default mergeConfig(mcpConfig, {
  build: {
    ssr: resolve(__dirname, "mcp-server/cli.ts"),
    emptyOutDir: false,
    rollupOptions: {
      output: {
        entryFileNames: "hover-inspector-cli.mjs",
      },
    },
  },
});
