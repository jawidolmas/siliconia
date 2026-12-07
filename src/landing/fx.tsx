import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefersReducedMotion, useInView, useTick } from "./motion";
import { bootLength, scramble, typedLines, typedText } from "./fxmath";

/** A terminal prompt that types, holds and erases a list of commands, with a blinking block cursor. */
export function Prompt({ phrases }: { phrases: string[] }) {
  const reduced = usePrefersReducedMotion();
  const tick = useTick(55, !reduced);
  const text = reduced ? phrases[0] : typedText(phrases, tick);
  return (
    <p className="ld-prompt" aria-label={`Example command: ${phrases[0]}`}>
      <span aria-hidden="true"><i>$</i> {text}<b className="ld-caret" /></span>
    </p>
  );
}

/** Text that glitches for a moment every few seconds and when pointed at. The real text is never changed. */
export function Glitch({ text }: { text: string }) {
  const reduced = usePrefersReducedMotion();
  const [on, setOn] = useState(false);
  const timers = useRef<number[]>([]);
  const burst = () => {
    setOn(true);
    timers.current.push(window.setTimeout(() => setOn(false), 420));
  };
  useEffect(() => {
    if (reduced) return;
    let alive = true;
    const loop = () => {
      timers.current.push(window.setTimeout(() => { if (!alive) return; burst(); loop(); }, 4200 + Math.random() * 3800));
    };
    loop();
    const t = timers.current;
    return () => { alive = false; t.forEach(clearTimeout); t.length = 0; };
  }, [reduced]);
  return <span className={on ? "ld-glitch on" : "ld-glitch"} data-text={text} onPointerEnter={reduced ? undefined : burst}>{text}</span>;
}

/** A heading that decodes from hex digits into its real text the first time it scrolls into view. */
export function Decode({ text }: { text: string }) {
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, true, 0.6);
  const [p, setP] = useState(1);
  useEffect(() => {
    if (!seen || reduced) return;
    let raf = 0;
    const start = performance.now();
    const run = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setP(t);
      if (t < 1) raf = requestAnimationFrame(run);
    };
    setP(0);
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [seen, reduced]);
  const shown = p >= 1 ? text : scramble(text, p, Math.floor(p * 18));
  return (
    <span ref={ref} className="ld-decode">
      <span className={p >= 1 ? "" : "ld-hold"}>{text}</span>
      {p < 1 && <span className="ld-over" aria-hidden="true">{shown}</span>}
    </span>
  );
}

/** Fades and lifts its content in once, when it first comes into view. */
export function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, true, 0.12);
  return <div ref={ref} className={`ld-rev ${seen ? "in" : ""} ${className}`}>{children}</div>;
}

/** Boot messages that type out one after the other when the block comes into view. */
export function BootLog({ lines }: { lines: string[] }) {
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLPreElement>(null);
  const seen = useInView(ref, true, 0.5);
  const tick = useTick(22, seen && !reduced);
  const total = bootLength(lines);
  const shown = reduced ? lines : typedLines(lines, Math.min(tick, total));
  return (
    <pre ref={ref} className="ld-boot" aria-label={lines.join(". ")}>
      <span aria-hidden="true">
        {shown.map((l, i) => <span key={i} className="ld-boot-line">{l}{i === shown.length - 1 && <b className="ld-caret" />}</span>)}
      </span>
    </pre>
  );
}
