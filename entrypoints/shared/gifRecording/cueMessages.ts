/**
 * Messages the background sends to the tab around one screenshot: the live replay cue stays on screen during a
 * recording and is out of the way only while the screenshot is taken (the GIF draws its own pointer, so a live
 * one in the frame would be a second pointer).
 */
export enum GifCueMessage {
  HIDE = "gifRecordingCueHide",
  SHOW = "gifRecordingCueShow",
}

const CUE_MESSAGES: readonly string[] = Object.values(GifCueMessage);

/** The type of a cue message, or null for any other value (messages are validated, never trusted) */
export function parseGifCueMessage(value: unknown): GifCueMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const type = (value as { type?: unknown }).type;
  return typeof type === "string" && CUE_MESSAGES.includes(type) ? (type as GifCueMessage) : null;
}

