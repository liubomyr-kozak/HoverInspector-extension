# Hover Inspector MCP server

Lets an AI agent (any MCP client) use the Hover Inspector extension
running in your own browser: the page's real palette and type scale, CSS snapshots and their diff,
screenshots, and the Automation scenarios (list, save, run, repeated-action patterns from live watching).

```
MCP client ──stdio──▶ mcp-server (Node) ◀──WebSocket 127.0.0.1:17345── extension service worker ──▶ tab
```

The MCP client starts the server. The server listens on 127.0.0.1 only and accepts only extension
origins (`chrome-extension://…`), so a web page can neither pose as the extension nor read the requests.
The extension connects to it while **the toolbar menu (⋮) → Settings → MCP bridge for AI agents** is on
(off by default) and retries every few seconds while no server runs.

## Set up

```bash
yarn install
yarn build        # the extension, load dist/chrome-mv3 in chrome://extensions
yarn mcp:build    # the server, one file: dist/mcp-server/hover-inspector-mcp.mjs
```

Add it to your agent, with the absolute path to your checkout.

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.hover-inspector]
command = "node"
args = ["/path/to/HoverInspector-extension/dist/mcp-server/hover-inspector-mcp.mjs"]
```

or in a JSON MCP config (for example Cursor `~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "hover-inspector": {
      "command": "node",
      "args": ["/path/to/HoverInspector-extension/dist/mcp-server/hover-inspector-mcp.mjs"]
    }
  }
}
```

You never start the server by hand: the agent starts it when it starts and stops it when it exits. Each
person runs it on their own computer, next to their own browser; there is nothing to deploy. Then turn on
the MCP bridge in the extension. The `status` tool tells you whether it is connected.

Environment variables:

- `HOVER_INSPECTOR_MCP_PORT`: port to listen on (default `17345`). Set the same port in the extension.
- `HOVER_INSPECTOR_EXTENSION_ID`: accept only this extension id (see `chrome://extensions`).

## Mandatory agent workflow

Before using the MCP tools or CLI for browser verification, read the whole
[canonical CLI skill](./hover-inspector-cli/SKILL.md): the work order, the evidence to report and the
tool reference. In short: every runtime check ends with a screenshot or a saved GIF, and a GIF is
recorded only after every step was found and tried without recording, in one `run-steps --record-gif`
call.

The MCP server and CLI cannot share port `17345`. Stop the MCP server before running `yarn cli ...`,
then restart it after CLI evidence collection.

## Tools

| Tool | What it returns | Needs the page |
| --- | --- | --- |
| `status` | connection, extension version | |
| `list_tabs` | tabs the extension can work in | |
| `take_screenshot` | PNG of the visible tab, like a GIF frame: Hover Inspector's UI hidden, annotations and the logo kept (see below) | |
| `start_gif_recording` / `stop_gif_recording` | records the tab as a GIF from start to stop, across calls and page loads (see below) | yes |
| `annotate` / `clear_annotations` | boxes and labels on elements (`selector` / `xpath`, `all`) or at a viewport point, for screenshots and GIFs | yes |
| `get_page_info` | viewport facts and the Page Ruler checks | yes |
| `audit_design` | colours, type styles, spacing, radii, shadows, CSS variables, issues, theme | yes |
| `get_design_theme` | the theme imported into the Color Palette tool, colour history | |
| `list_css_snapshots` / `get_css_snapshot` | saved snapshots (`maxDepth` cuts the tree) | |
| `capture_css_snapshot` | saves a page or element (`selector` / `xpath`) snapshot | yes |
| `compare_css_snapshots` | added / removed / modified elements with style and position changes | |
| `list_scenarios` / `get_scenario` | saved Automation scenarios and their steps | |
| `save_scenario` | creates or updates a scenario | |
| `run_scenario` / `get_scenario_run` | plays a scenario in a tab (`recordGif` records a GIF, see below), then its progress | yes |
| `run_steps` | clicks, types, waits… at once without saving a scenario; `recordGif` records a GIF | yes |
| `get_live_watch_patterns` | repeated action sequences with ready steps | |
| `get_console_logs` | console calls, uncaught errors, failed loads. The first call in a tab starts recording (reload the page, call again); it stops 5 min after the last call (Chromium) | |
| `get_network_requests` | fetch / XHR: method, URL, status, duration; `urlContains` / `method` narrow it, `includeBodies` adds headers and bodies (cut to `maxBodyChars`, secrets masked; kept for the newest 100 requests). Same recording rules | |
| `get_network_request` | one request by `seq` with headers and full bodies (up to 32000 characters each) | |

### GIF recordings

With `recordGif`, the server (or CLI) writes the GIF itself; the browser downloads nothing, so no download
prompt or blocked download can lose it. `gifDir` (absolute path) picks the folder, created if missing;
default: `~/Downloads`. The GIF is built after the run: `get_scenario_run` reports `gif.status`
`recording`, `encoding`, then `saved` with `gif.path` (checked on disk) or `failed` with `gif.error`.
An older server without this sends no folder, and the extension falls back to a browser download.

A GIF is a recording in real time, like a video: while it records, the page takes a frame about every
0.6 s whatever happens (waits, text appearing, annotations, page loads), and the steps of a run add the
cursor and the click ring. Each frame is shown until the next one was taken. A recording longer than
300 frames keeps going at half the frame rate (every second timer frame is dropped); the answer says so
in `gif.note`. Hover Inspector's own panel and launcher are never filmed; annotations are.

