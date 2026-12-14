import { useSyncExternalStore } from "react";

/** The width at which Setup and the Inspector sit beside the canvas. Narrower than this they are drawers over it. */
export const WIDE = "(min-width: 1200px)";
export const isWide = (): boolean => typeof window === "undefined" || !window.matchMedia || window.matchMedia(WIDE).matches;

/** True on a wide screen, and updates when the window is resized or the phone is turned. */
export function useWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const m = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(WIDE) : null;
      m?.addEventListener("change", notify);
      return () => m?.removeEventListener("change", notify);
    },
    isWide,
    () => true,
  );
}
