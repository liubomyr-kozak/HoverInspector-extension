import { GifCueStyle } from "@entrypoints/shared/gifRecording/types";

const STYLES = new Set<string>(Object.values(GifCueStyle));

/** `gifStyle` of an agent's call: a known style, undefined for the default, an error for anything else */
export function parseGifStyle(value: unknown): GifCueStyle | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" && STYLES.has(value)) return value as GifCueStyle;
  throw new Error(`gifStyle must be one of: ${[...STYLES].join(", ")}`);
}
