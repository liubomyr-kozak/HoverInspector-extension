import React from "react";
import { browser } from "wxt/browser";

/** When this build was made, from the build id (a timestamp); null where there is none (the standalone page) */
function buildTime(): string | null {
  const id = typeof __HI_BUILD_ID__ === "string" ? Number(__HI_BUILD_ID__) : NaN;
  if (!Number.isFinite(id)) return null;
  return new Date(id).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * The installed version at the end of the settings, so the user can tell which build is running. The build time
 * shows that an extension loaded from a folder picked up the latest `yarn build` (background/devReload.ts).
 */
export const ExtensionVersion: React.FC = () => {
  const version = typeof browser?.runtime?.getManifest === "function" ? browser.runtime.getManifest().version : null;
  if (!version) return null;
  const built = buildTime();
  return (
    <p className="m-0 px-1 pt-2 text-xs text-gray-500">
      Version {version}
      {built ? ` · built ${built}` : ""}
    </p>
  );
};