`gifStyle` (on `start_gif_recording`, `run_steps`, `run_scenario`) picks how actions look: `pointer`
(default) draws a cursor that travels to each action, a click ring and a "Clicked" label; `video` looks
like a screen recording, with no cursor or label, only a short ripple where a click lands.

`start_gif_recording` records everything the agent does in the tab until `stop_gif_recording`: several
`run_steps`, `annotate`, waits, page loads. `recordGif` on a run during such a recording is ignored (the
recording already films it). `stop_gif_recording` writes the GIF into its own `gifDir`, else the folder
given at the start, else `~/Downloads`, and answers with `gif.path`. The tab must stay in front, unless the
user turned on Settings → "Record GIFs in background tabs" (Chromium): then recordings and `take_screenshot`
work on a background tab without switching to it. Turning
Hover Inspector off in the tab ends the recording and saves it to Downloads.

```bash
yarn cli start-gif-recording --tab-id 12 --gif-dir /tmp/evidence --gif-style video
yarn cli annotate --tab-id 12 --items '[{"selector":"#total","label":"Expected 4","tone":"error"}]'
yarn cli run-steps --tab-id 12 --steps @steps.json --wait
yarn cli stop-gif-recording --tab-id 12 --title "checkout flow"
```

A `navigate` step from an agent opens its page (`enableNavigation: false` keeps it but skips it).

### Screenshots and annotations

`take_screenshot` hides Hover Inspector's own UI for the moment of the capture (panel, launcher, replay
pointer, page highlights), the way GIF frames do, and puts it back right after; `hideExtensionUi: false`
captures the tab as the user sees it. The Hover Inspector logo is drawn in the bottom-right corner unless
the user turned on "Hide logo on GIFs and screenshots"; the answer says `extensionUiHidden` and `logo`.

`annotate` draws a box around each matched element, with an optional `label` and a `tone` (`highlight`,
`error`, `warning`, `success`); `showSize: true` adds the element's size ("320 × 48") to the label, and
`arrow: true` (or `arrowFrom: {x, y}`) points an arrow at it with the label at the tail (`box: false`
leaves only the arrow). An item with `from` and `to` draws an arrow between two viewport points; one with
`x`, `y` and `label` pins a label to a point. The
boxes follow their elements on scroll. They stay until `clear_annotations` or until Hover Inspector is
switched off in the tab, and appear in screenshots and recorded GIFs. `mode: "append"` keeps the
annotations already drawn; items that match nothing come back in `problems`.

"Needs the page" tools switch Hover Inspector on in that tab (its panel opens there), because the code
that reads the page lives in the content script.

While an agent works in a tab (any tool that takes a `tabId`), Chromium shows it: the tab sits in a violet
"AI agent" tab group and shows an "AI" favicon. Both are undone 10 s after the agent's last request, when the
bridge is turned off or when the tab closes. A tab already in one of the user's own groups stays there (only
its favicon changes). Firefox has no tab groups, so it only gets the favicon.

## CLI

When no MCP client is at hand, the same tools run from a terminal. `yarn mcp:build` also builds
`dist/mcp-server/hover-inspector-cli.mjs`; `yarn cli <command>` runs it. Each tool is a command named
like the tool with dashes (`list_tabs` → `list-tabs`), its parameters are flags, and the JSON answer goes
to stdout (errors to stderr; exit code 0 done, 1 the call failed, 2 the command was typed wrong).

```bash
yarn cli                                   # list the commands
yarn cli audit-design --help               # one command's parameters
yarn cli status
yarn cli list-tabs --compact
yarn cli take-screenshot --tab-id 12 --out page.png
yarn cli annotate --items '[{"selector":"#total","label":"Expected 4","tone":"error"}]'
yarn cli audit-design --grid 8
yarn cli run-steps --steps @steps.json --record-gif --wait
yarn cli get-scenario --id abc123
```

- A flag value is read as JSON when the tool's schema accepts that (`--tab-id 12`, `--no-activate`,
  `--steps '[…]'`), otherwise as text. `@file` reads the value from a file; `--json '{…}'` or
  `--json @params.json` passes all parameters at once (flags override it).
- `run-scenario` and `run-steps` return right away; `--wait` polls `get-scenario-run` and prints the final
  state (`--timeout` seconds, default 300; exit code 1 when the run ended with an error). `--record-gif` needs
  `--wait`, which then also waits for the GIF; `--gif-dir` picks its folder (exit code 1 when the GIF failed).
- Like the server, the CLI listens on the bridge port for the extension (`--port` or
  `HOVER_INSPECTOR_MCP_PORT`, default `17345`) and waits up to 35 s for it to connect. Only one process can
  hold the port: close the MCP server before using the CLI (the CLI says so when the port is taken).

## Code

- `mcp-server/`: the Node server (`main.ts`, `extensionBridge.ts` for the socket, `tools.ts` registers the
  tools). `toolDefinitions.ts` is the one list of tools (schemas, descriptions) that the server and the CLI
  (`cli.ts`, `cliArgs.ts`, `waitForRun.ts`) share, and `invoke.ts` is the request both send.
- `entrypoints/core/mcp/`: message types and guards shared by both ends.
- `entrypoints/background/mcpBridge/`: the extension's end: connection, request handlers.
- `entrypoints/content/mcp/contentTools.ts`: the page operations.

To add a capability: add a `BridgeMethod` (and a `ContentMethod` if it needs the page), handle it in
`background/mcpBridge/handlers.ts`, and add the tool to `mcp-server/toolDefinitions.ts` (the MCP server and the CLI both pick it up).
