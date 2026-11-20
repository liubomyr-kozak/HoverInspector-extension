import { ActionGroup, DetectedPattern, GroupOutcome, GroupOutcomeKind, WatchEvent, WatchEventKind } from "../types";
import { describeEventParts, hashSignatures, patternSignature, SESSION_GAP_MS } from "./patterns";
import { isAncestorRoute, isParentRoute, routeLabel, routeOf } from "./routes";

/** A group is cut at this many steps: a longer walk is not one journey a person can follow */
export const GROUP_STEP_LIMIT = 12;
/** Groups listed in the panel and marked on the page; they are numbered 1..N with no gaps */
export const GROUP_POOL = 8;
/** A walk shorter than this is a single action, not a journey */
export const MIN_GROUP_STEPS = 2;
/** The session before the latest one still counts when it ended this recently */
const PREVIOUS_SESSION_MS = 24 * 60 * 60 * 1000;

/** Whether an action can be replayed as a step and marked on the page (the smart view already drops the rest) */
const isPathStep = (event: WatchEvent) => !event.minor && event.kind !== WatchEventKind.NAVIGATE;

/** Actions split into walks: a pause longer than SESSION_GAP_MS starts a new one */
export function splitSessions(actions: WatchEvent[]): WatchEvent[][] {
  const sessions: WatchEvent[][] = [];
  actions.forEach((event, index) => {
    if (index === 0 || event.time - actions[index - 1].time > SESSION_GAP_MS) sessions.push([]);
    sessions[sessions.length - 1].push(event);
  });
  return sessions;
}

/** How many of the group's first steps the actions from `from` on repeat, in order (stops at the first difference) */
function matchedPrefix(group: string[], actions: string[], from: number): number {
  let count = 0;
  while (count < group.length && from + count < actions.length && actions[from + count] === group[count]) count++;
  return count;
}

/** A finished round is not progress: the user is back at the start and the next step is the first one again */
const progressOf = (matched: number, groupLength: number) => (matched >= groupLength ? 0 : matched);

/** Where the user is on a group: the index of its next step and the time of the last step they did */
export interface PathProgress {
  index: number;
  lastTime: number;
}

/**
 * How many of a group's first steps the user did since the last time they started it. Actions older than a session
 * gap (before `now`) are another walk and are ignored. Index 0 when the group was not started again or its last
 * round is complete (the next step is the first one).
 */
export function pathProgress(group: WatchEvent[], recent: WatchEvent[], now: number): PathProgress {
  const steps = recent.filter(isPathStep);
  const last = steps[steps.length - 1];
  if (!last || !group.length || now - last.time > SESSION_GAP_MS) return { index: 0, lastTime: 0 };
  const walk = splitSessions(steps).pop() ?? [];
  const tail = walk.map(patternSignature);
  const wanted = group.map(patternSignature);
  const start = tail.lastIndexOf(wanted[0]);
  if (start < 0) return { index: 0, lastTime: 0 };
  const matched = matchedPrefix(wanted, tail, start);
  return { index: progressOf(matched, wanted.length), lastTime: walk[start + matched - 1].time };
}

/** The index of the next step of a group (see pathProgress) */
export const currentStepIndex = (group: WatchEvent[], recent: WatchEvent[], now: number): number =>
  pathProgress(group, recent, now).index;


/** One walk of a page: from the first action done right after arriving on it to the next such start */
interface Round {
  steps: WatchEvent[];
  signatures: string[];
  /** The page reached after the last step, when the journey records it (a page change right after it) */
  endRoute?: string;
  time: number;
  /** When the user did the first step of the round */
  startTime: number;
}

const startsWith = (list: string[], prefix: string[]) => prefix.every((signature, i) => list[i] === signature);

/**
 * The rounds of one walk. For each page, a round starts at the first action done on it right after arriving
 * (a page change to it, or the start of the walk) and runs until the next such start on the same page, at most
 * GROUP_STEP_LIMIT steps. The last round of a page that is only the beginning of an earlier one is the user
 * being in the middle of it: it is progress, not another walk.
 */
