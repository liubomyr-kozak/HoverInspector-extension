import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThunderboltOutlined } from "@ant-design/icons";
import { Dropdown, type MenuProps } from "antd";
import styled from "styled-components";
import { ZINDEX_LAUNCHER_CONTAINER } from "@entrypoints/shared/constant/zIndex";
import { tokens } from "@entrypoints/shared/styles/tokens";
import {
  getAccessibleFrameWindow,
  getRectInTopViewport,
  watchSameOriginFrames,
} from "@entrypoints/shared/utils/frames";
import { shadowBody } from "@entrypoints/shared/utils/shadowBody";
import { useAutoSaveSettings } from "@entrypoints/shared/utils/useAutoSaveSettings";
import { generateXPaths } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/xpathUtils";
import { addRemembered, loadRemembered, saveRemembered, suggestionsFor } from "../rememberedValues";
import { RandomValueKind, RememberedValues } from "../types";
import { FIELD_HELPER_ATTRIBUTE, isExtensionTarget } from "../utils/dom";
import {
  applyFieldValue,
  fieldKeyOf,
  fieldValueOf,
  HelperField,
  helperFieldOf,
  isRememberable,
  randomFieldOf,
} from "../utils/fieldHelper";
import { endInsetOf, HelperIconPlacement, helperIconPlacement, isFieldOnTop, visibleAreaOf } from "../utils/helperIcon";
import { randomValueKinds, randomValueOfKind } from "../utils/randomValue";

interface FieldHelperProps {
  /** Locators of fields the user turned suggestions off for */
  mutedFields: string[];
}

interface MenuChoice {
  key: string;
  value: string;
  /** The random kind, or none for a value typed before */
  kind?: RandomValueKind;
}

/** Re-measures now and then: the page may move the field without scrolling (animations, late content) */
const REMEASURE_MS = 300;
const MENU_WIDTH = 280;

const KIND_LABEL: Record<RandomValueKind, string> = {
  [RandomValueKind.EMAIL]: "Email",
  [RandomValueKind.PHONE]: "Phone",
  [RandomValueKind.URL]: "URL",
  [RandomValueKind.NUMBER]: "Number",
  [RandomValueKind.POSTAL_CODE]: "Postal code",
  [RandomValueKind.NAME]: "Name",
  [RandomValueKind.TEXT]: "Text",
  [RandomValueKind.LONG_TEXT]: "Long text",
};

const IconButton = styled.button`
  position: fixed;
  /* Above the page's own overlays, below the launcher and the tool windows */
  z-index: ${ZINDEX_LAUNCHER_CONTAINER - 1};
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  padding: 0;
  color: ${tokens.color.text};
  background: ${tokens.color.surface};
  border: 1px solid ${tokens.color.borderStrong};
  border-radius: ${tokens.radius.sm}px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
  cursor: pointer;

  &:hover,
  &[aria-expanded="true"] {
    color: ${tokens.color.primary};
    background: ${tokens.color.primaryBg};
    border-color: ${tokens.color.primaryBorder};
  }
`;

/** The focused element, looking into same-origin frames and pages' own shadow roots */
function deepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  for (let depth = 0; active && depth < 10; depth += 1) {
    if (active.localName === "iframe" || active.localName === "frame") {
      const win = getAccessibleFrameWindow(active as HTMLIFrameElement);
      if (!win) return null;
      active = win.document.activeElement;
    } else if (active.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    } else {
      return active;
    }
  }
  return active;
}

const isFrameElement = (target: EventTarget | null): boolean =>
  target instanceof Element && (target.localName === "iframe" || target.localName === "frame");

/** Where the icon goes for the field now, or null when it can't be seen there */
function measure(field: HelperField): HelperIconPlacement | null {
  const rect = getRectInTopViewport(field);
  const multiline = field.localName !== "input";
  const placement = helperIconPlacement({ rect, clip: visibleAreaOf(field), multiline, endInset: endInsetOf(field) });
  return placement && isFieldOnTop(field) ? placement : null;
}

const samePlacement = (a: HelperIconPlacement | null, b: HelperIconPlacement | null) =>
  a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.size === b.size);

function ChoiceLabel({ choice }: { choice: MenuChoice }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2" title={choice.value}>
      {choice.kind && <span className="shrink-0 text-gray-500">{KIND_LABEL[choice.kind]}</span>}
      <span className="min-w-0 truncate">{choice.value}</span>
    </span>
  );
}

/**
 * While a text field has focus, shows a small icon inside its right end. The icon opens a menu with the
 * values typed into that field before and random values of the kinds the field takes. What is typed is
 * remembered when the field loses focus. Everything is drawn in the extension's shadow root; the page is
 * touched only by filling the field the user picked a value for. Fields in same-origin iframes and in
 * pages' own open shadow roots are covered.
 */
