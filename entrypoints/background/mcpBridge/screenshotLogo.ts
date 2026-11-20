import { getFrameScale, getOverlayScale } from "@entrypoints/shared/gifRecording/geometry";

import { drawWatermark } from "../gifRecording/cueDrawing";
import { bytesToBase64, loadWatermark } from "../gifRecording/composer";
import { readHideGifLogo } from "../gifRecording/hideLogoPreference";

const PNG_DATA_URL_PREFIX = /^data:image\/png;base64,/;

export interface StampedScreenshot {
  /** PNG as base64 */
  data: string;
  logo: boolean;
}

/**
 * An AI agent's screenshot gets the Hover Inspector logo in the corner at the same size as on a GIF frame,
 * unless the user turned on "Hide logo on GIFs and screenshots". A logo that cannot be drawn leaves the screenshot as it was.
 *
 * @param viewportWidth - CSS pixels of the captured viewport: the logo is sized in CSS pixels
 */
export async function stampScreenshotLogo(dataUrl: string, viewportWidth: number): Promise<StampedScreenshot> {
  const plain: StampedScreenshot = { data: dataUrl.replace(PNG_DATA_URL_PREFIX, ""), logo: false };
  if (await readHideGifLogo()) return plain;
  const logo = await loadWatermark();
  if (!logo) return plain;
  let image: ImageBitmap | null = null;
  try {
    image = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas in the service worker");
    ctx.drawImage(image, 0, 0);
    const unit = getOverlayScale(getFrameScale(image.width, viewportWidth));
    drawWatermark(ctx, logo, { width: image.width, height: image.height }, unit);
    const png = await canvas.convertToBlob({ type: "image/png" });
    return { data: bytesToBase64(new Uint8Array(await png.arrayBuffer())), logo: true };
  } catch (error) {
    console.warn("MCP bridge: the logo could not be drawn on the screenshot", error);
    return plain;
  } finally {
    image?.close();
    logo.close();
  }
}