function sessionRounds(session: WatchEvent[]): Round[] {
  const starts = new Map<string, number[]>();
  let arrivedOn: string | null = null;
  let first = true;
  session.forEach((event, at) => {
    if (event.kind === WatchEventKind.NAVIGATE) {
      arrivedOn = routeOf(event.url);
      return;
    }
    if (!isPathStep(event)) return;
    const route = routeOf(event.url);
    if (first || arrivedOn === route) starts.set(route, [...(starts.get(route) ?? []), at]);
    first = false;
    arrivedOn = null;
  });

  const rounds: Round[] = [];
  starts.forEach((places) => {
    const found: Round[] = [];
    places.forEach((at, i) => {
      const slice = session.slice(at, places[i + 1] ?? session.length);
      const steps = slice.filter(isPathStep).slice(0, GROUP_STEP_LIMIT);
      if (!steps.length) return;
      const next = slice[slice.lastIndexOf(steps[steps.length - 1]) + 1];
      const endRoute = next?.kind === WatchEventKind.NAVIGATE ? routeOf(next.url) : undefined;
      found.push({ steps, signatures: steps.map(patternSignature), endRoute, time: steps[steps.length - 1].time, startTime: steps[0].time });
    });
    const last = found[found.length - 1];
    const unfinished = found.length > 1 && found.slice(0, -1).some((round) => round.signatures.length > last.signatures.length && startsWith(round.signatures, last.signatures));
    rounds.push(...(unfinished ? found.slice(0, -1) : found).filter((round) => round.steps.length >= MIN_GROUP_STEPS));
  });
  return rounds;
}

/** The first index where `sequence` appears contiguously in `list`, or Infinity */
function firstOccurrence(list: string[], sequence: string[]): number {
  for (let i = 0; i + sequence.length <= list.length; i++) {
    if (startsWith(list.slice(i), sequence)) return i;
  }
  return Infinity;
}

/** Rotations of one loop are the same journey entered from another page */
function isRotation(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.some((_, shift) => a.every((signature, i) => signature === b[(i + shift) % b.length]));
}

/** Whether `sequence` appears contiguously inside `list` */
const containsSequence = (list: string[], sequence: string[]): boolean => firstOccurrence(list, sequence) !== Infinity;

/** Whether the chain is a piece of a loop: inside its steps, or across the seam where the loop starts again */
const isPieceOfLoop = (chain: string[], loop: string[]): boolean =>
  chain.length <= loop.length && containsSequence([...loop, ...loop], chain);

interface RoundGroup {
  steps: WatchEvent[];
  signatures: string[];
  count: number;
  time: number;
  /** Where this exact sequence first appears in the session's steps: the rotation entered earliest is the one to show */
  entered: number;
  endRoute?: string;
  /** When the user first did the first step of any round of this group */
  startTime: number;
}

/** What the walks are merged with */
export interface GroupSources {
  /** Chains the user repeats (see findPatterns), already without the ones saved as scenarios */
  patterns?: DetectedPattern[];
  /** Ids the user chose to hide (the ids of dismissed patterns); a group hides with any rotation of its steps */
  hidden?: string[];
  /** Steps the user took out of a group, by group id: indices in the group's full chain (a removal that would leave fewer than MIN_GROUP_STEPS steps is ignored) */
  removed?: Record<string, number[]>;
}

/** The id the settings remember a hidden group by: the same id a repeated chain of these steps has */
export const groupHiddenId = (groupId: string): string => groupId.replace(/^group:/, "");

/** Whether the user hid this chain of steps, or another rotation of it */
export function isHiddenChain(signatures: string[], hidden: readonly string[]): boolean {
  if (!hidden.length) return false;
  return signatures.some((_, shift) => hidden.includes(hashSignatures([...signatures.slice(shift), ...signatures.slice(0, shift)])));
}

/**
 * The groups of the latest session of this site (and the one before when it ended less than a day ago): what
 * the user walked as short journeys, most walked first, then the most recent (the list order; numbers go by first walk). `actions` is the journey of the
 * site (see journeyActions): the smart view with page changes. The chains the user repeats (`extra.patterns`) are the
 * same thing seen another way: a chain equal to a walk (or a rotation of it) is that group, with the larger count;
 * one that was never walked as a round is a group of its own. At most GROUP_POOL groups.
 */
