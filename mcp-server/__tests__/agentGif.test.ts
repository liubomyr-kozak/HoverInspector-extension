import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AGENT_GIF_DIR_PARAM, AgentGifStatus, BridgeMethod } from "../../entrypoints/core/mcp/types";
import { isGifSettled, prepareGifRun, settleGifReport, settleStoppedGif } from "../agentGif";

const GIF = Buffer.from("GIF89a-test-bytes");

describe("agent GIF files", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hi-gif-"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const ready = (dir: string, extra: Record<string, unknown> = {}) => ({
    executing: false,
    gif: { status: AgentGifStatus.READY, dir, file: "proof-2026.gif", base64: GIF.toString("base64"), ...extra },
  });

  it("creates the chosen folder and sends its absolute path instead of gifDir", () => {
    const params = prepareGifRun(BridgeMethod.RUN_STEPS, { recordGif: true, gifDir: "evidence/gifs", steps: [] }, root);
    expect(params).toEqual({ recordGif: true, steps: [], [AGENT_GIF_DIR_PARAM]: join(root, "evidence/gifs") });
  });

  it("leaves runs without recordGif and other methods alone", () => {
    const params = { gifDir: "x" };
    expect(prepareGifRun(BridgeMethod.RUN_STEPS, params, root)).toBe(params);
    expect(prepareGifRun(BridgeMethod.GET_PAGE_INFO, { recordGif: true }, root)).toEqual({ recordGif: true });
  });

  it("prepares the folder of start_gif_recording without needing recordGif", () => {
    const params = prepareGifRun(BridgeMethod.START_GIF_RECORDING, { gifDir: "rec" }, root);
    expect(params).toEqual({ [AGENT_GIF_DIR_PARAM]: join(root, "rec") });
  });

  it("writes a stopped recording into the folder of the stop call, else the one kept from the start", () => {
    const stopped = (dir: string) => ({ frameCount: 3, gif: { status: AgentGifStatus.READY, dir, file: "agent.gif", base64: GIF.toString("base64") } });
    // A separate process (CLI) that never saw the start: the folder from the extension is prepared here
    const fromStart = settleStoppedGif(stopped(join(root, "from-start")), undefined, root) as { gif: Record<string, unknown> };
    expect(fromStart.gif).toMatchObject({ status: AgentGifStatus.SAVED, path: join(root, "from-start", "agent.gif") });
    const override = settleStoppedGif(stopped(join(root, "from-start")), "chosen", root) as { gif: Record<string, unknown> };
    expect(override.gif).toMatchObject({ status: AgentGifStatus.SAVED, path: join(root, "chosen", "agent.gif") });
    expect(readFileSync(join(root, "chosen", "agent.gif"))).toEqual(GIF);
  });

  it("passes a failed recording on without writing anything", () => {
    const failed = settleStoppedGif({ gif: { status: AgentGifStatus.FAILED, dir: "", error: "No frames" } }, undefined, root);
    expect(failed).toMatchObject({ gif: { status: AgentGifStatus.FAILED, error: "No frames" } });
  });

  it("rejects an empty gifDir", () => {
    expect(() => prepareGifRun(BridgeMethod.RUN_SCENARIO, { recordGif: true, gifDir: " " }, root)).toThrow(/gifDir/);
  });

  it("writes the handed-over GIF and reports its path without the bytes", () => {
    const dir = prepareGifRun(BridgeMethod.RUN_STEPS, { recordGif: true, gifDir: root }, root)[AGENT_GIF_DIR_PARAM] as string;
    const settled = settleGifReport(ready(dir, { note: "GIF stopped at 300 frames" })) as { gif: Record<string, unknown> };
    const path = join(dir, "proof-2026.gif");
    expect(settled.gif).toEqual({
      status: AgentGifStatus.SAVED,
      dir,
      file: "proof-2026.gif",
      path,
      bytes: GIF.length,
      note: "GIF stopped at 300 frames",
    });
    expect(readFileSync(path)).toEqual(GIF);
    expect(isGifSettled(settled.gif)).toBe(true);
  });

  it("reports the same path on later polls, once the bytes were handed over", () => {
    const dir = prepareGifRun(BridgeMethod.RUN_STEPS, { recordGif: true, gifDir: root }, root)[AGENT_GIF_DIR_PARAM] as string;
    settleGifReport(ready(dir));
    const later = settleGifReport(ready(dir, { base64: undefined })) as { gif: { status: string; path?: string } };
    expect(later.gif.status).toBe(AgentGifStatus.SAVED);
    expect(later.gif.path).toBe(join(dir, "proof-2026.gif"));
  });

  it("fails when a later poll names a file that is not on disk", () => {
    const dir = prepareGifRun(BridgeMethod.RUN_STEPS, { recordGif: true, gifDir: root }, root)[AGENT_GIF_DIR_PARAM] as string;
    const later = settleGifReport(ready(dir, { base64: undefined })) as { gif: { status: string; error?: string } };
    expect(later.gif.status).toBe(AgentGifStatus.FAILED);
    expect(later.gif.error).toMatch(/does not exist/);
  });

  it("never writes outside a folder this process prepared or outside the folder", () => {
    const foreign = settleGifReport(ready(join(root, "not-prepared"))) as { gif: { status: string } };
    expect(foreign.gif.status).toBe(AgentGifStatus.FAILED);

    const dir = prepareGifRun(BridgeMethod.RUN_STEPS, { recordGif: true, gifDir: join(root, "in") }, root)[AGENT_GIF_DIR_PARAM] as string;
    const escaped = settleGifReport(ready(dir, { file: "../escape.gif" })) as { gif: { path?: string } };
    expect(escaped.gif.path).toBe(join(dir, "escape.gif"));
    const notGif = settleGifReport(ready(dir, { file: "run.sh" })) as { gif: { status: string } };
    expect(notGif.gif.status).toBe(AgentGifStatus.FAILED);
  });

  it("passes other states through, without bytes", () => {
    const encoding = { executing: false, gif: { status: AgentGifStatus.ENCODING, dir: root } };
    expect(settleGifReport(encoding)).toEqual(encoding);
    expect(isGifSettled(encoding.gif)).toBe(false);
    expect(settleGifReport({ executing: false, gif: null })).toEqual({ executing: false, gif: null });
  });
});
