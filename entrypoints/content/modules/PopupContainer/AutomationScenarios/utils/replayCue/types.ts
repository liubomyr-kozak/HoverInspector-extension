/** What the replay cue shows at the point of a step */
export enum ReplayCueKind {
  /** Pointer travels to the point, then a pulse marks the click */
  CLICK = "click",
  /** Pointer at the element, no pulse (hover, typing, select, key press) */
  POINT = "point",
}
