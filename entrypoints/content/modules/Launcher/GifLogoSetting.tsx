import React, { useId } from "react";
import { Switch } from "antd";
import { IconBadgeOff } from "@tabler/icons-react";

import { useHideGifLogo } from "./useHideGifLogo";

/** Extension-wide setting in the launcher menu: leaves the Hover Inspector logo off recorded GIFs and agent screenshots */
export const GifLogoSetting: React.FC = () => {
  const { hidden, setHidden } = useHideGifLogo();
  const labelId = useId();
  const hintId = useId();

  return (
    <div className="px-1 py-1">
      <div className="flex items-center gap-2">
        <IconBadgeOff size={16} className="flex-none text-gray-600" aria-hidden="true" />
        <span id={labelId} className="flex-1 text-sm font-medium text-gray-800">
          Hide logo on GIFs and screenshots
        </span>
        <Switch
          size="small"
          checked={hidden === true}
          loading={hidden === null}
          disabled={hidden === null}
          onChange={setHidden}
          aria-labelledby={labelId}
          aria-describedby={hintId}
        />
      </div>
      <p id={hintId} className="m-0 mt-0.5 pl-6 text-xs leading-snug text-gray-600">
        Leaves the logo out of the bottom-right corner of recorded GIFs and AI agent screenshots.
      </p>
    </div>
  );
};
