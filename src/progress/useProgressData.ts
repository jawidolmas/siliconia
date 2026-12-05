import { useCallback, useEffect, useState } from "react";
import type { ProgressData, ProgressStore } from "./types";

/** Loads saved progress once, then again whenever `refresh` is called after a save. `null` while loading. */
export function useProgressData(store: ProgressStore): { data: ProgressData | null; refresh: () => Promise<void> } {
  const [data, setData] = useState<ProgressData | null>(null);
  const refresh = useCallback(async () => { setData(await store.load()); }, [store]);
  useEffect(() => {
    let live = true;
    store.load().then((d) => { if (live) setData(d); });
    return () => { live = false; };
  }, [store]);
  return { data, refresh };
}
