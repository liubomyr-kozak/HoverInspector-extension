import { describe, expect, it } from "vitest";

import { appSettingsInitial, migrateAppSettings } from "@entrypoints/core/initialData/app";

describe("migrateAppSettings: window positions", () => {
  it("keeps the saved shared position and starts with no per-tool windows for older settings", () => {
    const saved = { ...appSettingsInitial, featurePopupPosition: { x: 200, y: 90, width: 500, height: 600 } };
    // Settings saved before windows were separate have no featurePopupPositions key
    const { featurePopupPositions: _omitted, ...older } = saved;

    const migrated = migrateAppSettings(older);

    expect(migrated.featurePopupPosition).toEqual(saved.featurePopupPosition);
    expect(migrated.featurePopupPositions).toEqual({});
  });

  it("keeps valid per-tool windows and drops damaged ones", () => {
    const picker = { x: 10, y: 20, width: 320, height: 300 };

    const migrated = migrateAppSettings({
      ...appSettingsInitial,
      featurePopupPositions: { picker, inspector: { x: 1 } },
    });

    expect(migrated.featurePopupPositions).toEqual({ picker });
  });
});
