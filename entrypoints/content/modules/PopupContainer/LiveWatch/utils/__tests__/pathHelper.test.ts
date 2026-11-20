import { describe, expect, it } from "vitest";
import { ActionGroup, DetectedPattern, GroupOutcomeKind, WatchEvent, WatchEventKind } from "../../types";
import { hashSignatures, patternSignature, SESSION_GAP_MS } from "../patterns";
import {
  DOT_SIZE,
  DOT_STEP,
  GROUP_POOL,
  StepState,
  GROUP_STEP_LIMIT,
  buildGroups,
  groupHiddenId,
  groupName,
  groupNavigation,
  groupChips,
  GroupChipKind,
  groupStatus,
  GroupStateKind,
  GroupContext,
  isGenericLabel,
  positionCue,
  isInProgress,
  markerStatus,
  playedStepIndex,
  rankGroups,
  groupRelevance,
  Relevance,
  elementKind,
  disambiguateNames,
  isBareLabel,
  stepStates,
  stepText,
  stepParts,
  StepIcon,
  groupTimeline,
  TimelineItemKind,
  nextStepIndex,
  pathProgress,
  placeDots,
  splitSessions,
  stepLabel,
  titleCleaner,
  typedValuesFor,
} from "../pathHelper";
import { routeLabel, routeOf } from "../routes";

const SITE = "https://app.example.com";
let clock = 1_000_000;
let counter = 0;

const make = (kind: WatchEventKind, label: string, page: string, over: Partial<WatchEvent> = {}): WatchEvent => ({
  id: `e${counter++}`,
  kind,
  xpath: `//*[@id="${label}"]`,
  label,
  origin: SITE,
  url: `${SITE}${page}`,
  time: (clock += 1000),
  ...over,
});

/** A click on the element named `name`, done on `page` */
const click = (name: string, page = "/list", over: Partial<WatchEvent> = {}) => make(WatchEventKind.CLICK, name, page, over);
/** The page change to `page`; its label is the new page's title */
const nav = (page: string, title = page) => make(WatchEventKind.NAVIGATE, title, page, { xpath: "" });
const later = (ms: number) => {
  clock += ms;
};
const labels = (events: WatchEvent[]) => events.map((event) => event.label);
/** Distinct letters: digits in labels are ignored by the step signature */
const letter = (i: number) => `step-${String.fromCharCode(97 + i)}`;

describe("splitSessions", () => {
  it("starts a new walk after a pause longer than the session gap", () => {
    const first = [click("a"), click("b")];
    later(SESSION_GAP_MS + 1);
    const second = [click("c")];
    expect(splitSessions([...first, ...second])).toEqual([first, second]);
  });

  it("keeps actions separated by exactly the gap in one walk", () => {
    const a = click("a");
    const b = click("b", "/list", { time: a.time + SESSION_GAP_MS });
    expect(splitSessions([a, b])).toHaveLength(1);
  });
});

describe("buildGroups: removed steps", () => {
  const journey = [nav("/list"), click("x"), click("y"), click("z"), nav("/list"), click("x"), click("y"), click("z")];

  it("takes a removed step out of the group, keeps its id and remembers where each remaining step was", () => {
    const [whole] = buildGroups(journey);
    const [trimmed] = buildGroups(journey, Date.now(), { removed: { [whole.id]: [1] } });
    expect(trimmed.id).toBe(whole.id);
    expect(labels(trimmed.events)).toEqual(["x", "z"]);
    expect(trimmed.pages).toHaveLength(2);
    expect(trimmed.sourceIndex).toEqual([0, 2]);
    expect(whole.sourceIndex).toBeUndefined();
  });

  it("ignores a removal that would leave fewer than two steps", () => {
    const [whole] = buildGroups(journey);
    const [kept] = buildGroups(journey, Date.now(), { removed: { [whole.id]: [0, 1] } });
    expect(labels(kept.events)).toEqual(["x", "y", "z"]);
  });
});

describe("buildGroups: rounds", () => {
  it("starts a new round at each arrival on the page", () => {
    const groups = buildGroups([nav("/list"), click("x"), click("y"), nav("/list"), click("x"), click("y")]);
    expect(groups).toHaveLength(1);
    expect(labels(groups[0].events)).toEqual(["x", "y"]);
    expect(groups[0].count).toBe(2);
  });

  it("starts the first round at the first action of the session, without a page change", () => {
    const groups = buildGroups([click("x"), click("y"), nav("/list"), click("x"), click("y")]);
    expect(groups[0].count).toBe(2);
  });

  it("does not start a round at an action that is not the first after arriving", () => {
    const groups = buildGroups([nav("/list"), click("x"), click("y"), click("z")]);
    expect(groups).toHaveLength(1);
    expect(labels(groups[0].events)).toEqual(["x", "y", "z"]);
  });

  it("cuts a round at the step limit", () => {
    const steps = Array.from({ length: GROUP_STEP_LIMIT + 5 }, (_, i) => click(letter(i)));
    const groups = buildGroups([nav("/list"), ...steps]);
    expect(groups[0].events).toHaveLength(GROUP_STEP_LIMIT);
  });

  it("drops rounds of a single step", () => {
    expect(buildGroups([nav("/list"), click("x")])).toEqual([]);
    expect(buildGroups([])).toEqual([]);
  });

  it("counts a walk of the previous session that ended less than a day ago", () => {
    const old = [nav("/list"), click("x"), click("y")];
    later(2 * SESSION_GAP_MS);
    const recent = [nav("/list"), click("x"), click("y")];
    const groups = buildGroups([...old, ...recent], recent[recent.length - 1].time);
    expect(groups[0].count).toBe(2);
  });

  it("ignores the previous session after a day", () => {
    const old = [nav("/list"), click("x"), click("y")];
    later(25 * 60 * 60 * 1000);
    const recent = [nav("/list"), click("x"), click("y")];
    const groups = buildGroups([...old, ...recent], recent[recent.length - 1].time);
    expect(groups[0].count).toBe(1);
  });
});

