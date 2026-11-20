import { browser } from "wxt/browser";

import { HIDE_GIF_LOGO_KEY } from "@entrypoints/core/constants/gifRecording";
import { parseHideGifLogo } from "@entrypoints/core/gifRecording/hideLogo";

/** Whether the user turned on "Hide logo on GIFs and screenshots". A failed read keeps the logo, the default look. */
export async function readHideGifLogo(): Promise<boolean> {
  try {
    const stored = await browser.storage.local.get(HIDE_GIF_LOGO_KEY);
    return parseHideGifLogo(stored[HIDE_GIF_LOGO_KEY]);
  } catch (error) {
    console.warn("GIF recording: the logo setting could not be read, the logo stays", error);
    return false;
  }
}
