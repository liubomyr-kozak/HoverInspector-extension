import { describe, expect, it } from "vitest";

import reducer, { closeLauncherActiveIcon, setFeaturePopupPosition } from "@entrypoints/content/store/app/app.slice";
import { appSettingsInitial } from "@entrypoints/core/initialData/app";

const withIcons = (activeIcons: string[]) => ({
  ...appSettingsInitial,
  launcher: { ...appSettingsInitial.launcher, activeIcons },
});

describe("closeLauncherActiveIcon", () => {
  it("closes only the given window", () => {
    const state = reducer(withIcons(["inspector", "picker"]), closeLauncherActiveIcon("picker"));
    expect(state.launcher.activeIcons).toEqual(["inspector"]);
  });

  it("does nothing for a window that is not open", () => {
    const state = reducer(withIcons(["inspector"]), closeLauncherActiveIcon("picker"));
    expect(state.launcher.activeIcons).toEqual(["inspector"]);
  });
});

describe("setFeaturePopupPosition", () => {
  const moved = { x: 300, y: 100, width: 360, height: 420 };

  it("saves the window under its tool and keeps the other windows", () => {
    const first = reducer(appSettingsInitial, setFeaturePopupPosition({ id: "inspector", position: moved }));
    const second = reducer(first, setFeaturePopupPosition({ id: "picker", position: { ...moved, x: 700 } }));

    expect(second.featurePopupPositions.inspector).toEqual(moved);
    expect(second.featurePopupPositions.picker).toEqual({ ...moved, x: 700 });
  });

  it("makes the moved window the shared fallback for tools without an entry", () => {
    const state = reducer(appSettingsInitial, setFeaturePopupPosition({ id: "picker", position: moved }));
    expect(state.featurePopupPosition).toEqual(moved);
  });

  it("without an id updates only the shared fallback", () => {
    const state = reducer(appSettingsInitial, setFeaturePopupPosition({ position: moved }));
    expect(state.featurePopupPosition).toEqual(moved);
    expect(state.featurePopupPositions).toEqual({});
  });
});