describe("buildGroups: groups", () => {
  it("merges identical rounds into one group with the number of times walked", () => {
    const walk = () => [nav("/list"), click("x"), click("y")];
    const groups = buildGroups([...walk(), ...walk(), ...walk()]);
    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(3);
    expect(groups[0].number).toBe(1);
  });

  it("shows a loop seen from two pages as one group, entered where the user started it", () => {
    const loop = () => [click("go-b", "/a"), nav("/b"), click("go-a", "/b"), nav("/a")];
    const groups = buildGroups([nav("/a"), ...loop(), ...loop()]);
    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(2);
    expect(labels(groups[0].events)).toEqual(["go-b", "go-a"]);
  });

  it("names two loops over the same pages apart by their first step, each entered at its own start", () => {
    const loopA = () => [click("Even items", "/shop"), click("Product 2", "/shop"), nav("/product", "Product"), click("Add to basket", "/product"), click("Back to shop", "/product"), nav("/shop", "Shop")];
    const loopB = () => [click("Odd items", "/shop"), click("Product 1", "/shop"), nav("/product", "Product"), click("Add to basket", "/product"), click("Back to shop", "/product"), nav("/shop", "Shop")];
    const actions = [nav("/shop", "Shop"), ...loopA(), ...loopA(), ...loopB(), ...loopB()];
    const now = actions[actions.length - 1].time + 1000;
    const groups = buildGroups(actions, now);
    expect(groups).toHaveLength(2);
    expect(groups.map((group) => group.events[0].label)).toEqual(["Odd items", "Even items"]);
    expect(groups.map((group) => group.name)).toEqual(["Shop → Product (Odd items)", "Shop → Product (Even items)"]);
    groups.forEach((group) => expect(pathProgress(group.events, actions, now).index).toBe(0));
    const odd = click("Odd items", "/shop");
    expect(pathProgress(groups[0].events, [...actions, odd], odd.time + 1000).index).toBe(1);
  });

  it("keeps at most the pool size, numbered 1..N with no gaps", () => {
    const names = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet", "kilo", "lima", "mike", "november", "oscar", "papa", "quebec", "romeo", "sierra", "tango"];
    const patterns = names.map((name) => patternOf([click(`${name} one`, `/page-${name}`), click(`${name} two`, `/page-${name}`)], 3));
    const groups = buildGroups([click("lone", "/lone")], Date.now(), { patterns });
    expect(groups).toHaveLength(GROUP_POOL);
    expect(groups.map((group) => group.number).sort((a, b) => a - b)).toEqual(groups.map((_, i) => i + 1));
  });

  it("ranks groups walked more than once before single walks, then by recency", () => {
    const single = [nav("/x"), click("alpha", "/x"), click("beta", "/x")];
    const twice = [nav("/y"), click("delta", "/y"), click("epsilon", "/y"), nav("/y"), click("delta", "/y"), click("epsilon", "/y")];
    later(2 * SESSION_GAP_MS);
    const twiceLater = [nav("/y"), click("delta", "/y"), click("epsilon", "/y"), nav("/y"), click("delta", "/y"), click("epsilon", "/y")];
    const actions = [...single, ...twiceLater];
    const groups = buildGroups(actions, actions[actions.length - 1].time + 1000);
    expect(labels(groups[0].events)).toEqual(["delta", "epsilon"]);
    expect(groups[0].count).toBe(2);
    expect(groups[1].count).toBe(1);
    expect(groups[1].events[0].label).toBe("alpha");
  });

  it("numbers groups by when they were first walked, not by rank", () => {
    const first = [nav("/x"), click("alpha", "/x"), click("beta", "/x")];
    later(2 * SESSION_GAP_MS);
    const second = [nav("/y"), click("delta", "/y"), click("epsilon", "/y"), nav("/y"), click("delta", "/y"), click("epsilon", "/y")];
    const groups = buildGroups([...first, ...second], second[second.length - 1].time + 1000);
    expect(groups.map((group) => group.events[0].label)).toEqual(["delta", "alpha"]);
    expect(groups.map((group) => group.number)).toEqual([2, 1]);
  });

  it("keeps each group's number while the user is mid-way through a group and as time passes", () => {
    const x = () => [nav("/x"), click("alpha", "/x"), click("beta", "/x"), click("gamma", "/x")];
    const y = () => [nav("/y"), click("delta", "/y"), click("epsilon", "/y"), click("zeta", "/y")];
    const first = x();
    later(2 * SESSION_GAP_MS);
    const base = [...first, ...y(), ...y()];
    const numbers = (actions: WatchEvent[]) => new Map(buildGroups(actions, actions[actions.length - 1].time + 1000).map((group) => [group.events[0].label, group.number]));
    const before = numbers(base);
    expect(before.get("alpha")).toBe(1);
    expect(before.get("delta")).toBe(2);
    // Mid-way through the y group on its page: progress changes, ranking by recency changes
    const midway = [...base, nav("/y"), click("delta", "/y")];
    expect(numbers(midway)).toEqual(before);
    // The groups do not depend on the page the tab is on: the same actions, read later, number the same way
    const lateView = [...midway];
    expect(buildGroups(lateView, lateView[lateView.length - 1].time + 60_000).map((group) => [group.events[0].label, group.number])).toEqual([...before]);
  });

  it("gives the same id to the same steps", () => {
    const walk = () => [nav("/list"), click("x"), click("y")];
    expect(buildGroups(walk())[0].id).toBe(buildGroups([...walk(), ...walk()])[0].id);
  });
});

