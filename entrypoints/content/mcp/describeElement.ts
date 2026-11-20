import { getPageClasses } from "@entrypoints/content/modules/PopupContainer/CSSSnapshotInspector/utils/snapshotBuilder";

/** A short name of an element for an AI agent, such as `button#buy.btn.primary` */
export function describeElement(element: Element): string {
  const classes = getPageClasses(element).slice(0, 3);
  return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${classes.length ? `.${classes.join(".")}` : ""}`;
}
