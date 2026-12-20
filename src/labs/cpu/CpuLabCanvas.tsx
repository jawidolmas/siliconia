import { useCallback, useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "../../landing/motion";
import { Button } from "../../ui-kit/Button";
import { CpuCanvas } from "./CpuCanvas";
import { CpuIntro } from "./CpuIntro";
import type { CpuState } from "./engine";
import { markIntroSeen, readIntroSeen, shouldAutoPlayIntro, shouldCutOnMotionChange } from "./introState";
import "./cpuIntro.css";

/** CPU lab canvas wrapper: plays the optional 3D architectural intro once per session
 *  (unless reduced motion is enabled), then cuts cleanly to the live 2D datapath. */
export function CpuLabCanvas({ state }: { state: CpuState }) {
  const reducedMotion = usePrefersReducedMotion();
  const [showIntro, setShowIntro] = useState<boolean>(() =>
    shouldAutoPlayIntro({
      reducedMotion: typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      seen: readIntroSeen(),
      isBrowser: typeof window !== "undefined",
    }),
  );
  const [justCut, setJustCut] = useState(false);

  const finishIntro = useCallback(() => {
    markIntroSeen();
    setShowIntro(false);
    setJustCut(true);
  }, []);

  // If the visitor turns reduced motion on while the intro is open, cut immediately.
  // Do not cut when reduced motion was already on before a manual replay click.
  const wasReduced = useRef(reducedMotion);
  useEffect(() => {
    if (shouldCutOnMotionChange({ wasReduced: wasReduced.current, reducedMotion, showIntro })) {
      finishIntro();
    }
    wasReduced.current = reducedMotion;
  }, [reducedMotion, showIntro, finishIntro]);

  const replayIntro = () => {
    setJustCut(false);
    setShowIntro(true);
  };

  return (
    <div className={justCut ? "cpu-stage cpu-stage-cut" : "cpu-stage"}>
      <CpuCanvas state={state} />
      {showIntro ? (
        <CpuIntro onFinish={finishIntro} reducedMotion={reducedMotion} />
      ) : (
        <div className="cpu-replay-bar" onPointerDown={(e) => e.stopPropagation()}>
          <Button variant="quiet" onClick={replayIntro} title="Replay 3D CPU illustration">
            3D intro
          </Button>
        </div>
      )}
    </div>
  );
}
