import { beforeEach, describe, expect, it, vi } from "vitest";

const { readHideGifLogo, loadWatermark } = vi.hoisted(() => ({ readHideGifLogo: vi.fn(), loadWatermark: vi.fn() }));
vi.mock("../../gifRecording/hideLogoPreference", () => ({ readHideGifLogo }));
vi.mock("../../gifRecording/composer", () => ({ loadWatermark, bytesToBase64: () => "stamped" }));
vi.mock("../../gifRecording/cueDrawing", () => ({ drawWatermark: vi.fn() }));

import { stampScreenshotLogo } from "../screenshotLogo";

const DATA_URL = "data:image/png;base64,iVBORw0KGgo=";

describe("stampScreenshotLogo", () => {
  beforeEach(() => {
    readHideGifLogo.mockReset();
    loadWatermark.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("leaves the screenshot as it is when the user hides the logo on GIFs", async () => {
    readHideGifLogo.mockResolvedValue(true);
    await expect(stampScreenshotLogo(DATA_URL, 1280)).resolves.toEqual({ data: "iVBORw0KGgo=", logo: false });
    expect(loadWatermark).not.toHaveBeenCalled();
  });

  it("leaves the screenshot as it is when the logo cannot be loaded", async () => {
    readHideGifLogo.mockResolvedValue(false);
    loadWatermark.mockResolvedValue(null);
    await expect(stampScreenshotLogo(DATA_URL, 1280)).resolves.toEqual({ data: "iVBORw0KGgo=", logo: false });
  });

  it("keeps the plain screenshot when drawing fails, and releases the logo", async () => {
    readHideGifLogo.mockResolvedValue(false);
    const close = vi.fn();
    loadWatermark.mockResolvedValue({ close });
    // jsdom has no createImageBitmap: drawing fails like a broken image would
    await expect(stampScreenshotLogo(DATA_URL, 1280)).resolves.toEqual({ data: "iVBORw0KGgo=", logo: false });
    expect(close).toHaveBeenCalled();
  });
});
