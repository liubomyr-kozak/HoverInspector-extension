import { describe, expect, it } from "vitest";
import { AgentGifStatus } from "@entrypoints/core/mcp/types";
import { beginAgentGif, failAgentGif, markAgentGifEncoding, setAgentGifReady, takeAgentGifReport } from "../agentGif";

describe("agent GIF report", () => {
  it("goes from recording to ready and hands the bytes over only once", () => {
    beginAgentGif("/evidence");
    expect(takeAgentGifReport()).toEqual({ status: AgentGifStatus.RECORDING, dir: "/evidence" });
    markAgentGifEncoding("/evidence");
    expect(takeAgentGifReport()?.status).toBe(AgentGifStatus.ENCODING);
    setAgentGifReady("/evidence", "run.gif", "R0lG", "GIF stopped at 300 frames");
    expect(takeAgentGifReport()).toEqual({
      status: AgentGifStatus.READY,
      dir: "/evidence",
      file: "run.gif",
      base64: "R0lG",
      note: "GIF stopped at 300 frames",
    });
    expect(takeAgentGifReport()).toEqual({
      status: AgentGifStatus.READY,
      dir: "/evidence",
      file: "run.gif",
      note: "GIF stopped at 300 frames",
    });
  });

  it("reports a failure with its reason", () => {
    beginAgentGif("/evidence");
    failAgentGif("/evidence", "The tab was in the background");
    expect(takeAgentGifReport()).toEqual({ status: AgentGifStatus.FAILED, dir: "/evidence", error: "The tab was in the background" });
  });

  it("forgets the previous run's GIF when a run starts without one", () => {
    setAgentGifReady("/evidence", "old.gif", "R0lG", null);
    beginAgentGif(null);
    expect(takeAgentGifReport()).toBeNull();
  });
});
