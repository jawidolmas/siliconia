import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { audit } from "../../test-utils/audit";
import { CpuIntro } from "./CpuIntro";
import { CpuLabCanvas } from "./CpuLabCanvas";
import { cpuEngine, SAMPLE } from "./engine";
import {
  INTRO_DURATION_MS,
  INTRO_STORAGE_KEY,
  isSkipKey,
  markIntroSeen,
  readIntroSeen,
  shouldAutoPlayIntro,
  shouldCutOnMotionChange,
  shouldSkipKeyEvent,
  type IntroStorage,
  type KeyTargetLike,
} from "./introState";

const noop = () => undefined;

describe("CPU 3D intro state rules", () => {
  it("auto-plays once per browser session when motion is allowed", () => {
    expect(shouldAutoPlayIntro({ reducedMotion: false, seen: false, isBrowser: true })).toBe(true);
    expect(shouldAutoPlayIntro({ reducedMotion: true, seen: false, isBrowser: true })).toBe(false);
    expect(shouldAutoPlayIntro({ reducedMotion: false, seen: true, isBrowser: true })).toBe(false);
    expect(shouldAutoPlayIntro({ reducedMotion: false, seen: false, isBrowser: false })).toBe(false);
  });

  it("persists the seen flag in storage and tolerates storage errors", () => {
    const map = new Map<string, string>();
    const store: IntroStorage = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => { map.set(k, v); },
    };
    expect(readIntroSeen(store)).toBe(false);
    markIntroSeen(store);
    expect(map.get(INTRO_STORAGE_KEY)).toBe("1");
    expect(readIntroSeen(store)).toBe(true);

    const broken: IntroStorage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(readIntroSeen(broken)).toBe(false);
    expect(() => markIntroSeen(broken)).not.toThrow();
    expect(readIntroSeen(null)).toBe(false);
  });

  it("skips on one key press while ignoring modifier keys and Tab", () => {
    for (const k of ["Escape", " ", "Enter", "a", "ArrowRight", "r"]) {
      expect(isSkipKey(k), k).toBe(true);
    }
    for (const k of ["Shift", "Control", "Alt", "Meta", "Tab", ""]) {
      expect(isSkipKey(k), k).toBe(false);
    }
  });

  it("keeps the intro duration short and bounded", () => {
    expect(INTRO_DURATION_MS).toBeGreaterThanOrEqual(2000);
    expect(INTRO_DURATION_MS).toBeLessThanOrEqual(5000);
  });

  it("does not close the intro when typing in the assembly editor or using other page controls", () => {
    const body: KeyTargetLike = { closest: () => null };
    const root: KeyTargetLike = { closest: () => null };
    const editorTextarea: KeyTargetLike = { closest: () => null };
    const stepButton: KeyTargetLike = { closest: () => null };
    const skipButton: KeyTargetLike = { closest: (sel) => (sel === ".cpu-intro" ? {} : null) };

    // Typing in the assembly editor or pressing Space/Enter on Step must not close the intro.
    expect(shouldSkipKeyEvent({ key: "a", target: editorTextarea }, body, root)).toBe(false);
    expect(shouldSkipKeyEvent({ key: " ", target: stepButton }, body, root)).toBe(false);
    expect(shouldSkipKeyEvent({ key: "Enter", target: stepButton }, body, root)).toBe(false);

    // Pressing a key with focus on the page itself or inside the intro skips it.
    expect(shouldSkipKeyEvent({ key: "Escape", target: body }, body, root)).toBe(true);
    expect(shouldSkipKeyEvent({ key: " ", target: root }, body, root)).toBe(true);
    expect(shouldSkipKeyEvent({ key: "Enter", target: skipButton }, body, root)).toBe(true);
    expect(shouldSkipKeyEvent({ key: "a", ctrlKey: true, target: body }, body, root)).toBe(false);
  });

  it("keeps the static illustration open on the first replay click under reduced motion", () => {
    // Reduced motion already on: never auto-plays, so seen stays false.
    expect(shouldAutoPlayIntro({ reducedMotion: true, seen: false, isBrowser: true })).toBe(false);

    // First replay click opens the intro while reducedMotion was already true -> must stay open.
    expect(shouldCutOnMotionChange({ wasReduced: true, reducedMotion: true, showIntro: true })).toBe(false);
    const staticHtml = renderToStaticMarkup(<CpuIntro onFinish={noop} reducedMotion={true} />);
    expect(staticHtml).toContain("cpu-intro-static");
    expect(staticHtml).toContain("Illustration");

    // If reduced motion turns on mid-intro (false -> true), cut immediately.
    expect(shouldCutOnMotionChange({ wasReduced: false, reducedMotion: true, showIntro: true })).toBe(true);
    expect(shouldCutOnMotionChange({ wasReduced: false, reducedMotion: true, showIntro: false })).toBe(false);
  });
});

describe("CpuIntro markup and accessibility", () => {
  it("is labelled as an illustration, shows structural blocks only, and passes a11y audit", () => {
    const html = renderToStaticMarkup(<CpuIntro onFinish={noop} reducedMotion={false} />);
    expect(audit(html)).toEqual([]);
    expect(html).toContain("Illustration");
    expect(html).toContain("not live CPU state");
    expect(html).toContain("Skip intro");
    expect(html).not.toContain("k-btn-primary");
    for (const block of ["PC", "Instruction", "Decoder and control", "Register file", "Immediate", "ALU", "Data", "WB"]) {
      expect(html).toContain(block);
    }
    // Never driven by invented hex PC addresses or fake register assignments.
    expect(html).not.toMatch(/0x[0-9a-fA-F]+/);
    expect(html).not.toContain("write x");
  });

  it("renders a static cutaway when reduced motion is enabled", () => {
    const html = renderToStaticMarkup(<CpuIntro onFinish={noop} reducedMotion={true} />);
    expect(audit(html)).toEqual([]);
    expect(html).toContain("cpu-intro-static");
    expect(html).toContain("Reduced motion is on");
    expect(html).toContain("Continue to 2D datapath");
  });
});

describe("CpuLabCanvas integration", () => {
  it("renders the live 2D datapath with a quiet replay trigger and passes a11y audit", () => {
    const state = cpuEngine.init({ source: SAMPLE, fault: "none" });
    const html = renderToStaticMarkup(<CpuLabCanvas state={state} />);
    expect(audit(html)).toEqual([]);
    expect(html).toContain("Single-cycle RISC-V datapath");
    expect(html).toContain("3D intro");
    expect(html).not.toContain("k-btn-primary");
  });
});
