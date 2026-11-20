/**
 * Live watching: types shared by the capture script, the watch log, the pattern finder and the cards
 */

/** What the user did. Mirrors the scenario step types that a watched action turns into. */
export enum WatchEventKind {
  CLICK = "click",
  INPUT = "input",
  SELECT = "select",
  KEY_PRESS = "keyPress",
  /** A new page, a reload, back / forward, or a URL change inside a single-page app */
  NAVIGATE = "navigate",
}

/** How a page was reached */
export enum NavigationKind {
  LOAD = "load",
  RELOAD = "reload",
  BACK_FORWARD = "backForward",
  /** history.pushState / replaceState / hash change: same document */
  SAME_DOCUMENT = "sameDocument",
}

/**
 * One user action seen while live watching is on. The text typed in a field is not part of it: it is kept
 * in the browser's session storage (memory, cleared when the browser closes), see log/logStorage.ts.
 */
export interface WatchEvent {
  id: string;
  kind: WatchEventKind;
  /** Empty for navigations */
  xpath: string;
  alternativeXpaths?: string[];
  /** Select: the chosen value. Key press: the key combo. Checkbox click: "checked" / "unchecked". */
  value?: string;
  /** Short human name of the element ("Save", "Email"), or the page title for a navigation */
  label: string;
  /** Page origin: patterns are only looked for among the events of the current site */
  origin: string;
  time: number;
  /** The page the action happened on; for a navigation, the page it led to */
  url?: string;
  /** Navigation only */
  navigation?: NavigationKind;
  /**
   * Raw log only, dropped by the smart view: a click on something that is not a control (text, empty space),
   * a click that only focuses a field, a key that only moves the focus or the caret
   */
  minor?: boolean;
  /** Typing in a password or card field: the text is never read */
  sensitive?: boolean;
}

/** A sequence of actions the user repeated */
export interface DetectedPattern {
  /** Stable id from the action signatures, used to remember dismissed patterns */
  id: string;
  /** The actions of the last occurrence (labels and locators are the freshest there) */
  events: WatchEvent[];
  occurrences: number;
  /** Index in the event list right after the last occurrence */
  lastEnd: number;
}

/** Why the suggestion card is open */
export enum SuggestionKind {
  /** A repeated pattern was found */
  PATTERN = "pattern",
  /** The last actions start a saved scenario: offer the rest */
  CONTINUE_SCENARIO = "continueScenario",
  /** The clicked field is used by saved scenarios */
  FIELD = "field",
}

/** The last actions are the first steps of a saved scenario */
export interface ScenarioContinuation {
  scenarioId: string;
  title: string;
  /** Index in the scenario's steps where the playback continues */
  nextStepIndex: number;
  /** Actions (clicks, typing...) left to do */
  remaining: number;
}

/** A saved scenario that uses the clicked field */
export interface FieldScenarioMatch {
  scenarioId: string;
  title: string;
  stepIndex: number;
  stepCount: number;
}

export type Suggestion =
  | { kind: SuggestionKind.PATTERN; pattern: DetectedPattern }
  | ({ kind: SuggestionKind.CONTINUE_SCENARIO } & ScenarioContinuation)
  | { kind: SuggestionKind.FIELD; fieldXpath: string; fieldLabel: string; matches: FieldScenarioMatch[] };

/** How the watch log lists the actions */
export enum WatchLogMode {
  /** Merged and cleaned up: what a scenario would need */
  SMART = "smart",
  /** Everything that was seen, one row per event */
  RAW = "raw",
}

/** Where the user left the watch log panel */
export interface WatchPanelLayout {
  open: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Height of the groups under the log, set with the splitter; 0 fits them to their content */
  dockHeight: number;
  /** The groups take the whole panel and the log is out of sight (it keeps recording) */
  dockFull: boolean;
  /** The window is folded into the minimized pill; watching and replays go on */
  minimized: boolean;
}

/** Live watching preferences, kept in browser.storage.local */
export interface LiveWatchSettings {
  /** Off until the user turns it on */
  enabled: boolean;
  /** Patterns the user asked not to suggest again */
  dismissedPatterns: string[];
  /** Steps the user took out of a group, by group id: the indices in the group's full chain */
  removedSteps: Record<string, number[]>;
  /** Fields for which the user asked not to suggest scenarios again */
  mutedFields: string[];
  mode: WatchLogMode;
  /** How many events the log keeps (across all sites); the oldest are forgotten first */
  limit: number;
  /** The log lists every site, not only the one the tab is on */
  allSites: boolean;
  /** Numbered dots on the page mark the elements of the path the user walked before */
  showPathDots: boolean;
  panel: WatchPanelLayout;
}

/**
 * One row of the watch log. In the raw view, one event. In the smart view, one action that may stand for
 * several raw events (typing in a field, a click and the page it opened, the same click repeated).
 */
export interface WatchLogItem {
  /** Unique in the list: the id of the first event behind the row */
  id: string;
  /** The event whose locator, label and value the row shows and plays */
  event: WatchEvent;
  /** Ids of every raw event behind the row, oldest first */
  sourceIds: string[];
  /** The same action done this many times in a row (played as many times) */
  repeat: number;
  /** The click or key that opened this page (smart view: the navigation is part of the click) */
  opensUrl?: string;
}

/** A short journey the user walked and can run again; its marker on the page shows where it continues */
export interface ActionGroup {
  /** Stable for the same steps: a hash of their signatures */
  id: string;
  /** 1 for the group the user walked first among those shown, then 2, 3: the number shown in the marker and in the panel */
  number: number;
  /** "<start page> → <end page>" in words the user knows from the pages' titles */
  name: string;
  /** Replayable actions in order (no page changes) */
  events: WatchEvent[];
  /** How many times the user walked it (a repeated chain counts its repeats) */
  count: number;
  /** The page of each step, in the page's title without the site's name (the route when the page has no title) */
  pages: string[];
  /** Index of each step in the group's full chain, which a removed step is remembered by (the step's own index when none was removed) */
  sourceIndex?: number[];
}

/** How the last replay of a group ended, shown on its row until the user runs that group again (or half an hour passes) */
export enum GroupOutcomeKind {
  DONE = "done",
  STOPPED = "stopped",
}

export interface GroupOutcome {
  /** The group the replay played */
  id: string;
  kind: GroupOutcomeKind;
  /** Stopped: the index of the step that did not work */
  step?: number;
  /** Stopped: why it did not work */
  reason?: string;
  /** When the replay ended */
  finishedAt?: number;
}

/** What a generated field value looks like */
export enum RandomValueKind {
  EMAIL = "email",
  PHONE = "phone",
  URL = "url",
  NUMBER = "number",
  POSTAL_CODE = "postalCode",
  NAME = "name",
  TEXT = "text",
  LONG_TEXT = "longText",
}

/** What the page says about a field, which decides the kind and the length of a generated value */
export interface RandomValueField {
  /** The input type ("text" for a textarea) */
  type: string;
  /** Label, name, id, placeholder and autocomplete joined, to look for hints in */
  hint: string;
  isTextarea?: boolean;
  maxLength?: number;
  minLength?: number;
  min?: number;
  max?: number;
}

/** Values the user typed into fields, newest last, by field key (see rememberedValues.ts) */
export type RememberedValues = Record<string, string[]>;
