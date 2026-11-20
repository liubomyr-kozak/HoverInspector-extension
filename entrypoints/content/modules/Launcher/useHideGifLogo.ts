import { HIDE_GIF_LOGO_KEY } from "@entrypoints/core/constants/gifRecording";

import { useStoredFlag } from "./useStoredFlag";

/** The "Hide logo on GIFs and screenshots" setting, kept current across tabs; `hidden` is null while loading */
export function useHideGifLogo() {
  const { value, setValue } = useStoredFlag(HIDE_GIF_LOGO_KEY);
  return { hidden: value, setHidden: setValue };
}
