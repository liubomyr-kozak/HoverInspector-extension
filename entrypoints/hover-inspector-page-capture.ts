import { installPageCapture } from "@entrypoints/core/pageCapture/install";

/**
 * Registered by the background (background/pageCapture.ts) to run in the page's own world at
 * document_start while the MCP bridge is on. The file name doubles as the global variable the build
 * wraps the script in, so it is long enough not to collide with a page's own variables.
 */
export default defineUnlistedScript(() => {
  installPageCapture();
});
