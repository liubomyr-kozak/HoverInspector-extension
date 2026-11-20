/** Marks an extension node that lives in the page (outside the `<hover-inspector>` host); it is hidden while a GIF frame is captured */
export const EXTENSION_UI_ATTRIBUTE = "data-hi-extension-ui";

/** The extension's UI host element */
export const HOVER_INSPECTOR_HOST_TAG = "hover-inspector";

/** The stylesheet of "Show all borders" (see shared/utils/allBorders.ts), which outlines page elements */
const ALL_BORDERS_STYLE_ID = "hover-inspector-element-outline";

/** Same-origin frames only: a cross-origin frame throws on access and holds no extension UI (the frame agent draws nothing) */
function accessibleDocuments(): Document[] {
  const documents = [document];
  document.querySelectorAll("iframe").forEach((frame) => {
    try {
      if (frame.contentDocument) documents.push(frame.contentDocument);
    } catch {
      // cross-origin
    }
  });
  return documents;
}

/** The replay cue (pointer, click ring, "Clicked" label) in the shadow root; see replayCue.ts */
export const REPLAY_CUE_ATTRIBUTE = "data-hi-replay-cue";

/** The layer of an AI agent's annotations (boxes and labels drawn by the annotate MCP tool) in the shadow root */
export const AGENT_ANNOTATIONS_ATTRIBUTE = "data-hi-agent-annotations";

/**
 * Marks a stylesheet that hides the panel but keeps some layers; its value names the kept layers, so a nested
 * call with the same layers adds it only once
 */
const KEEP_STYLE_ATTRIBUTE = "data-hi-keep-style";

/** Everything in the shadow root except the kept layers: the direct children of <body> (panel, launcher, portals, toasts) */
const hideAllButCss = (kept: string[]) =>
  `body > ${kept.map((attribute) => `:not([${attribute}])`).join("")}, html > :not(head):not(body) { display: none !important; }`;

interface HideExtensionUiOptions {
  /** Leave the replay cue on screen: the user keeps seeing the pointer while the rest of the UI is out of the way */
  keepReplayCue?: boolean;
  /** Leave an AI agent's annotations on screen: they belong in screenshots and GIF frames */
  keepAnnotations?: boolean;
}

/**
 * Takes everything the extension shows out of the page for a moment: the UI host (panel, launcher, popovers,
 * toasts: all in its shadow root), nodes marked with EXTENSION_UI_ATTRIBUTE in the page, and the outlines of
 * "Show all borders". `visibility: hidden` is not enough for the host: the panel's own styles set
 * `visibility: visible` inside the shadow root. The host is a zero-size block, so hiding it moves nothing.
 * With `keepReplayCue` or `keepAnnotations` the host stays and only its content except those layers is hidden.
 * Returns the function that puts everything back exactly as it was.
 */
export function hideExtensionUi(options: HideExtensionUiOptions = {}): () => void {
  const restores: Array<() => void> = [];

  const hide = (element: HTMLElement) => {
    // Already hidden (by the recording's one-time hide): leave it to whoever hid it, so a nested call
    // never puts the element back out of turn
    if (element.style.getPropertyValue("display") === "none" && element.style.getPropertyPriority("display") === "important") return;
    const value = element.style.getPropertyValue("display");
    const priority = element.style.getPropertyPriority("display");
    element.style.setProperty("display", "none", "important");
    restores.push(() => element.style.setProperty("display", value, priority));
  };

  const kept = [
    options.keepReplayCue ? REPLAY_CUE_ATTRIBUTE : null,
    options.keepAnnotations ? AGENT_ANNOTATIONS_ATTRIBUTE : null,
  ].filter((attribute): attribute is string => attribute !== null);
  const host = document.querySelector<HTMLElement>(HOVER_INSPECTOR_HOST_TAG);
  if (host?.shadowRoot && kept.length > 0) {
    const root = host.shadowRoot;
    const key = kept.join(" ");
    // A stylesheet that keeps other layers (the recording keeps the cue, a screenshot does not) is added next to
    // it: both apply, so only what both keep stays on screen
    if (!Array.from(root.querySelectorAll(`style[${KEEP_STYLE_ATTRIBUTE}]`)).some((style) => style.getAttribute(KEEP_STYLE_ATTRIBUTE) === key)) {
      const style = document.createElement("style");
      style.setAttribute(KEEP_STYLE_ATTRIBUTE, key);
      style.textContent = hideAllButCss(kept);
      root.appendChild(style);
      restores.push(() => style.remove());
    }
  } else if (host) {
    hide(host);
  }
  document.querySelectorAll<HTMLElement>(`[${EXTENSION_UI_ATTRIBUTE}]`).forEach(hide);

  for (const doc of accessibleDocuments()) {
    const outlines = doc.getElementById(ALL_BORDERS_STYLE_ID);
    if (outlines instanceof HTMLStyleElement && !outlines.disabled) {
      outlines.disabled = true;
      restores.push(() => {
        outlines.disabled = false;
      });
    }
  }

  return () => restores.forEach((restore) => restore());
}