describe("titleCleaner", () => {
  it("removes a site prefix shared by the titles", () => {
    const clean = titleCleaner(["APEX - Organizations", "APEX - Client"]);
    expect(clean("APEX - Organizations")).toBe("Organizations");
    expect(clean("APEX - Client")).toBe("Client");
  });

  it("removes a shared suffix, split on a bar or an en dash", () => {
    expect(titleCleaner(["Organizations | APEX", "Client | APEX"])("Client | APEX")).toBe("Client");
    expect(titleCleaner(["Organizations – APEX", "Client – APEX"])("Organizations – APEX")).toBe("Organizations");
  });

  it("leaves a title alone when it shares nothing, and empties the bare site name", () => {
    expect(titleCleaner(["Home - Start", "Docs - Guide"])("Docs - Guide")).toBe("Docs - Guide");
    expect(titleCleaner(["APEX", "APEX - Client"])("APEX")).toBe("");
    expect(titleCleaner([])(undefined)).toBe("");
  });
});

describe("groupName", () => {
  const steps = [click("Open row"), click("Save")];

  it("names a group by its start and end pages", () => {
    expect(groupName(steps, "Organizations", "Client")).toBe("Organizations → Client");
  });

  it("names a loop after the last other page visited before returning", () => {
    expect(groupName(steps, "Organizations", "Organizations", "Venue")).toBe("Organizations → Venue");
  });

  it("tells a loop that never leaves its page apart by its first and last step", () => {
    expect(groupName(steps, "Organizations", "Organizations")).toBe("Organizations: Open row → Save");
  });

  it("falls back to the step labels when pages have no title", () => {
    expect(groupName(steps, "", "")).toBe("Open row → Save");
    expect(groupName(steps, "Orders", "")).toBe("Orders → Save");
  });

  it("never gives a name made only of digits", () => {
    expect(groupName([click("1"), click("2")], "", "")).toMatch(/\p{L}/u);
  });
});

describe("progress", () => {
  const group = [click("a"), click("b"), click("c")];

  it("is 0 when the recent actions do not start the group", () => {
    const now = clock;
    expect(pathProgress(group, [click("z")], now).index).toBe(0);
  });

  it("counts the first steps just done", () => {
    const recent = [click("a"), click("b")];
    expect(pathProgress(group, recent, recent[1].time + 1000).index).toBe(2);
  });

  it("is 0 when the round is complete: the next step is the first one again", () => {
    const recent = [click("a"), click("b"), click("c")];
    expect(pathProgress(group, recent, recent[2].time + 1000).index).toBe(0);
  });

  it("follows the newest start after earlier rounds and matches by what the user sees", () => {
    const recent = [click("a"), click("b"), click("c"), click("a")];
    expect(pathProgress(group, recent, recent[3].time + 1000).index).toBe(1);
  });

  it("ignores a walk that is older than the session gap", () => {
    const recent = [click("a"), click("b")];
    expect(pathProgress(group, recent, recent[1].time + SESSION_GAP_MS + 1).index).toBe(0);
  });

  it("derives the step to do next and whether the user is in the middle", () => {
    expect([nextStepIndex(5, 0), nextStepIndex(5, 2), nextStepIndex(5, 5)]).toEqual([0, 2, 0]);
    expect([isInProgress(5, 0), isInProgress(5, 2), isInProgress(5, 5)]).toEqual([false, true, false]);
  });
});

describe("group texts", () => {
  const events = [click("Open row"), click("Save"), click("Close")];
  const group: ActionGroup = { id: "group:1", number: 1, name: "A → B", events, count: 2, pages: ["A", "A", "B"] };

  it("describes the marker line for a group in progress and one not started", () => {
    expect(markerStatus(group, 1)).toBe("Step 2 of 3 · next “Save”");
    expect(markerStatus(group, 0)).toBe("Start here · 3 steps");
  });

  it("gives short chips with full texts for the tooltips", () => {
    expect(groupChips(group)).toEqual([
      { kind: GroupChipKind.STEPS, text: "3", full: "3 steps" },
      { kind: GroupChipKind.WALKED, text: "×2", full: "Walked 2 times" },
    ]);
    expect(groupChips({ ...group, count: 1 })[1]).toEqual({ kind: GroupChipKind.WALKED, text: "×1", full: "Walked once" });
  });

  it("names the element, not a sentence", () => {
    expect(stepLabel(click("Save"))).toBe("Save");
  });

  it("collects typed text by locator for typing steps only", () => {
    const input = make(WatchEventKind.INPUT, "Email", "/list");
    const typed = typedValuesFor([input, click("Save")], new Map([[input.id, "a@b.c"]]));
    expect([...typed.entries()]).toEqual([[input.xpath, "a@b.c"]]);
  });
});

