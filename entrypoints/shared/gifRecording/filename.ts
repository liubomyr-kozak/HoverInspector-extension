const MAX_SLUG_LENGTH = 40;
export const MANUAL_RECORDING_NAME = "clicks";

/** Lowercase ASCII words joined by dashes; empty when nothing usable is left */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * `<slug>-<yyyy-mm-dd-hhmm>.gif` in the local time of `date`; a name without usable letters falls back to "clicks".
 * With `withSeconds` the stamp ends in seconds (`hhmmss`): an agent can record several GIFs a minute into one folder.
 */
export function getGifFilename(name: string, date: Date, withSeconds = false): string {
  const slug = slugify(name) || MANUAL_RECORDING_NAME;
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `${slug}-${stamp}${withSeconds ? pad(date.getSeconds()) : ""}.gif`;
}