export function buildGroups(actions: WatchEvent[], now: number = Date.now(), extra: GroupSources = {}): ActionGroup[] {
  const { patterns = [], hidden = [], removed = {} } = extra;
  const sessions = splitSessions(actions.filter((event) => !event.minor));
  const latest = sessions.pop();
  if (!latest) return [];
  const previous = sessions.pop();
  const considered = previous && now - previous[previous.length - 1].time < PREVIOUS_SESSION_MS ? [previous, latest] : [latest];
  const stepEvents = considered.flat().filter(isPathStep);
  const allSteps = stepEvents.map(patternSignature);

  const known = new Map<string, RoundGroup>();
  considered.flatMap(sessionRounds).forEach((round) => {
    const key = round.signatures.join("\n");
    const group = known.get(key);
    if (!group) known.set(key, { ...round, count: 1, entered: 0 });
    else {
      group.count++;
      group.startTime = Math.min(group.startTime, round.startTime);
      if (round.time >= group.time) Object.assign(group, { steps: round.steps, time: round.time, endRoute: round.endRoute });
    }
  });

  const chains = patterns
    .map((pattern) => ({ pattern, steps: pattern.events.filter(isPathStep) }))
    .filter(({ steps }) => steps.length >= MIN_GROUP_STEPS)
    .map((chain) => ({ ...chain, signatures: chain.steps.map(patternSignature) }));

  // The same loop is seen from each of its pages as another rotation: the rotations are one cycle
  const cycles: RoundGroup[][] = [];
  known.forEach((group) => {
    const same = cycles.find((members) => isRotation(members[0].signatures, group.signatures));
    if (same) same.push(group);
    else cycles.push([group]);
  });
  const cycleCounts = cycles.map((members) =>
    Math.max(...members.map((member) => member.count), ...chains.filter((chain) => isRotation(chain.signatures, members[0].signatures)).map((chain) => chain.pattern.occurrences)),
  );
  const cycleSteps = cycles.map((members) => new Set(members.flatMap((member) => member.signatures)));

  // Which rotation of a cycle is shown depends only on the repeated cycles, never on later activity or noise: a start
  // no other repeated cycle has, then the page nearest the root, then the most rounds that began there, then the earliest
  const merged: RoundGroup[] = cycles.map((members, i) => {
    const foreign = new Set<string>();
    cycles.forEach((_, j) => {
      if (j !== i && cycleCounts[j] >= 2) cycleSteps[j].forEach((signature) => foreign.add(signature));
    });
    const distinctive = (group: RoundGroup) => Number(!foreign.has(group.signatures[0]));
    const depth = (group: RoundGroup) => routeOf(group.steps[0].url).split("/").filter(Boolean).length;
    const [best] = [...members].sort((a, b) => distinctive(b) - distinctive(a) || depth(a) - depth(b) || b.count - a.count || a.startTime - b.startTime);
    return {
      ...best,
      count: cycleCounts[i],
      time: Math.max(...members.map((member) => member.time)),
      startTime: Math.min(...members.map((member) => member.startTime)),
      entered: firstOccurrence(allSteps, best.signatures),
    };
  });

  // A walk done once is noise next to the repeated ones: at most one is shown, the latest, and none that shares two
  // steps in a row with a repeated loop (it is that loop interrupted, or its seam)
  const pairsOf = (signatures: string[], cyclic: boolean) =>
    signatures.flatMap((signature, i) => (cyclic || i + 1 < signatures.length ? [JSON.stringify([signature, signatures[(i + 1) % signatures.length]])] : []));
  const repeatedPairs = new Set(merged.filter((group) => group.count >= 2).flatMap((group) => pairsOf(group.signatures, true)));
  const once = merged
    .filter((group) => group.count < 2 && !pairsOf(group.signatures, false).some((pair) => repeatedPairs.has(pair)))
    .sort((a, b) => b.time - a.time)[0];

  // A repeated chain that is only a piece of a walked loop (or of a longer chain) is noise, not a journey
  const walked = [...merged];
  const shown = merged.filter((group) => group.count >= 2 || group === once);
  const kept: typeof chains = [];
  [...chains]
    .sort((a, b) => b.signatures.length - a.signatures.length)
    .forEach((chain) => {
      if (walked.some((other) => isRotation(other.signatures, chain.signatures))) return;
      const piece =
        walked.some((group) => isPieceOfLoop(chain.signatures, group.signatures)) ||
        kept.some((other) => other.signatures.length > chain.signatures.length && containsSequence(other.signatures, chain.signatures));
      if (!piece) kept.push(chain);
    });
  kept.forEach(({ pattern, steps, signatures }) => {
    const entered = firstOccurrence(allSteps, signatures);
    const startTime = entered === Infinity ? steps[0].time : stepEvents[entered].time;
    const last = steps[steps.length - 1];
    shown.push({ steps, signatures, count: pattern.occurrences, time: last.time, entered: entered === Infinity ? allSteps.length : entered, startTime });
  });

  const ranked = shown
    .filter((group) => !isHiddenChain(group.signatures, hidden))
    .sort((a, b) => Number(b.count > 1) - Number(a.count > 1) || (a.count > 1 ? b.count - a.count : 0) || b.time - a.time)
    .slice(0, GROUP_POOL);

  const titleByRoute = new Map<string, string>();
  actions.forEach((event) => {
    if (event.kind === WatchEventKind.NAVIGATE && event.label) titleByRoute.set(routeOf(event.url), event.label);
  });
  const clean = titleCleaner([...titleByRoute.values()]);
  // Number and colour follow when the user first walked each group, never the rank: they stay put as the
  // user progresses or changes page, and they are dense (1..N) over the groups that are known now.
  const numberOf = new Map([...ranked].sort((a, b) => a.startTime - b.startTime || a.entered - b.entered).map((group, i) => [group, i + 1]));
  const named = ranked.map((group) => {
    const startPage = clean(titleByRoute.get(routeOf(group.steps[0].url)));
    const last = group.steps[group.steps.length - 1];
    const endPage = clean(titleByRoute.get(group.endRoute ?? routeOf(last.url)));
    // For a loop: the last other page visited before returning to the start
    const via = [...group.steps.map((step) => clean(titleByRoute.get(routeOf(step.url))))].reverse().find((page) => page && page !== startPage) ?? "";
    // The id comes from the full chain, so a removal stays with the group however often it is detected again
    const id = `group:${hashSignatures(group.signatures)}`;
    const pages = group.steps.map((step) => clean(titleByRoute.get(routeOf(step.url))) || routeLabel(routeOf(step.url)));
    const gone = new Set(removed[id] ?? []);
    const remaining = group.steps.map((_, index) => index).filter((index) => !gone.has(index));
    const trimmed = gone.size > 0 && remaining.length >= MIN_GROUP_STEPS;
    return {
      id,
      number: numberOf.get(group) ?? 1,
      name: groupName(group.steps, startPage, endPage, via),
      events: trimmed ? remaining.map((index) => group.steps[index]) : group.steps,
      count: group.count,
      pages: trimmed ? remaining.map((index) => pages[index]) : pages,
      sourceIndex: trimmed ? remaining : undefined,
    };
  });
  return disambiguateNames(named);
}

