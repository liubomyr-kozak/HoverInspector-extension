/** Two animation frames paint the hidden state; the timeout covers pages where frames do not run (background tabs) */
const PAINT_FRAMES = 2;
const PAINT_TIMEOUT_MS = 250;

/** Resolves once a change to the page (UI hidden or shown) has been painted, so a screenshot sees it */
export function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    let frames = 0;
    const timer = setTimeout(resolve, PAINT_TIMEOUT_MS);
    const tick = () => {
      frames += 1;
      if (frames >= PAINT_FRAMES) {
        clearTimeout(timer);
        resolve();
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });
}
