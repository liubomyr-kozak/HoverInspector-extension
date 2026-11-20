import { useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { toast } from "react-toastify";

/**
 * An on/off launcher setting in browser.storage.local, kept current across tabs; `value` is null while loading.
 * Only a stored `true` counts as on: missing or malformed values are off.
 */
export function useStoredFlag(key: string) {
  const [value, setValueState] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    browser.storage.local
      .get(key)
      .then((stored) => {
        if (active) setValueState(stored[key] === true);
      })
      .catch((error) => console.error(`Failed to read the ${key} setting`, error));

    const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === "local" && changes[key]) setValueState(changes[key].newValue === true);
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(onChanged);
    };
  }, [key]);

  const setValue = useCallback(
    (next: boolean) => {
      setValueState(next);
      browser.storage.local.set({ [key]: next }).catch((error) => {
        console.error(`Failed to save the ${key} setting`, error);
        setValueState(!next);
        toast.error("The setting was not saved. Try again.");
      });
    },
    [key],
  );

  return { value, setValue };
}
