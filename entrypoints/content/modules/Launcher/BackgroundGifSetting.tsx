import React, { useId } from "react";
import { Switch } from "antd";
import { IconLayersSubtract } from "@tabler/icons-react";
import { browser } from "wxt/browser";

import { BACKGROUND_GIF_KEY } from "@entrypoints/core/constants/gifRecording";

import { useStoredFlag } from "./useStoredFlag";

/**
 * Only Chromium builds carry the debugger permission (Firefox and Safari have no chrome.debugger). The standalone
 * page has no manifest, so the setting is hidden there too.
 */
const hasDebuggerPermission = () => browser.runtime.getManifest?.()?.permissions?.includes("debugger") === true;

/**
 * Extension-wide setting in the launcher menu: GIF recordings and AI agent screenshots work while the tab is in the
 * background. Off by default, because the browser shows a "started debugging" bar while a recording uses it.
 */
export const BackgroundGifSetting: React.FC = () => {
  const { value, setValue } = useStoredFlag(BACKGROUND_GIF_KEY);
  const labelId = useId();
  const hintId = useId();

  if (!hasDebuggerPermission()) return null;

  return (
    <div className="px-1 py-1">
      <div className="flex items-center gap-2">
        <IconLayersSubtract size={16} className="flex-none text-gray-600" aria-hidden="true" />
        <span id={labelId} className="flex-1 text-sm font-medium text-gray-800">
          Record GIFs in background tabs
        </span>
        <Switch
          size="small"
          checked={value === true}
          loading={value === null}
          disabled={value === null}
          onChange={setValue}
          aria-labelledby={labelId}
          aria-describedby={hintId}
        />
      </div>
      <p id={hintId} className="m-0 mt-0.5 pl-6 text-xs leading-snug text-gray-600">
        Frames keep coming while you use another tab or window. The browser shows a “started debugging” bar during
        a recording.
      </p>
    </div>
  );
};
