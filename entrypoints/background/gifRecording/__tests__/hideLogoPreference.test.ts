import { beforeEach, describe, expect, it, vi } from "vitest";

import { HIDE_GIF_LOGO_KEY } from "@entrypoints/core/constants/gifRecording";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("wxt/browser", () => ({ browser: { storage: { local: { get } } } }));

import { readHideGifLogo } from "../hideLogoPreference";

describe("readHideGifLogo", () => {
  beforeEach(() => {
    get.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("is true when the setting is on", async () => {
    get.mockResolvedValue({ [HIDE_GIF_LOGO_KEY]: true });
    await expect(readHideGifLogo()).resolves.toBe(true);
    expect(get).toHaveBeenCalledWith(HIDE_GIF_LOGO_KEY);
  });

  it("is false when nothing is stored (the default)", async () => {
    get.mockResolvedValue({});
    await expect(readHideGifLogo()).resolves.toBe(false);
  });

  it("keeps the logo when the read fails", async () => {
    get.mockRejectedValue(new Error("storage unavailable"));
    await expect(readHideGifLogo()).resolves.toBe(false);
  });
});