/** Groups with the same name are told apart by the label of their first step and, if still equal, by their step count */
export function disambiguateNames(groups: ActionGroup[]): ActionGroup[] {
  const byStep = disambiguate(groups, (group) => stepLabel(group.events[0], group.pages[0]), (name, label) => `${name} (${label})`);
  return disambiguate(byStep, (group) => plural(group.events.length, "step"), (name, label) => `${name} · ${label}`);
}

/** Groups with the same name get what tells them apart added to it: first the label of their first step, then (if still equal) their step count */
function disambiguate(groups: ActionGroup[], detail: (group: ActionGroup) => string, join: (name: string, detail: string) => string): ActionGroup[] {
  return groups.map((group) => {
    const text = detail(group);
    return text && groups.filter((other) => other.name === group.name).length > 1 ? { ...group, name: join(group.name, text) } : group;
  });
}

/** Whether the user is in the middle of the group: past its first step and not at the end */
export const isInProgress = (groupLength: number, progress: number): boolean => progress > 0 && progress < groupLength;

/** The index of the step to do next: a group with no progress, or a finished one, starts again at its first step */
export const nextStepIndex = (groupLength: number, progress: number): number =>
  isInProgress(groupLength, progress) ? progress : 0;

/** Page titles split like "Site - Page", "Page | Site" or "Site – Page" */
const TITLE_SEPARATOR = /\s[-|–]\s/;

/**
 * Removes the site's name from page titles. It is the first (or last) part that every title with several parts
 * shares, when at least two titles show it or one of the titles is just that name. A title that is only the
 * site's name becomes empty: it says nothing about the page.
 */
export function titleCleaner(titles: string[]): (title: string | undefined) => string {
  const distinct = [...new Set(titles.map((title) => title.trim()).filter(Boolean))];
  const multi = distinct.map((title) => title.split(TITLE_SEPARATOR)).filter((parts) => parts.length > 1);
  const shared = (pick: (parts: string[]) => string): string => {
    if (!multi.length) return "";
    const candidate = pick(multi[0]);
    const everywhere = multi.every((parts) => pick(parts) === candidate);
    return everywhere && (multi.length > 1 || distinct.includes(candidate)) ? candidate : "";
  };
  const head = shared((parts) => parts[0]);
  const tail = head ? "" : shared((parts) => parts[parts.length - 1]);
  return (title) => {
    let parts = (title ?? "").trim().split(TITLE_SEPARATOR);
    if (parts.length > 1 && head && parts[0] === head) parts = parts.slice(1);
    else if (parts.length > 1 && tail && parts[parts.length - 1] === tail) parts = parts.slice(0, -1);
    const text = parts.join(" - ");
    return text === head || text === tail ? "" : text;
  };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const ELEMENT_KINDS: Record<string, string> = {
  a: "link",
  button: "button",
  input: "field",
  textarea: "field",
  select: "dropdown",
  li: "list item",
  img: "image",
  svg: "icon",
  label: "label",
  td: "table cell",
  th: "table header",
  tr: "table row",
};

/** What kind of element a locator points at, in words ("button", "link"); "element" when its tag says nothing */
export function elementKind(xpath: string): string {
  const last = xpath.replace(/\[[^\]]*\]/g, "").split("/").pop() ?? "";
  const tag = /^[a-z][a-z0-9-]*/i.exec(last)?.[0].toLowerCase();
  return (tag && ELEMENT_KINDS[tag]) || "element";
}

