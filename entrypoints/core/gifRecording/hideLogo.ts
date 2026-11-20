/** Reads the stored "Hide logo on GIFs and screenshots" value; anything but `true` (missing, malformed) keeps the logo shown */
export function parseHideGifLogo(value: unknown): boolean {
  return value === true;
}
