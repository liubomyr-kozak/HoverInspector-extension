---
name: hover-inspector-cli
description: Prepares browser evidence in the user's real browser with the Hover Inspector MCP tools - screenshots, a GIF or video of a flow, bug reproduction, UI change verification, page styles, console and network. Use when asked to prepare evidence, show or prove that something works, record a GIF or video, reproduce a bug, take a screenshot, or check a page in the browser. For a flow it maps the route without recording first, then records the whole flow once.
---

# Hover Inspector: browser evidence

Works with any agent that has the `hover-inspector` MCP server. Tool names below are the MCP names
(`run_steps`); some agents show them with a prefix, e.g. `mcp__hover-inspector__run_steps`. If you do
not see them, search or list the tools of the `hover-inspector` server before doing anything else.

You MUST use these MCP tools. Use the `yarn cli …` commands (end of this file) only when the user asks for
the CLI, or when the MCP server is not available: then tell the user and ask before switching.

## Checklist

Copy this into your reply and tick each item as you finish it. Do not start an item before the one above
it is done.

```
Evidence checklist
- [ ] 1. App and tab: the user's running app found, tab picked from list_tabs
- [ ] 2. Elements found: XPaths from capture_css_snapshot / get_css_snapshot
- [ ] 3. Dry run passed: whole flow in one run_steps without recordGif, checked in get_scenario_run
- [ ] 4. Gate: the dry run passed every step
- [ ] 5. Recorded once: same steps with recordGif, gif.status is saved
- [ ] 6. GIF opened and read; console and network checked
- [ ] 7. Report written
```

## What counts as evidence

- Anything the user does on a page (click, open, type, change state): a **GIF of the whole flow**. This
  is the default; a PNG alone is not enough.
- A static state (a layout, a text on screen): a PNG from `take_screenshot`.
- No saved GIF or PNG, no claim of success. If the GIF fails, take a PNG and report the failure.

## Steps

### 1. App and tab

- Work in the app as the user already runs it: their open tab, dev server, environment and signed-in
  session. Do not start your own server or another build: it gives evidence about the wrong app.
- If no tab shows the app, use the launch config it had before (the agent's launch config,
  `package.json` scripts, the command in the task). If that is not clear, ask the user which command,
  URL and environment to use.
- `list_tabs`, then pick the tab. Never guess a `tabId`. Redact query strings, OAuth codes, tokens and
  session ids in everything you report.

### 2. Find the elements (text only)

Check with text, not pictures: a JSON answer is read in a moment, a screenshot costs far more time and
tokens. Take a screenshot only when the text answers cannot explain what happened.

- `capture_css_snapshot` with a `selector` (or `xpath`) near what the flow touches, then `get_css_snapshot`
  with a small `maxDepth`: tags, ids, classes, bounds and XPaths (`withId`, `withAttributes`,
  `optimized`, …). Take the XPaths from there; do not invent selectors.
- `get_live_watch_patterns` gives steps the user already did.
- `get_page_info` gives viewport facts; `audit_design` palette, type and spacing when the task is about design.

### 3. Dry run (no recording)

Write the whole flow as one `steps` list and run it once with `run_steps`, without `recordGif`:

```json
[
  { "type": "navigate", "value": "<START_URL>" },
  { "type": "waitElementVisible", "xpath": "<BUTTON_XPATH>" },
  { "type": "click", "xpath": "<BUTTON_XPATH>" },
  { "type": "waitElementVisible", "xpath": "<RESULT_XPATH>" },
  { "type": "getText", "xpath": "<RESULT_XPATH>", "value": "resultText" }
]
```

- Start with `navigate` to the start URL, so the dry run and the recording start from the same state.
- After every action, `waitElementVisible` on what it should show: a passed wait is the check that it
  appeared. Do not wait a fixed time.
- `getText` reads text the requirement is about; `get_scenario_run` returns it in `texts`.

Poll `get_scenario_run` until `executing` is false. Its status, current step and error tell which step
failed and why. Fix that step (another XPath from the snapshot, a missing wait) and run the dry run again.
Only if the text does not explain the failure, take one `take_screenshot` to look.

### 4. Gate

Record only after a dry run in which every step passed and `texts` show what the requirement expects.

### 5. Record once

`run_steps` with the same `steps` list as the passed dry run, `tabId`, `recordGif: true`, `gifDir` (absolute evidence folder)
and a short `title`. Poll `get_scenario_run` until `executing` is false and `gif.status` is `saved`; the
answer gives `gif.path`.

If a step fails, fix the list and record the whole flow again, so the GIF shows one clean pass. Never
explore while a recording runs.

Use `start_gif_recording` … `stop_gif_recording` only when the GIF must also show `annotate` boxes or
several separate calls. The route is still mapped first: everything between start and stop is filmed,
including the time between your calls.