/** A label that tells nothing about the element: empty, a number or a character or two ("2") */
export const isBareLabel = (label: string): boolean => label.trim().length <= 2;

/** Tag names a label falls back to when an element has no text, besides the kinds in ELEMENT_KINDS */
const PLAIN_TAGS = new Set(["div", "span", "p", "section", "ul", "ol", "nav", "tbody", "thead", "form"]);

/** Whether the text only names a kind of element ("table cell", "td", "button"): it tells nothing about which one */
const isKindWord = (text: string): boolean => {
  const word = text.trim().toLowerCase();
  return word === "element" || word in ELEMENT_KINDS || Object.values(ELEMENT_KINDS).includes(word) || PLAIN_TAGS.has(word);
};

/** A label that does not tell which element it is: empty, a number or a character or two, or only a kind of element */
export function isGenericLabel(label: string): boolean {
  return isBareLabel(label) || /^[\d\s.,:/-]+$/.test(label.trim()) || isKindWord(label);
}

const ORDINAL_INDEX = /\[(\d+)\]$/;

/** Where an element sits among its siblings, from its locator ("3 in row 2"), or "" when the locator has no position */
export function positionCue(xpath: string): string {
  const parts = xpath.split("/").filter(Boolean);
  const own = ORDINAL_INDEX.exec(parts[parts.length - 1] ?? "")?.[1];
  if (!own) return "";
  const row = ORDINAL_INDEX.exec(parts.slice(0, -1).reverse().find((part) => /^tr\[/i.test(part)) ?? "")?.[1];
  return row ? `${own} in row ${row}` : own;
}

/**
 * What a step acts on. Its label, unless that is generic: then the kind of element with its visible text when it has
 * some ("button "2""), else its position ("table cell 3 in row 2"), then the page's title ("on Organizations").
 * `page` is the page's cleaned title; without one nothing is said about the page.
 */
export function stepTarget(event: WatchEvent, page = ""): string {
  const { target } = describeEventParts(event);
  if (event.kind === WatchEventKind.KEY_PRESS || event.kind === WatchEventKind.NAVIGATE || !isGenericLabel(event.label)) return target;
  const kind = elementKind(event.xpath);
  const text = event.label.trim();
  const named = /\p{L}|\d/u.test(text) && !isKindWord(text);
  const cue = named ? `"${text}"` : positionCue(event.xpath);
  const what = [kind, cue].filter(Boolean).join(" ");
  return page ? `${what} on ${page}` : what;
}

/** A step in a list: what the user did to which element ("Click Save") */
export function stepText(event: WatchEvent, page = ""): string {
  const { verb } = describeEventParts(event);
  return `${verb} ${stepTarget(event, page)}`.trim();
}

/** Which icon stands for a step's action; the components map each to a drawn icon */
export enum StepIcon {
  POINTER = "pointer",
  FIELD = "field",
  CHOICE = "choice",
  KEY = "key",
  PAGE = "page",
  CHECKBOX = "checkbox",
}

export interface StepParts {
  kind: WatchEventKind;
  icon: StepIcon;
  /** What the step acts on, without the verb: the icon says the action ("Product 1", "Enter", "Tick “Agree”") */
  target: string;
  /** The full sentence ("Click Product 1"): the accessible name and the tooltip */
  sentence: string;
}

/** A step as an action-type icon and its target, so lists need no verb word */
export function stepParts(event: WatchEvent, page = ""): StepParts {
  const base = stepTarget(event, page);
  const sentence = stepText(event, page);
  switch (event.kind) {
    case WatchEventKind.INPUT:
      return { kind: event.kind, icon: StepIcon.FIELD, target: base, sentence };
    case WatchEventKind.SELECT:
      return { kind: event.kind, icon: StepIcon.CHOICE, target: base, sentence };
    case WatchEventKind.KEY_PRESS:
      return { kind: event.kind, icon: StepIcon.KEY, target: base, sentence };
    case WatchEventKind.NAVIGATE:
      return { kind: event.kind, icon: StepIcon.PAGE, target: base, sentence };
    default: {
      if (event.value === "checked" || event.value === "unchecked") {
        const { verb } = describeEventParts(event);
        return { kind: event.kind, icon: StepIcon.CHECKBOX, target: isGenericLabel(event.label) ? `${verb} ${base}` : `${verb} “${base}”`, sentence };
      }
      return { kind: event.kind, icon: StepIcon.POINTER, target: base, sentence };
    }
  }
}

export enum TimelineItemKind {
  CAPTION = "caption",
  STEP = "step",
}

/** A row of the step timeline: the page the following steps happen on, or one step */
export type TimelineItem = { kind: TimelineItemKind.CAPTION; page: string } | { kind: TimelineItemKind.STEP; index: number };

/** The steps in order with a page caption wherever the page changes after the first step (no caption for an unnamed page) */
export function groupTimeline(group: Pick<ActionGroup, "events" | "pages">): TimelineItem[] {
  return group.events.flatMap((_, index): TimelineItem[] => {
    const page = group.pages[index];
    // No caption for the first step: the row already says where the group starts
    const caption: TimelineItem[] = index > 0 && page && page !== group.pages[index - 1] ? [{ kind: TimelineItemKind.CAPTION, page }] : [];
    return [...caption, { kind: TimelineItemKind.STEP, index }];
  });
}

/** Short label of a step: its element (or key), not the sentence */
export const stepLabel = (event: WatchEvent, page = ""): string => stepTarget(event, page);

/**
 * What a group is called: where it starts and where it ends, in the titles of those pages. A loop (both are the
 * same page) is named after the last other page visited before returning (`via`); a loop that never leaves the
 * page is told apart by its first and last step; without titles the steps alone name it.
 */
export function groupName(steps: WatchEvent[], startPage: string, endPage: string, via = ""): string {
  const first = stepLabel(steps[0]);
  const last = stepLabel(steps[steps.length - 1]);
  let name: string;
  if (startPage && endPage && startPage !== endPage) name = `${startPage} → ${endPage}`;
  else if (startPage && endPage && via) name = `${startPage} → ${via}`;
  else if (startPage && endPage) name = `${startPage}: ${first} → ${last}`;
  else name = `${startPage || first} → ${endPage || last}`;
  // A name made of digits only ("2") would mean nothing
  return /\p{L}/u.test(name) ? name : `${steps.length} steps from the same page`;
}

/** The line under a group's name on the page marker: where the user is and what comes next, or that it starts here */
export function markerStatus(group: ActionGroup, progress: number): string {
  const total = group.events.length;
  if (!isInProgress(total, progress)) return `Start here · ${plural(total, "step")}`;
  return `Step ${progress + 1} of ${total} · next “${stepLabel(group.events[progress], group.pages[progress])}”`;
}

export enum GroupChipKind {
  STEPS = "steps",
  WALKED = "walked",
}

export interface GroupChip {
  kind: GroupChipKind;
  /** The short text beside the icon */
  text: string;
  /** The full sentence for the tooltip and the accessible name */
  full: string;
}

/** The facts of a group that never change as short chips: how many steps it has and how often it was walked */
export function groupChips(group: ActionGroup): GroupChip[] {
  const total = group.events.length;
  return [
    { kind: GroupChipKind.STEPS, text: String(total), full: plural(total, "step") },
    { kind: GroupChipKind.WALKED, text: `×${group.count}`, full: group.count === 1 ? "Walked once" : `Walked ${group.count} times` },
  ];
}

/** Whether the user can do the group on this page: its first step or the one it continues with is here */
export function isGroupHere(group: ActionGroup, progress: number, route: string): boolean {
  const next = group.events[nextStepIndex(group.events.length, progress)];
  return routeOf(group.events[0]?.url) === route || (!!next && routeOf(next.url) === route);
}

/** How much a group matters where the user is now; "relevant" is MEDIUM and above */
export enum Relevance {
  LOW = 0,
  MEDIUM = 1,
  HIGH = 2,
  HIGHEST = 3,
}

/**
 * How relevant a group is to the page the user is on: the highest when they are in the middle of it and its next
 * step is on this page; high when they are in the middle of it elsewhere, or it starts here; medium when its
 * start page is above this page in the path (or this page is the one right above its start page); low otherwise.
 */
export function groupRelevance(group: ActionGroup, context: { route: string; progress: number }): Relevance {
  const { route, progress } = context;
  const total = group.events.length;
  const startRoute = routeOf(group.events[0]?.url);
  if (isInProgress(total, progress)) return routeOf(group.events[progress]?.url) === route ? Relevance.HIGHEST : Relevance.HIGH;
  if (startRoute === route) return Relevance.HIGH;
  return isAncestorRoute(startRoute, route) || isParentRoute(route, startRoute) ? Relevance.MEDIUM : Relevance.LOW;
}

/**
 * Fit order of the flat list: running, then in progress with the next step here, then starts here (what the user can
 * do on this page comes before a journey they left elsewhere), then in progress elsewhere, then starts above, then the rest
 */
const fitOf = (group: ActionGroup, progress: number, route: string, runningId: string | null): number => {
  if (group.id === runningId) return 5;
  const relevance = groupRelevance(group, { route, progress });
  if (isInProgress(group.events.length, progress)) return relevance === Relevance.HIGHEST ? 4 : 2;
  return relevance === Relevance.HIGH ? 3 : relevance === Relevance.MEDIUM ? 1 : 0;
};

/**
 * The groups in the order the panel lists them, by how well they fit the user right now. Groups that fit equally keep
 * the order given (most walked, then most recent). Numbers stay as they are.
 */
export function rankGroups(groups: ActionGroup[], progress: ReadonlyMap<string, number>, route: string, runningId: string | null = null): ActionGroup[] {
  return groups
    .map((group) => ({ group, fit: fitOf(group, progress.get(group.id) ?? 0, route, runningId) }))
    .sort((a, b) => b.fit - a.fit)
    .map((entry) => entry.group);
}

/** Which state a group row is in; `blocked` covers the others while another group runs */
export enum GroupStateKind {
  IDLE = "idle",
  PROGRESS = "progress",
  RUNNING = "running",
  DONE = "done",
  STOPPED = "stopped",
  BLOCKED = "blocked",
}

export interface GroupContext {
  /** The page the user is on */
  route: string;
  /** Index of the next step the user has to do (0: not started) */
  progress: number;
  /** Index of the step that plays now, when this group is being replayed */
  playing: number | null;
  /** How the last replay of this group ended */
  outcome: GroupOutcome | null;
  /** Another group is being replayed */
  blocked: boolean;
}

export type GroupTone = "muted" | "success" | "danger";

export interface GroupStatus {
  kind: GroupStateKind;
  /** The sentence of the status line; empty for a group that is idle on this page (the "Here" tag says it) */
  text: string;
  tone: GroupTone;
  /** The part of the text before the step ("Step 2 of 5 ·"), shown ahead of the step's icon and target */
  lead?: string;
  /** The step the line is about, shown as icon and target */
  step?: StepParts;
}

/** The state a group is in, ignoring whether another group blocks it (its progress bar still shows this one) */
export function groupPhase(group: ActionGroup, context: Pick<GroupContext, "progress" | "playing" | "outcome">): Exclude<GroupStateKind, GroupStateKind.BLOCKED> {
  const { progress, playing, outcome } = context;
  if (playing !== null) return GroupStateKind.RUNNING;
  if (outcome?.kind === GroupOutcomeKind.STOPPED) return GroupStateKind.STOPPED;
  if (outcome?.kind === GroupOutcomeKind.DONE) return GroupStateKind.DONE;
  return isInProgress(group.events.length, progress) ? GroupStateKind.PROGRESS : GroupStateKind.IDLE;
}

/** The first page of a group: its title, else the route's last segment */
export const startPage = (group: ActionGroup): string => group.pages[0] ?? routeLabel(routeOf(group.events[0]?.url));

/** The status line of a group row: one sentence by state, always agreeing with the step list */
export function groupStatus(group: ActionGroup, context: GroupContext): GroupStatus {
  const total = group.events.length;
  const stepAt = (index: number) => {
    const at = Math.min(Math.max(index, 0), total - 1);
    return stepParts(group.events[at], group.pages[at]);
  };
  const step = (index: number) => stepAt(index).sentence;
  const kind = groupPhase(group, context);
  if (kind === GroupStateKind.RUNNING) {
    const at = Math.min(context.playing ?? 0, total - 1);
    return { kind, text: `Playing step ${at + 1} of ${total} · ${step(at)}`, tone: "muted", lead: `Playing step ${at + 1} of ${total} ·`, step: stepAt(at) };
  }
  if (context.blocked) return { kind: GroupStateKind.BLOCKED, text: "Another group is running", tone: "muted" };
  if (kind === GroupStateKind.STOPPED) {
    const at = context.outcome?.step ?? 0;
    const lead = `Stopped at step ${Math.min(at, total - 1) + 1} ·`;
    return { kind, text: `${lead} ${step(at)}`, tone: "danger", lead, step: stepAt(at) };
  }
  if (kind === GroupStateKind.DONE) return { kind, text: `Done · ${total} of ${total} steps`, tone: "success" };
  if (kind === GroupStateKind.PROGRESS) return { kind, text: `Step ${context.progress + 1} of ${total} · next: ${step(context.progress)}`, tone: "muted", lead: `Step ${context.progress + 1} of ${total} ·`, step: stepAt(context.progress) };
  const here = isGroupHere(group, context.progress, context.route);
  return { kind, text: here ? "" : `Starts on ${startPage(group)}`, tone: "muted" };
}

/** A page change to put before a step of a run: the step's element is on another page than the tab */
export interface RunNavigation {
  url: string;
  /** Index in the steps where the page change goes in */
  insertAt: number;
}

/** Running a group from step `from` on another page goes to that step's page first (null when the tab is there) */
export function groupNavigation(events: WatchEvent[], from: number, route: string): RunNavigation | null {
  const url = events[from]?.url;
  return url && routeOf(url) !== route ? { url, insertAt: from } : null;
}

/** The index of the group's step a replay is at, when a page change was put in before step `insertAt` */
export const playedStepIndex = (replayIndex: number, insertAt: number | null): number =>
  insertAt !== null && replayIndex > insertAt ? replayIndex - 1 : replayIndex;

/** What an expanded step shows */
export enum StepState {
  DONE = "done",
  NEXT = "next",
  TODO = "todo",
  PLAYING = "playing",
  /** The step a replay stopped at */
  STOPPED = "stopped",
}

/**
 * The state of each step of a group: while it plays, the steps before the played one are done; otherwise the
 * steps the user did are done and the one to do next is marked.
 */
export function stepStates(total: number, progress: number, playing: number | null): StepState[] {
  const next = nextStepIndex(total, progress);
  return Array.from({ length: total }, (_, i) => {
    if (playing !== null) return i < playing ? StepState.DONE : i === playing ? StepState.PLAYING : StepState.TODO;
    if (isInProgress(total, progress) && i < progress) return StepState.DONE;
    return i === next ? StepState.NEXT : StepState.TODO;
  });
}

/** Typed text by locator for the group's typing steps, so replaying fills them as the user did */
export function typedValuesFor(events: WatchEvent[], values: ReadonlyMap<string, string>): Map<string, string> {
  const typed = new Map<string, string>();
  events.forEach((event) => {
    const value = event.kind === WatchEventKind.INPUT ? values.get(event.id) : undefined;
    if (value !== undefined) typed.set(event.xpath, value);
  });
  return typed;
}

/** Diameter of a group marker on the page */
export const DOT_SIZE = 22;
/** Distance between the centres of the markers of one element: each next one overlaps the one before by 10px */
export const DOT_STEP = DOT_SIZE - 10;

export interface DotAnchor {
  key: string;
  rect: { left: number; top: number; width: number; height: number };
}

export interface DotPlacement {
  key: string;
  x: number;
  y: number;
}

/**
 * Centres of the markers. A marker sits on the top-left corner of its element (centre on the corner), so the
 * element's content stays clickable. Markers of one element form a stack that grows outward to the left, away
 * from the element; when the viewport's left edge leaves no room it grows upward. A stack that meets the markers
 * of another element moves on outward as a whole. Positions are returned in the order of `anchors`.
 */
export function placeDots(anchors: DotAnchor[], viewport: { width: number; height: number }): DotPlacement[] {
  const half = DOT_SIZE / 2;
  const clamp = (value: number, max: number) => Math.max(half, Math.min(max - half, value));
  const stacks = new Map<string, DotAnchor[]>();
  anchors.forEach((anchor) => {
    const { left, top, width, height } = anchor.rect;
    const id = `${left},${top},${width},${height}`;
    stacks.set(id, [...(stacks.get(id) ?? []), anchor]);
  });

  const placed = new Map<string, DotPlacement>();
  const taken: DotPlacement[] = [];
  const collides = (spots: { x: number; y: number }[]) =>
    spots.some((spot) => taken.some((dot) => Math.abs(dot.x - spot.x) < DOT_SIZE && Math.abs(dot.y - spot.y) < DOT_SIZE));

  stacks.forEach((members) => {
    const { left, top } = members[0].rect;
    const cx = clamp(Math.round(left), viewport.width);
    const cy = clamp(Math.round(top), viewport.height);
    // Leftward needs room for every marker of the stack, else the clamp would push them into the element
    const upward = cx - (members.length - 1) * DOT_STEP < half;
    const at = (shift: number) =>
      members.map((_, i) => ({
        x: upward ? cx : Math.max(half, cx - (i + shift) * DOT_STEP),
        y: upward ? Math.max(half, cy - (i + shift) * DOT_STEP) : cy,
      }));
    let shift = 0;
    let spots = at(shift);
    // Another element's markers are here: the stack moves on outward, never toward the element
    while (collides(spots) && shift < anchors.length * 3) {
      const next = at(shift + 1);
      if (next.every((spot, i) => spot.x === spots[i].x && spot.y === spots[i].y)) break;
      shift++;
      spots = next;
    }
    members.forEach((anchor, i) => {
      const dot = { key: anchor.key, ...spots[i] };
      placed.set(anchor.key, dot);
      taken.push(dot);
    });
  });
  return anchors.map((anchor) => placed.get(anchor.key) as DotPlacement);
}
