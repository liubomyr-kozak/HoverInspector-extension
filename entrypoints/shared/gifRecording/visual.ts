import { tokens } from "@entrypoints/shared/styles/tokens";

/**
 * Look of the replay cue, shared by the live cue (content script, DOM) and the GIF composer (background,
 * canvas), so a recording looks like what the user saw while the scenario ran.
 */

/**
 * A compact pointer like the live cursors of multiplayer tools: a short arrowhead symmetric about the diagonal,
 * about 19 px tall. The tip is at (0, 0), so the pointer's hot spot is the translated point itself. One colour
 * only: filled and stroked in the primary colour (the stroke rounds the corners), with a soft shadow.
 */
export const CURSOR_ARROW_PATH = "M0 0 L6 19 L9.2 10.6 L17.5 7.2 Z";
export const CURSOR_SIZE = { width: 18, height: 20 } as const;
export const CURSOR_BODY_STROKE_WIDTH = 1.6;
export const CURSOR_SHADOW = "rgba(15, 23, 42, 0.35)";

export const CLICK_RING_SIZE = 36;
export const CLICK_RING_MS = 400;
export const CLICK_RING_BORDER = 2;

export const CLICK_LABEL_TEXT = "Clicked";
/** How long the live label stays; the GIF holds it for a comparable time */
export const CLICK_LABEL_MS = 900;
/** The pill's top-left corner relative to the cursor tip: below and right of the pointer's tail, as one unit with it */
export const CLICK_LABEL_OFFSET = { x: 14, y: 16 } as const;
export const CLICK_LABEL_FONT_SIZE = tokens.font.size.xs;
export const CLICK_LABEL_FONT_WEIGHT = 600;
export const CLICK_LABEL_PADDING = { x: 8, y: 3 } as const;
/** White on the primary blue is 5.2:1, above the 4.5:1 AA limit for text this size */
export const CLICK_LABEL_BACKGROUND = tokens.color.primary;
export const CLICK_LABEL_COLOR = tokens.color.surface;

export const CUE_COLOR = tokens.color.primary;
export const CUE_RING_FILL = tokens.color.primaryBg;

/** The Hover Inspector logo in the bottom-right corner of every GIF frame, at the GIF's maximum width */
export const WATERMARK_SIZE = 16;
export const WATERMARK_MARGIN = 9;
export const WATERMARK_OPACITY = 0.85;