describe("a loop across pages with record ids in the URLs", () => {
  const uuid = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`;
  const ORG = `/organizations/${uuid(1)}`;
  const CONTRACT = `${ORG}/contractual`;
  const CLIENT = (n: number) => `${ORG}/clients/${uuid(n)}`;
  const VENUE = (n: number) => `${ORG}/venues/${uuid(n)}`;
  const CONFIG = (n: number) => `${VENUE(n)}/configurations`;
  const title = (name: string) => `APEX - ${name}`;

  /** org -> contractual -> client -> venue -> configurations -> org */
  const loop = (n: number) => [
    click("Contractual", ORG),
    nav(CONTRACT, title("Contractual Organization")),
    click(`Client ${n}`, CONTRACT),
    nav(CLIENT(n + 1), title("Client")),
    click(`Venue ${n}`, CLIENT(n + 1)),
    nav(VENUE(n + 2), title("Venue")),
    click("Configurations", VENUE(n + 2)),
    nav(CONFIG(n + 2), title("Venue Configurations")),
    click("Organizations", CONFIG(n + 2)),
    nav(ORG, title("Organizations")),
  ];

  const build = () => {
    const earlier = [nav("/settings", title("Settings")), click("Theme", "/settings"), click("Save", "/settings")];
    later(2 * SESSION_GAP_MS);
    const actions = [...earlier, nav(ORG, title("Organizations")), ...loop(10), ...loop(20)];
    return { actions, groups: buildGroups(actions, actions[actions.length - 1].time) };
  };

  it("is one group walked twice, not a group per page of the loop", () => {
    const { groups } = build();
    const loopGroups = groups.filter((group) => group.events.length > 2);
    expect(loopGroups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ number: 2, count: 2 });
    expect(groups[0].events).toHaveLength(5);
    expect(groups[0].name).toBe("Organizations → Venue Configurations");
  });

  it("starts at the org page, where the user first did its first step", () => {
    const { groups } = build();
    expect(routeOf(groups[0].events[0].url)).toBe("/organizations/:id");
    expect(routeOf(groups[0].events[1].url)).toBe("/organizations/:id/contractual");
  });

  it("after step 1 is at progress 1 and the next step is on the contractual page", () => {
    const { actions, groups } = build();
    const again = click("Contractual", ORG);
    const recent = [...actions, again];
    const progress = pathProgress(groups[0].events, recent, again.time + 1000);
    expect(progress.index).toBe(1);
    const next = groups[0].events[nextStepIndex(groups[0].events.length, progress.index)];
    expect(routeOf(next.url)).toBe("/organizations/:id/contractual");
    expect(markerStatus(groups[0], progress.index)).toBe("Step 2 of 5 · next “Client 20”");
  });
});

describe("placeDots", () => {
  const viewport = { width: 1000, height: 800 };
  const rect = (left: number, top: number) => ({ left, top, width: 200, height: 40 });

  it("puts a single marker on the top-left corner of its element, not over its centre", () => {
    const [dot] = placeDots([{ key: "a", rect: rect(300, 200) }], viewport);
    expect(dot).toEqual({ key: "a", x: 300, y: 200 });
  });

  it("stacks the markers of one element on one row, each overlapping the one before by 10px", () => {
    const dots = placeDots(
      [
        { key: "a", rect: rect(300, 200) },
        { key: "b", rect: rect(300, 200) },
        { key: "c", rect: rect(300, 200) },
      ],
      viewport,
    );
    expect(dots.map((dot) => dot.key)).toEqual(["a", "b", "c"]);
    expect(new Set(dots.map((dot) => dot.y)).size).toBe(1);
    expect(dots[0].x - dots[1].x).toBe(DOT_STEP);
    expect(dots[1].x - dots[2].x).toBe(DOT_STEP);
    expect(DOT_STEP).toBe(DOT_SIZE - 10);
  });

  it("grows the stack upward when the left edge leaves no room", () => {
    const dots = placeDots(
      [
        { key: "a", rect: rect(2, 200) },
        { key: "b", rect: rect(2, 200) },
      ],
      viewport,
    );
    expect(dots[0].x).toBe(dots[1].x);
    expect(dots[0].y - dots[1].y).toBe(DOT_STEP);
  });

  it("keeps markers of two elements apart", () => {
    const dots = placeDots(
      [
        { key: "a", rect: rect(300, 200) },
        { key: "b", rect: rect(305, 205) },
      ],
      viewport,
    );
    const far = Math.abs(dots[0].x - dots[1].x) >= DOT_SIZE || Math.abs(dots[0].y - dots[1].y) >= DOT_SIZE;
    expect(far).toBe(true);
  });

  it("keeps a marker inside the viewport", () => {
    const [dot] = placeDots([{ key: "a", rect: rect(-50, 5000) }], viewport);
    expect(dot.x).toBe(DOT_SIZE / 2);
    expect(dot.y).toBe(viewport.height - DOT_SIZE / 2);
  });
});

/** A repeated chain as findPatterns reports it */
const patternOf = (events: WatchEvent[], occurrences: number): DetectedPattern => ({
  id: hashSignatures(events.map(patternSignature)),
  events,
  occurrences,
  lastEnd: 0,
});

describe("buildGroups: a stable start and noise", () => {
  const loopA = () => [click("Even items", "/shop"), click("Product 2", "/shop"), nav("/product", "Product"), click("Add to basket", "/product"), click("Back to shop", "/product"), nav("/shop", "Shop")];
  const loopB = () => [click("Odd items", "/shop"), click("Product 1", "/shop"), nav("/product", "Product"), click("Add to basket", "/product"), click("Back to shop", "/product"), nav("/shop", "Shop")];
  const overlapping = (a: string[], b: string[]) => a.some((_, i) => i + 1 < a.length && b.some((__, j) => j + 1 < b.length && a[i] === b[j] && a[i + 1] === b[j + 1]));

  it("keeps both loops at their own start after a partial round, another page and one more click", () => {
    const actions = [
      nav("/shop", "Shop"),
      ...loopA(),
      ...loopA(),
      ...loopB(),
      ...loopB(),
      // A round of B that stops half way, then another page, then one more first click
      click("Odd items", "/shop"),
      click("Product 1", "/shop"),
      nav("/product", "Product"),
      click("Add to basket", "/product"),
      nav("/form", "Form"),
      click("Name", "/form"),
      click("Save", "/form"),
      nav("/shop", "Shop"),
      click("Odd items", "/shop"),
    ];
    const groups = buildGroups(actions, actions[actions.length - 1].time + 1000);
    const repeated = groups.filter((group) => group.count >= 2);
    expect(repeated).toHaveLength(2);
    expect(repeated.map((group) => group.events[0].label).sort()).toEqual(["Even items", "Odd items"]);
    const loops = repeated.map((group) => group.events.map(patternSignature));
    groups.filter((group) => group.count < 2).forEach((group) => loops.forEach((loop) => expect(overlapping(group.events.map(patternSignature), [...loop, loop[0]])).toBe(false)));
  });

  it("starts a loop on the page nearest the root when rounds were anchored on both pages", () => {
    const loop = () => [click("Open contract", "/a/organization/1"), nav("/a/organization/1/contractual/2", "Contract"), click("Back to organization", "/a/organization/1/contractual/2"), nav("/a/organization/3", "Organization")];
    const actions = [nav("/a/organization/1", "Organization"), ...loop(), ...loop(), ...loop()];
    const groups = buildGroups(actions, actions[actions.length - 1].time + 1000);
    const repeated = groups.filter((group) => group.count >= 2);
    expect(repeated).toHaveLength(1);
    expect(routeOf(repeated[0].events[0].url)).toBe("/a/organization/:id");
    expect(repeated[0].events[0].label).toBe("Open contract");
  });

  it("shows at most one walked-once group, the most recent", () => {
    const walk = () => [nav("/list"), click("x", "/list"), click("y", "/list")];
    const once = (a: string, b: string) => [nav("/w"), click(a, "/w"), click(b, "/w")];
    const repeated = [...walk(), ...walk()];
    later(2 * SESSION_GAP_MS);
    const actions = [...repeated, ...once("p", "q"), ...once("r", "s"), ...once("t", "u")];
    const groups = buildGroups(actions, actions[actions.length - 1].time + 1000);
    const singles = groups.filter((group) => group.count === 1);
    expect(singles).toHaveLength(1);
    expect(singles[0].events[0].label).toBe("t");
  });
});

describe("buildGroups: merged with repeated chains", () => {
  const walk = () => [nav("/list"), click("x", "/list"), click("y", "/list")];

  it("is one group, with the larger count, for a chain equal to a walked round", () => {
    const actions = [...walk(), ...walk()];
    const chain = patternOf([click("x", "/list"), click("y", "/list")], 5);
    const groups = buildGroups(actions, actions[actions.length - 1].time + 1000, { patterns: [chain] });
    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(5);
    expect(groups[0].id).toBe(`group:${chain.id}`);
  });

  it("is one group for a chain that is a rotation of a walked loop, keeping the walk's rotation", () => {
    const loop = () => [click("go-b", "/a"), nav("/b"), click("go-a", "/b"), nav("/a")];
    const actions = [nav("/a"), ...loop(), ...loop()];
    const rotated = patternOf([click("go-a", "/b"), click("go-b", "/a")], 4);
    const groups = buildGroups(actions, actions[actions.length - 1].time + 1000, { patterns: [rotated] });
    expect(groups).toHaveLength(1);
    expect(labels(groups[0].events)).toEqual(["go-b", "go-a"]);
    expect(groups[0].count).toBe(4);
  });

  it("is a group of its own for a chain no walk shows, with its pages and a number after the walks'", () => {
    const actions = [...walk(), ...walk()];
    const chain = patternOf([click("p", "/other"), click("q", "/other")], 3);
    const groups = buildGroups(actions, actions[actions.length - 1].time + 1000, { patterns: [chain] });
    expect(groups).toHaveLength(2);
    const extra = groups.find((group) => group.events[0].label === "p");
    expect(extra?.count).toBe(3);
    expect(extra?.pages).toEqual(["other", "other"]);
    expect(extra?.number).toBe(2);
  });

  describe("a repeated chain that is a piece of a walked loop", () => {
    const loop = (first: string, product: string) => [
      nav("/list"),
      click(first, "/list"),
      click(product, "/product"),
      click("Add to basket", "/product"),
      click("Back to shop", "/product"),
    ];
    const loopsAB = () => [...loop("Even items", "Product two"), ...loop("Even items", "Product two"), ...loop("Odd items", "Product one"), ...loop("Odd items", "Product one")];
    const run = (patterns: DetectedPattern[], actions = loopsAB()) =>
      buildGroups(actions, actions[actions.length - 1].time + 1000, { patterns });

    it("is dropped when it sits inside the loop", () => {
      const chain = patternOf([click("Product one", "/product"), click("Add to basket", "/product"), click("Back to shop", "/product")], 4);
      expect(run([chain])).toHaveLength(2);
    });

    it("is dropped when it wraps around the end of the loop", () => {
      const chain = patternOf([click("Back to shop", "/product"), click("Even items", "/list")], 3);
      const groups = run([chain]);
      expect(groups).toHaveLength(2);
      expect(groups.every((group) => group.events.length === 4)).toBe(true);
    });

    it("is kept when it is longer than the loop", () => {
      const longer = patternOf(
        [click("Even items", "/list"), click("Product two", "/product"), click("Add to basket", "/product"), click("Back to shop", "/product"), click("Extra step", "/product")],
        3,
      );
      expect(run([longer])).toHaveLength(3);
    });

    it("is kept when no walk covers it", () => {
      const chain = patternOf([click("p", "/other"), click("q", "/other")], 3);
      expect(run([chain])).toHaveLength(3);
    });

    it("leaves exactly the two walked loops for A twice and B twice", () => {
      const chains = [
        patternOf([click("Product one", "/product"), click("Add to basket", "/product"), click("Back to shop", "/product")], 4),
        patternOf([click("Add to basket", "/product"), click("Back to shop", "/product")], 4),
      ];
      const groups = run(chains);
      expect(groups).toHaveLength(2);
      expect(groups.map((group) => group.events[0].label).sort()).toEqual(["Even items", "Odd items"]);
    });

    it("drops a detected chain that is a piece of a longer detected chain that is kept", () => {
      const long = patternOf([click("p", "/other"), click("q", "/other"), click("r", "/other")], 3);
      const short = patternOf([click("q", "/other"), click("r", "/other")], 4);
      const groups = run([short, long], [click("z", "/z")]);
      expect(groups).toHaveLength(1);
      expect(groups[0].events).toHaveLength(3);
    });
  });

  it("leaves out a hidden group, also when only a rotation of its steps was hidden", () => {
    const actions = [...walk(), ...walk()];
    const now = actions[actions.length - 1].time + 1000;
    const [shown] = buildGroups(actions, now);
    expect(buildGroups(actions, now, { hidden: [groupHiddenId(shown.id)] })).toEqual([]);
    const sigs = shown.events.map(patternSignature);
    const rotation = hashSignatures([...sigs.slice(1), ...sigs.slice(0, 1)]);
    expect(buildGroups(actions, now, { hidden: [rotation] })).toEqual([]);
  });

  it("leaves out a hidden chain", () => {
    const chain = patternOf([click("p", "/other"), click("q", "/other")], 3);
    expect(buildGroups([], Date.now(), { patterns: [chain], hidden: [chain.id] })).toEqual([]);
  });
});

describe("groupRelevance and rankGroups", () => {
  const groupAt = (number: number, startPage: string, nextPage = startPage): ActionGroup => ({
    id: `group:${number}`,
    number,
    name: `Group ${number}`,
    events: [click(`a${number}`, startPage), click(`b${number}`, nextPage)],
    count: 2,
    pages: [startPage, nextPage],
  });
  const HERE = "/org/:id/venues";

  it("scores in progress here > in progress elsewhere = starts here > an ancestor route > the rest", () => {
    const score = (group: ActionGroup, progress = 0) => groupRelevance(group, { route: HERE, progress });
    expect(score(groupAt(1, "/x", HERE), 1)).toBe(Relevance.HIGHEST);
    expect(score(groupAt(2, "/x", "/y"), 1)).toBe(Relevance.HIGH);
    expect(score(groupAt(3, HERE))).toBe(Relevance.HIGH);
    expect(score(groupAt(4, "/org/:id"))).toBe(Relevance.MEDIUM);
    expect(score(groupAt(5, "/z"))).toBe(Relevance.LOW);
  });

  it("finds ancestors with record ids in the routes, one level for the page above", () => {
    const route = routeOf(`${SITE}/org/01a0392f-da34-77fb-aac5-9943cd45067f/venues/42/edit`);
    expect(route).toBe("/org/:id/venues/:id/edit");
    const at = (start: string) => groupRelevance(groupAt(1, start), { route, progress: 0 });
    expect(at("/org/:id/venues")).toBe(Relevance.MEDIUM);
    expect(at("/org")).toBe(Relevance.MEDIUM);
    expect(at("/org/:id/venues/:id/edit/deep")).toBe(Relevance.MEDIUM);
    expect(at("/org/:id/venues/:id/edit/deep/deeper")).toBe(Relevance.LOW);
    expect(at("/org/:id/venuesx")).toBe(Relevance.LOW);
  });

  it("orders by fit: running, in progress with the next step here, starts here, in progress elsewhere, starts above, the rest; keeps the given order inside a level and the numbers", () => {
    const groups = [groupAt(1, "/x"), groupAt(2, "/org"), groupAt(3, HERE), groupAt(4, "/z", HERE), groupAt(5, "/q"), groupAt(6, "/r", "/s"), groupAt(7, "/w")];
    const progress = new Map([["group:4", 1], ["group:6", 1]]);
    expect(rankGroups(groups, progress, HERE).map((group) => group.number)).toEqual([4, 3, 6, 2, 1, 5, 7]);
    expect(rankGroups(groups, progress, HERE, "group:7").map((group) => group.number)).toEqual([7, 4, 3, 6, 2, 1, 5]);
  });

  it("lists every group: nothing is cut or folded away", () => {
    const groups = Array.from({ length: 8 }, (_, i) => groupAt(i + 1, i === 7 ? "/here" : `/p${i}`));
    const ranked = rankGroups(groups, new Map(), "/here");
    expect(ranked).toHaveLength(8);
    expect(ranked[0].number).toBe(8);
  });
});

describe("group status, one sentence per state", () => {
  const events = [click("Open row", "/a"), click("Save", "/a"), click("Close", "/b")];
  const group: ActionGroup = { id: "group:s", number: 1, name: "A → B", events, count: 2, pages: ["Organizations", "Organizations", "Venues"] };
  const idle: GroupContext = { route: "/a", progress: 0, playing: null, outcome: null, blocked: false };

  it("idle here says nothing (the Here tag does), idle elsewhere says where it starts", () => {
    expect(groupStatus(group, idle)).toEqual({ kind: GroupStateKind.IDLE, text: "", tone: "muted" });
    expect(groupStatus(group, { ...idle, route: "/elsewhere" })).toEqual({ kind: GroupStateKind.IDLE, text: "Starts on Organizations", tone: "muted" });
  });

  it("in progress names the step the user is on and the next one, never more steps than there are", () => {
    expect(groupStatus(group, { ...idle, progress: 1 })).toMatchObject({ kind: GroupStateKind.PROGRESS, text: "Step 2 of 3 · next: Click Save", tone: "muted" });
    expect(groupStatus(group, { ...idle, progress: 2 }).text).toBe("Step 3 of 3 · next: Click Close");
  });

  it("running says which step plays", () => {
    expect(groupStatus(group, { ...idle, playing: 1 })).toMatchObject({ kind: GroupStateKind.RUNNING, text: "Playing step 2 of 3 · Click Save", tone: "muted" });
  });

  it("done and stopped come from the outcome, stopped in danger with the step that stopped", () => {
    expect(groupStatus(group, { ...idle, progress: 3, outcome: { id: group.id, kind: GroupOutcomeKind.DONE } })).toEqual({ kind: GroupStateKind.DONE, text: "Done · 3 of 3 steps", tone: "success" });
    expect(groupStatus(group, { ...idle, outcome: { id: group.id, kind: GroupOutcomeKind.STOPPED, step: 1, reason: "Not found" } })).toMatchObject({
      kind: GroupStateKind.STOPPED,
      text: "Stopped at step 2 · Click Save",
      tone: "danger",
    });
  });

  it("blocked says another group runs, whatever the group was doing", () => {
    expect(groupStatus(group, { ...idle, progress: 1, blocked: true })).toEqual({ kind: GroupStateKind.BLOCKED, text: "Another group is running", tone: "muted" });
    expect(groupStatus(group, { ...idle, playing: 0, blocked: true }).kind).toBe(GroupStateKind.RUNNING);
  });
});

describe("page names without a title and group names that tie", () => {
  it("names the start page by its last meaningful segment when no title is known", () => {
    const route = "/administration/organization/:id/contractual/:id/configurations";
    const group: ActionGroup = { id: "g", number: 1, name: "A → B", events: [click("a", "/p"), click("b", "/p")], count: 2, pages: [routeLabel(route), "x"] };
    expect(routeLabel(route)).toBe("configurations");
    expect(routeLabel("/")).toBe("Home");
    expect(groupStatus(group, { route: "/elsewhere", progress: 0, playing: null, outcome: null, blocked: false }).text).toBe("Starts on configurations");
    const [built] = buildGroups([click("one", "/a/01a0392f-da34-77fb-aac5-9943cd45067f/venues"), click("two", "/a/01a0392f-da34-77fb-aac5-9943cd45067f/venues"), click("one", "/a/01a0392f-da34-77fb-aac5-9943cd45067f/venues"), click("two", "/a/01a0392f-da34-77fb-aac5-9943cd45067f/venues")]);
    expect(built.pages[0]).toBe("venues");
  });

  it("tells same-named groups apart by their first step, then by their step count", () => {
    const make3 = (id: string, events: WatchEvent[]): ActionGroup => ({ id, number: 1, name: "Venues → Clients", events, count: 2, pages: events.map(() => "Venues") });
    const a = make3("a", [click("Create configuration", "/p"), click("Save", "/p")]);
    const b = make3("b", [click("Open row", "/p"), click("Save", "/p")]);
    const c = make3("c", [click("Open row", "/p"), click("Edit", "/p"), click("Save", "/p")]);
    const [na, nb, nc] = disambiguateNames([a, b, c]).map((group) => group.name);
    expect(na).toBe("Venues → Clients (Create configuration)");
    expect(nb).toBe("Venues → Clients (Open row) · 2 steps");
    expect(nc).toBe("Venues → Clients (Open row) · 3 steps");
    expect(disambiguateNames([a]).map((group) => group.name)).toEqual(["Venues → Clients"]);
  });
});

describe("step descriptions", () => {
  it("describes a bare label by the kind of element, its text and the page's title", () => {
    const button = click("2", "/venues", { xpath: "//div[@id='root']/main/button[3]" });
    expect(elementKind(button.xpath)).toBe("button");
    expect(elementKind('//*[@id="x"]')).toBe("element");
    expect(isBareLabel("2")).toBe(true);
    expect(isBareLabel("Save")).toBe(false);
    expect(stepText(button, "Venue Configurations")).toBe('Click button "2" on Venue Configurations');
    expect(stepLabel(button, "Venue Configurations")).toBe('button "2" on Venue Configurations');
  });

  it("never names a page the title does not give: no raw route segment from the URL", () => {
    const button = click("2", "/administration", { xpath: "//main/button[3]" });
    expect(stepText(button)).toBe('Click button "2"');
  });

  it("describes a generic label by its position when the element has no text", () => {
    const cell = click("table cell", "/administration", { xpath: "//table/tbody/tr[2]/td[3]" });
    expect(isGenericLabel("table cell")).toBe(true);
    expect(isGenericLabel("td")).toBe(true);
    expect(isGenericLabel("Save")).toBe(false);
    expect(positionCue("//table/tbody/tr[2]/td[3]")).toBe("3 in row 2");
    expect(positionCue("//main/button")).toBe("");
    expect(stepText(cell, "Organizations")).toBe("Click table cell 3 in row 2 on Organizations");
    expect(stepText(click("button", "/x", { xpath: "//main/button" }), "Organizations")).toBe("Click button on Organizations");
    expect(stepText(click("link", "/x", { xpath: "//nav/a[4]" }))).toBe("Click link 4");
  });

  it("keeps a real label, a key and a page change as they are", () => {
    expect(stepText(click("Save"), "Venues")).toBe("Click Save");
    expect(stepText(make(WatchEventKind.KEY_PRESS, "", "/x", { value: "Enter" }), "Venues")).toContain("Enter");
  });
});

describe("running a group from another page", () => {
  const events = [click("a", "/one"), click("b", "/two"), click("c", "/two")];

  it("goes to the start page first when Run starts on another page", () => {
    expect(groupNavigation(events, 0, "/elsewhere")).toEqual({ url: `${SITE}/one`, insertAt: 0 });
    expect(groupNavigation(events, 0, "/one")).toBeNull();
  });

  it("goes to the page of the next step first when Continue is on another page", () => {
    expect(groupNavigation(events, 1, "/one")).toEqual({ url: `${SITE}/two`, insertAt: 1 });
    expect(groupNavigation(events, 1, "/two")).toBeNull();
  });

  it("maps the replay step back to the group's step", () => {
    expect(playedStepIndex(1, 1)).toBe(1);
    expect(playedStepIndex(2, 1)).toBe(1);
    expect(playedStepIndex(0, 1)).toBe(0);
    expect(playedStepIndex(2, null)).toBe(2);
  });
});

describe("stepStates", () => {
  it("marks the steps done, the next one and the rest while the user is in the middle", () => {
    expect(stepStates(4, 2, null)).toEqual([StepState.DONE, StepState.DONE, StepState.NEXT, StepState.TODO]);
  });

  it("marks the first step as next when the group is not started or finished", () => {
    expect(stepStates(3, 0, null)).toEqual([StepState.NEXT, StepState.TODO, StepState.TODO]);
    expect(stepStates(3, 3, null)).toEqual([StepState.NEXT, StepState.TODO, StepState.TODO]);
  });

  it("marks the step being played instead while the group runs", () => {
    expect(stepStates(4, 2, 1)).toEqual([StepState.DONE, StepState.PLAYING, StepState.TODO, StepState.TODO]);
  });

  it("describes a step with its verb and element", () => {
    expect(stepText(click("Save"))).toBe("Click Save");
  });
});

describe("stepParts", () => {
  it("gives an action icon and the target without the verb, and keeps the sentence", () => {
    expect(stepParts(click("Product 1"), "Shop")).toEqual({ kind: WatchEventKind.CLICK, icon: StepIcon.POINTER, target: "Product 1", sentence: "Click Product 1" });
    expect(stepParts(make(WatchEventKind.INPUT, "Email", "/x"))).toMatchObject({ icon: StepIcon.FIELD, target: "Email", sentence: "Fill Email" });
    expect(stepParts(make(WatchEventKind.SELECT, "Country", "/x", { value: "Spain" }))).toMatchObject({ icon: StepIcon.CHOICE, target: "Country" });
    expect(stepParts(make(WatchEventKind.NAVIGATE, "Cart", "/cart", { xpath: "" }))).toMatchObject({ icon: StepIcon.PAGE, target: "Cart", sentence: "Open Cart" });
  });

  it("shows a key press as the key and a checkbox as a tick with the name", () => {
    const key = stepParts(make(WatchEventKind.KEY_PRESS, "", "/x", { value: "Enter" }));
    expect(key.icon).toBe(StepIcon.KEY);
    expect(key.target).toBe("Enter");
    expect(stepParts(click("Agree", "/x", { value: "checked" }))).toMatchObject({ icon: StepIcon.CHECKBOX, target: "Tick “Agree”", sentence: "Tick Agree" });
    expect(stepParts(click("Agree", "/x", { value: "unchecked" })).target).toBe("Untick “Agree”");
  });

  it("describes a generic label by its element and page as the sentence does", () => {
    const button = click("2", "/venues", { xpath: "//main/button[3]" });
    expect(stepParts(button, "Venues").target).toBe('button "2" on Venues');
  });
});

describe("groupTimeline", () => {
  const group = (pages: string[]): Pick<ActionGroup, "events" | "pages"> => ({ events: pages.map((_, i) => click(`s${i}`)), pages });
  const shape = (items: ReturnType<typeof groupTimeline>) => items.map((item) => (item.kind === TimelineItemKind.CAPTION ? `page:${item.page}` : `step:${item.index}`));

  it("puts a caption wherever the page changes, none before the first step (the row says where the group starts)", () => {
    expect(shape(groupTimeline(group(["Shop", "Shop", "Product", "Product", "Shop"])))).toEqual(["step:0", "step:1", "page:Product", "step:2", "step:3", "page:Shop", "step:4"]);
  });

  it("has no caption for an unnamed page and no steps for an empty group", () => {
    expect(shape(groupTimeline(group(["", ""])))).toEqual(["step:0", "step:1"]);
    expect(groupTimeline({ events: [], pages: [] })).toEqual([]);
  });
});

describe("group status lead", () => {
  it("splits the line into a lead and the step so the step can show as icon and target", () => {
    const group: ActionGroup = { id: "g", number: 1, name: "A", events: [click("a", "/p"), click("Product 1", "/p"), click("c", "/p")], count: 2, pages: ["Shop", "Shop", "Shop"] };
    const status = groupStatus(group, { route: "/p", progress: 1, playing: null, outcome: null, blocked: false });
    expect(status.lead).toBe("Step 2 of 3 ·");
    expect(status.step?.target).toBe("Product 1");
    expect(status.text).toBe("Step 2 of 3 · next: Click Product 1");
  });
});