### 6. Check the evidence

- Open the saved GIF and look at it once. It must show the flow, not an error overlay, a spinner or a blank
  page. It is the one picture the task needs; a separate final PNG only when the user asks for one.
- `get_console_logs` and `get_network_requests` with `onlyProblems: true`. The first call starts recording
  and may return nothing: repeat the action, then ask again. `get_network_requests` with `urlContains` and
  `includeBodies: true`, or `get_network_request` with `seq`, proves what an endpoint returned.

### 7. Report

- tab title and redacted origin;
- the GIF path (and screenshot paths), each one opened by you;
- the steps and XPaths used;
- console and network findings; design-audit score when used;
- every limitation, skipped check, missing live data and failed artifact.

A successful call proves the extension accepted the action, not that the requirement passed. The live tab
may run another build, environment or backend data than the checkout: say so when it matters. Do not
commit screenshots or GIFs unless the user asks.

## Rules

- Ask before submitting, saving, deleting, sending, typing the user's data or leaving unsaved work.
- `getText` stores text for later steps as `${name}`, and `get_scenario_run` returns it in `texts`.
- Any page tool opens the Hover Inspector panel in the tab; screenshots and GIFs leave it out.
  `take_screenshot` on a tab where Hover Inspector is off does not switch it on.
- **Background tabs.** With the user's setting "Record GIFs in background tabs" on (Chromium), screenshots
  and GIF frames of a background tab are taken where they are; the user's tab stays in front
  (`activated: false`). The browser shows a "started debugging" bar meanwhile, and a hidden tab gets fewer
  frames. With it off, the tab is brought to the front and must stay there while a GIF records
  (`activate: false` refuses instead). If `gif.skipped` counts frames, ask the user to turn the setting on
  or keep the tab in front. Never change the user's settings yourself.

## Reference

### Tools

| Need | Tool | Notes |
| --- | --- | --- |
| Bridge works | `status` | Extension version and methods |
| Tabs | `list_tabs` | `tabId`, title, URL |
| Page now | `take_screenshot` | Viewport PNG; Hover Inspector's UI left out (`hideExtensionUi: false` keeps it) |
| Steps | `run_steps` | Step types: `click`, `hover`, `input`, `value`, `select`, `keyPress`, `getText`, `waitElementVisible`, `wait` (ms), `navigate` (URL) |
| Saved flow | `run_scenario` + `get_scenario_run` | Poll until `executing` is false |
| GIF of one run | `recordGif: true` on `run_steps` / `run_scenario` | `gifStyle: "video"`: no cursor, a ripple on clicks |
| GIF of several calls | `start_gif_recording` … `stop_gif_recording` | `gif.path` on stop |
| Mark the page | `annotate` / `clear_annotations` | Box + label; `tone`: `highlight`, `error`, `warning`, `success`; `showSize`, `arrow`, `all`, free `from`/`to` or `x`/`y` |
| Viewport facts | `get_page_info` | Sizes, DPR, zoom, overflow, small tap targets |
| Design facts | `audit_design` | Palette, type, spacing, issues, score |
| Element structure | `capture_css_snapshot`, `get_css_snapshot`, `compare_css_snapshots` | XPaths, computed styles, before/after |
| User's flows | `get_live_watch_patterns` | Ready steps |
| Errors | `get_console_logs`, `get_network_requests`, `get_network_request` | Bodies up to 32000 chars, newest 100 requests, `[redacted]` secrets |

GIF facts: a frame about every 0.6 s plus the cursor and clicks; beyond 300 frames it keeps going at half
the rate (`gif.note`); `gif.status` `recording` / `encoding` means keep polling, `failed` means no GIF.

A GIF that shows any of these was recorded before the route was mapped:

| In the GIF | Do instead |
| --- | --- |
| Dev error overlay or blank page at the start | A passing dry run before recording (step 3) |
| Many frames of spinners | Wait for the element the next step needs |
| The same panel opened and closed several times | Fix the steps in the dry run, not in the recording |
| Long runs of identical frames | One `run_steps` call with `recordGif` |

### CLI (only when the user asks, or MCP is not available)

Every tool is also a CLI command, with dashes instead of underscores and flags instead of fields:
`yarn cli run-steps --tab-id 12 --steps @steps.json --record-gif --gif-dir /tmp/evidence --wait`.
Run it in the Hover Inspector repository after `yarn mcp:build`. The CLI and the MCP server share port
`17345`: note how the running server was started (`lsof -nP -iTCP:17345 -sTCP:LISTEN`, then
`ps -o command= -p <PID>`), stop it, run the CLI, then start the server again exactly that way; if you
cannot tell how, ask the user. JSON flags take inline JSON or `@file`. Exit codes: `0` done, `1` bridge,
tool or run failure, `2` invalid command or arguments.