export const FieldHelper: React.FC<FieldHelperProps> = ({ mutedFields }) => {
  const backup = useAutoSaveSettings();
  const backupOn = backup?.enabled;

  const [field, setField] = useState<HelperField | null>(null);
  const [placement, setPlacement] = useState<HelperIconPlacement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // The item arrow keys point at. The focus and the caret stay in the field, like in a combo box.
  const [activeIndex, setActiveIndex] = useState(-1);
  const [choices, setChoices] = useState<MenuChoice[]>([]);
  const [remembered, setRemembered] = useState<RememberedValues | null>(null);
  // Event handlers read these without waiting for a render
  const rememberedRef = useRef<RememberedValues | null>(null);
  const menuOpenRef = useRef(false);
  menuOpenRef.current = menuOpen;
  const choicesRef = useRef(choices);
  choicesRef.current = choices;
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const mutedRef = useRef(mutedFields);
  mutedRef.current = mutedFields;

  // Load before anything is saved, so an early blur cannot overwrite what storage holds; load again when
  // the backup is switched, because the store moves between areas
  useEffect(() => {
    if (backupOn === undefined) return;
    let disposed = false;
    rememberedRef.current = null;
    setRemembered(null);
    loadRemembered(backupOn)
      .then((values) => {
        if (disposed) return;
        rememberedRef.current = values;
        setRemembered(values);
      })
      .catch((error) => console.error("Failed to load the remembered field values", error));
    return () => {
      disposed = true;
    };
  }, [backupOn]);

  const isMuted = useCallback((target: HelperField) => {
    const { primaryXPath } = generateXPaths(target);
    return !!primaryXPath && mutedRef.current.includes(primaryXPath);
  }, []);

  const remember = useCallback(
    (target: HelperField) => {
      const store = rememberedRef.current;
      if (!store || backupOn === undefined || !isRememberable(target) || isMuted(target)) return;
      const next = addRemembered(store, fieldKeyOf(target), fieldValueOf(target));
      if (next === store) return;
      rememberedRef.current = next;
      setRemembered(next);
      saveRemembered(backupOn, next).catch((error) =>
        console.error("Failed to save the remembered field values", error),
      );
    },
    [backupOn, isMuted],
  );

  const pick = useCallback(
    (target: EventTarget | null): HelperField | null => {
      const next = helperFieldOf(target);
      return next && !isMuted(next) ? next : null;
    },
    [isMuted],
  );

  // Focus is followed in the page and in every same-origin iframe: their events never reach this document
  useEffect(() => {
    const attach = (win: Window) => {
      const doc = win.document;
      const onFocusIn = (e: FocusEvent) => {
        // Focus moving into our own menu (keyboard) or into an iframe, whose document reports the field itself
        if (isExtensionTarget(e.target) || isFrameElement(e.target)) return;
        // A field inside a page's own shadow root is the first of the composed path
        const next = pick(e.composedPath()[0] ?? e.target);
        setField((current) => (current === next ? current : next));
      };
      const onFocusOut = (e: FocusEvent) => {
        if (!e.isTrusted || isExtensionTarget(e.target)) return;
        const target = helperFieldOf(e.composedPath()[0] ?? e.target);
        if (!target) return;
        remember(target);
        // Keep the field while the user is in the menu (opened with the keyboard)
        if (menuOpenRef.current || isExtensionTarget(e.relatedTarget)) return;
        setField((current) => (current === target ? null : current));
      };
      // Enter submits a form before the field loses focus: `change` comes first
      const onChange = (e: Event) => {
        if (!e.isTrusted || isExtensionTarget(e.target)) return;
        const target = helperFieldOf(e.composedPath()[0] ?? e.target);
        if (target) remember(target);
      };
      const options = { capture: true } as const;
      doc.addEventListener("focusin", onFocusIn, options);
      doc.addEventListener("focusout", onFocusOut, options);
      doc.addEventListener("change", onChange, options);
      return () => {
        doc.removeEventListener("focusin", onFocusIn, options);
        doc.removeEventListener("focusout", onFocusOut, options);
        doc.removeEventListener("change", onChange, options);
      };
    };
    const detachTop = attach(window);
    const stopFrames = watchSameOriginFrames(attach);
    return () => {
      detachTop();
      stopFrames();
    };
  }, [pick, remember]);

  // The field may already be focused when the helper starts: pick it up once
  useEffect(() => {
    const active = pick(deepActiveElement());
    if (active) setField(active);
  }, [pick]);

  // A new field closes the menu of the previous one
  useEffect(() => {
    setMenuOpen(false);
  }, [field]);

  // Keep the icon on the field while the page scrolls, resizes or moves it
  useEffect(() => {
    if (!field) {
      setPlacement(null);
      return;
    }
    const fieldWindow = field.ownerDocument.defaultView;
    let frame = 0;
    let current: HelperIconPlacement | null = null;
    const update = () => {
      frame = 0;
      if (!field.isConnected) {
        setField(null);
        return;
      }
      const next = measure(field);
      if (samePlacement(current, next)) return;
      // The menu stays where it opened: close it when the page moves the field away from under it
      if (current && menuOpenRef.current) setMenuOpen(false);
      current = next;
      setPlacement(next);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    // Keys typed in the field drive the menu: Alt+Down opens it, arrows move, Enter picks, Esc closes it
    // (only the menu, not the page's dialog around the field)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.composedPath()[0] !== field) return;
      if (!menuOpenRef.current) {
        if (e.key === "ArrowDown" && e.altKey) {
          e.preventDefault();
          setMenuOpen(true);
        }
        return;
      }
      const count = choicesRef.current.length;
      const handled = (next: () => void) => {
        e.preventDefault();
        e.stopPropagation();
        next();
      };
      if (e.key === "Escape") handled(() => setMenuOpen(false));
      else if (e.key === "ArrowDown" && count) handled(() => setActiveIndex((index) => (index + 1) % count));
      else if (e.key === "ArrowUp" && count)
        handled(() => setActiveIndex((index) => (index <= 0 ? count - 1 : index - 1)));
      else if (e.key === "Enter" && activeIndexRef.current >= 0) {
        const choice = choicesRef.current[activeIndexRef.current];
        handled(() => {
          setMenuOpen(false);
          if (choice) applyFieldValue(field, choice.value);
        });
      } else if (e.key === "Tab") setMenuOpen(false);
    };
    update();
    const windows = [...new Set([window, fieldWindow].filter((win): win is Window & typeof globalThis => !!win))];
    windows.forEach((win) => {
      win.addEventListener("scroll", schedule, { capture: true, passive: true });
      win.addEventListener("resize", schedule, { passive: true });
    });
    fieldWindow?.addEventListener("keydown", onKeyDown, { capture: true });
    field.addEventListener("input", schedule);
    const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    resizeObserver?.observe(field);
    const timer = window.setInterval(schedule, REMEASURE_MS);
    return () => {
      windows.forEach((win) => {
        win.removeEventListener("scroll", schedule, { capture: true });
        win.removeEventListener("resize", schedule);
      });
      fieldWindow?.removeEventListener("keydown", onKeyDown, { capture: true });
      field.removeEventListener("input", schedule);
      resizeObserver?.disconnect();
      window.clearInterval(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [field]);

  // The menu's values are made when it opens, so the random ones shown are the ones filled in
  useEffect(() => {
    if (!menuOpen || !field) return;
    const previous =
      remembered && isRememberable(field) ? suggestionsFor(remembered, fieldKeyOf(field), fieldValueOf(field)) : [];
    const info = randomFieldOf(field);
    setActiveIndex(-1);
    setChoices([
      ...previous.map((value, index) => ({ key: `previous-${index}`, value })),
      ...randomValueKinds(info).map((kind) => ({ key: `random-${kind}`, value: randomValueOfKind(kind, info), kind })),
    ]);
  }, [menuOpen, field, remembered]);

  const items = useMemo<MenuProps["items"]>(() => {
    const previous = choices.filter((choice) => !choice.kind);
    const random = choices.filter((choice) => choice.kind);
    const toItem = (choice: MenuChoice) => ({ key: choice.key, label: <ChoiceLabel choice={choice} /> });
    return [
      ...(previous.length
        ? [{ type: "group" as const, key: "previous", label: "Previous values", children: previous.map(toItem) }]
        : []),
      { type: "group" as const, key: "random", label: "Random value", children: random.map(toItem) },
    ];
  }, [choices]);

  // Keep the item the arrows point at in sight in a long menu
  useEffect(() => {
    if (activeIndex < 0) return;
    shadowBody().querySelector(".ant-dropdown-menu-item-selected")?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const onOpenChange = (open: boolean) => setMenuOpen(open);

  const onMenuClick: MenuProps["onClick"] = ({ key }) => {
    const choice = choices.find((item) => item.key === key);
    setMenuOpen(false);
    if (field && choice) applyFieldValue(field, choice.value);
  };

  if (!field || !placement) return null;
  return (
    <Dropdown
      open={menuOpen}
      onOpenChange={onOpenChange}
      trigger={["click"]}
      placement="bottomRight"
      destroyOnHidden
      getPopupContainer={shadowBody}
      overlayStyle={{ zIndex: ZINDEX_LAUNCHER_CONTAINER - 1, width: MENU_WIDTH, maxWidth: `calc(100vw - 16px)` }}
      menu={{
        items,
        onClick: onMenuClick,
        // Shows the item the arrow keys point at with the selected tint
        selectable: true,
        selectedKeys: choices[activeIndex] ? [choices[activeIndex].key] : [],
        style: { maxHeight: 320, overflowY: "auto" },
      }}
      // Pressing the menu must not take the focus from the field: it would lose the caret and close
      popupRender={(menu) => <div onMouseDown={(e) => e.preventDefault()}>{menu}</div>}
    >
      <IconButton
        type="button"
        aria-label="Fill the field with a previous or random value"
        title="Previous or random value (Alt+Down)"
        aria-haspopup="menu"
        {...{ [FIELD_HELPER_ATTRIBUTE]: "" }}
        aria-expanded={menuOpen}
        style={{ left: placement.left, top: placement.top, width: placement.size, height: placement.size }}
        onMouseDown={(e) => e.preventDefault()}
      >
        <ThunderboltOutlined aria-hidden style={{ fontSize: Math.round(placement.size * 0.6) }} />
      </IconButton>
    </Dropdown>
  );
};
