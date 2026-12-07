import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
/** True when the visitor asked their system for less motion. Every effect on the page stops or shows its final state. */
export const usePrefersReducedMotion = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);

/** True while the element is on screen. With `once`, it stays true after the first time. */
export function useInView<T extends Element>(ref: RefObject<T | null>, once = false, threshold = 0.2): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSeen(true); if (once) io.disconnect(); } else if (!once) setSeen(false);
    }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, once, threshold]);
  return seen;
}

/** A counter that goes up every `ms` while `active`, and also pauses while the browser tab is hidden. */
export function useTick(ms: number, active: boolean): number {
  const [tick, setTick] = useState(0);
  const hidden = useRef(false);
  useEffect(() => {
    const vis = () => { hidden.current = document.hidden; };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => { if (!hidden.current) setTick((t) => t + 1); }, ms);
    return () => window.clearInterval(id);
  }, [ms, active]);
  return tick;
}
