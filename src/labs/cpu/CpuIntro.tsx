import { useEffect, type MouseEvent, type PointerEvent } from "react";
import { INTRO_DURATION_MS, isSkipKey } from "./introState";
import "./cpuIntro.css";

/** Cinematic 3D CSS/SVG illustration of the RISC-V CPU package and silicon die,
 *  followed by a cut to the live 2D datapath.
 *  Intentionally takes no CpuState: it is a static structural illustration, never driven by invented CPU state. */
export function CpuIntro({ onFinish, reducedMotion }: { onFinish: () => void; reducedMotion: boolean }) {
  useEffect(() => {
    if (reducedMotion) return;
    const id = window.setTimeout(onFinish, INTRO_DURATION_MS);
    return () => window.clearTimeout(id);
  }, [onFinish, reducedMotion]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isSkipKey(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      onFinish();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onFinish]);

  const stopPointer = (e: PointerEvent) => {
    e.stopPropagation();
  };

  const handleSkipClick = (e: MouseEvent) => {
    e.stopPropagation();
    onFinish();
  };

  return (
    <div
      className={reducedMotion ? "cpu-intro cpu-intro-static" : "cpu-intro"}
      role="region"
      aria-label="3D CPU architectural illustration"
      onPointerDown={stopPointer}
      onClick={handleSkipClick}
    >
      <div className="cpu-intro-head">
        <div className="cpu-intro-meta">
          <span className="cpu-intro-badge">Illustration</span>
          <p className="cpu-intro-note">Architectural overview — not live CPU state</p>
        </div>
        <button
          type="button"
          className="cpu-intro-skip"
          onClick={handleSkipClick}
        >
          {reducedMotion ? "Continue to 2D datapath" : "Skip intro"}
        </button>
      </div>

      <div className="cpu-intro-viewport">
        <div className="cpu-intro-rig">
          <div className="cpu-layer-substrate" aria-hidden="true" />

          <div className="cpu-layer-die">
            <svg
              viewBox="0 0 760 330"
              role="img"
              aria-label="Illustrated 3D silicon die showing the eight single-cycle RISC-V datapath blocks"
              className="cpu-die-svg"
            >
              {/* Structural bus traces matching the 2D datapath layout (no simulated signal state) */}
              <path d="M80 145H110" className="cpu-die-trace" />
              <path d="M210 130L225 130L225 55L240 55" className="cpu-die-trace" />
              <path d="M210 160H240" className="cpu-die-trace" />
              <path d="M370 150H420" className="cpu-die-trace" />
              <path d="M370 200H420" className="cpu-die-trace" />
              <path d="M370 270H395V215H420" className="cpu-die-trace" />
              <path d="M510 175H540" className="cpu-die-trace" />
              <path d="M650 165H675" className="cpu-die-trace" />
              <path d="M465 230V300H705V200" className="cpu-die-trace" />
              <path d="M705 140V8H225V200H240" className="cpu-die-trace" />

              {/* Structural architectural blocks only — no fabricated values */}
              <rect x="10" y="120" width="70" height="50" rx="4" className="cpu-die-block" />
              <text x="45" y="149" className="cpu-die-label" textAnchor="middle">PC</text>

              <rect x="110" y="100" width="100" height="90" rx="4" className="cpu-die-block" />
              <text x="160" y="140" className="cpu-die-label" textAnchor="middle">Instruction</text>
              <text x="160" y="156" className="cpu-die-label" textAnchor="middle">memory</text>

              <rect x="240" y="14" width="230" height="80" rx="4" className="cpu-die-block cpu-die-block-accent" />
              <text x="355" y="50" className="cpu-die-label" textAnchor="middle">Decoder and control</text>
              <text x="355" y="68" className="cpu-die-sub" textAnchor="middle">RV32I single-cycle</text>

              <rect x="240" y="120" width="130" height="110" rx="4" className="cpu-die-block" />
              <text x="305" y="172" className="cpu-die-label" textAnchor="middle">Register file</text>
              <text x="305" y="190" className="cpu-die-sub" textAnchor="middle">x0 – x31</text>

              <rect x="240" y="250" width="130" height="40" rx="4" className="cpu-die-block" />
              <text x="305" y="274" className="cpu-die-label" textAnchor="middle">Immediate</text>

              <rect x="420" y="130" width="90" height="100" rx="4" className="cpu-die-block cpu-die-block-accent" />
              <text x="465" y="184" className="cpu-die-label" textAnchor="middle">ALU</text>

              <rect x="540" y="110" width="110" height="110" rx="4" className="cpu-die-block" />
              <text x="595" y="160" className="cpu-die-label" textAnchor="middle">Data</text>
              <text x="595" y="176" className="cpu-die-label" textAnchor="middle">memory</text>

              <rect x="675" y="140" width="50" height="60" rx="4" className="cpu-die-block" />
              <text x="700" y="174" className="cpu-die-label" textAnchor="middle">WB</text>
            </svg>
          </div>

          <div className="cpu-layer-lid" aria-hidden="true">
            <div className="cpu-lid-top">
              <span className="cpu-lid-pin1">▲ Pin 1</span>
              <span className="cpu-lid-spec">Illustration</span>
            </div>
            <div>
              <div className="cpu-lid-chip">Siliconia RV32I</div>
              <div className="cpu-lid-spec">Single-cycle datapath</div>
            </div>
          </div>
        </div>
      </div>

      <div className="cpu-intro-foot">
        <div className="cpu-intro-track" aria-hidden="true">
          <div className="cpu-intro-progress" />
        </div>
        <p className="cpu-intro-hint">
          {reducedMotion
            ? "Reduced motion is on. Press any key or click anywhere to view the 2D datapath."
            : "Press any key or click anywhere to skip to the 2D datapath."}
        </p>
      </div>
    </div>
  );
}
