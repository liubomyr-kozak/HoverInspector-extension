/**
 * Pace of the recording's timer frames. Chrome allows about two screenshots a second, and the background spaces
 * its captures 550 ms apart, so a frame every 600 ms is as smooth as a recording can be.
 */
export const GIF_TICK_MS = 600;
/** A long recording halves its frame rate each time it reaches the frame limit, down to one frame per this long */
export const GIF_MAX_TICK_MS = 4800;
