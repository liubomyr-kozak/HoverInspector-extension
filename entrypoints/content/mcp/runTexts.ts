import { isSecretField } from "@entrypoints/core/pageCapture/bodies";

/** More keys than this are left out: a run that reads that much text is not a check any more */
export const MAX_RUN_TEXTS = 50;
/** Longer texts are cut; an agent checks a label or a row, not a whole page */
export const MAX_RUN_TEXT_CHARS = 2000;
export const REDACTED_TEXT = "[redacted]";
export const TRUNCATED_MARK = "…[truncated]";

/**
 * The texts getText steps stored on this page, as get_scenario_run shows them to an AI agent: values of password
 * fields and of keys named like a credential are masked, long values cut, and at most MAX_RUN_TEXTS keys kept.
 */
export function runTextsForAgent(storedValues: Record<string, string>, secretKeys: readonly string[]): Record<string, string> {
  const secret = new Set(secretKeys);
  const texts: Record<string, string> = {};
  for (const [key, value] of Object.entries(storedValues).slice(0, MAX_RUN_TEXTS)) {
    if (secret.has(key) || isSecretField(key)) texts[key] = REDACTED_TEXT;
    else texts[key] = value.length > MAX_RUN_TEXT_CHARS ? `${value.slice(0, MAX_RUN_TEXT_CHARS)}${TRUNCATED_MARK}` : value;
  }
  return texts;
}
