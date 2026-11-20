import { useState } from "react";
import { ActionGroup } from "../types";

/**
 * Which groups show their steps. Every group starts closed and stays closed until the user opens it; any
 * number of groups can be open at once. Nothing opens or closes by itself, not even while a group runs.
 */
export function useGroupExpansion(): { expandedIds: ReadonlySet<string>; toggle: (group: ActionGroup) => void } {
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());

  const toggle = (group: ActionGroup) =>
    setExpandedIds((current) => {
      const next = new Set(current);
      if (!next.delete(group.id)) next.add(group.id);
      return next;
    });

  return { expandedIds, toggle };
}
