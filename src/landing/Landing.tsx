import { CATALOG } from "../challenges/catalog";
import { LESSONS } from "../lessons";
import { DEFAULT_CONFIG } from "../labs/cache/cacheEngine";
import { CacheIcon, CpuIcon, Mark, RamIcon } from "./icons";
import { BootLog, Decode, Glitch, Prompt, Reveal } from "./fx";
import { CacheMachine, CpuMachine, RamMachine } from "./Live";
import "./landing.css";

const LABS = [
  { title: "CPU", Icon: CpuIcon, text: "A single-cycle RISC-V processor. Write assembly, run it one instruction at a time and watch the datapath and the control signals. Inject a fault and practise finding it." },
  { title: "Cache", Icon: CacheIcon, text: "Change capacity, block size, ways and the replacement policy. Replay an access pattern and see every hit, every miss, and why it missed." },
  { title: "RAM", Icon: RamIcon, text: "Send addresses to a 16-word memory, watch the decoder raise a word line, and compare SRAM with DRAM, where rows that are not refreshed lose their data." },
];

const PROMPTS = ["siliconia run cpu --step", "siliconia replay cache --ways 2", "siliconia read ram 0x3", "siliconia solve --hidden-cases"];

const BOOT = [
  "[  ok  ] cpu     RV32I, single cycle",
  "[  ok  ] ram     16 words x 8 bits",
  `[  ok  ] cache   ${DEFAULT_CONFIG.size} B, ${DEFAULT_CONFIG.block} B blocks, ${DEFAULT_CONFIG.policy.toUpperCase()}`,
  "[ wait ] you     press enter",
];

const scrollTo = (id: string) => {
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
};

/** The page people see first. It explains Siliconia and has one way in: the lab. */
export function Landing({ onEnter }: { onEnter: () => void }) {
  return (
    <div className="ld">
      <header className="ld-nav">
        <div className="ld-nav-in">
          <span className="ld-word"><Mark />Siliconia</span>
          <nav aria-label="On this page">
            <button onClick={() => scrollTo("live")}>Live</button>
            <button onClick={() => scrollTo("how")}>How it works</button>
            <button onClick={() => scrollTo("labs")}>Labs</button>
            <button onClick={() => scrollTo("topics")}>Topics</button>
          </nav>
          <button className="ld-pill ld-pill-sm" onClick={onEnter}>Open the lab</button>
        </div>
      </header>

      <main className="ld-main">
        <section className="ld-hero">
          <Prompt phrases={PROMPTS} />
          <h1>Learn how computers <Glitch text="really" /> work.</h1>
          <p className="ld-lede">
            Siliconia is an interactive lab for hardware. Step through a RISC-V CPU, change a cache and watch what happens,
            then prove it with challenges that the simulator checks.
          </p>
          <div className="ld-actions">
            <button className="ld-pill" onClick={onEnter}>Enter Siliconia Lab</button>
            <button className="ld-pill ld-pill-quiet" onClick={() => scrollTo("live")}>Watch it run</button>
          </div>
        </section>

        <section id="live" className="ld-live" aria-label="The simulators, running">
          <div className="ld-live-head">
            <span><i className="ld-led" aria-hidden="true" />Running now</span>
            <p>The lab&apos;s own simulators, replaying a short program. Nothing here is a recording or a mock-up.</p>
          </div>
          <div className="ld-machines">
            <CpuMachine />
            <RamMachine />
            <CacheMachine />
          </div>
          <p className="ld-live-note">
            Left to right: a loop that adds 3, 2 and 1 and stores the sum; a DRAM that forgets a row it does not refresh;
            and the same six reads on a direct-mapped cache, then on a 2-way cache.
          </p>
        </section>

        <section className="ld-facts" aria-label="What is inside">
          <div><b>3</b><span>labs</span></div>
          <div><b>{LESSONS.length}</b><span>lessons</span></div>
          <div><b>{CATALOG.length}</b><span>challenges</span></div>
        </section>

        <section id="how" className="ld-section">
          <Reveal>
            <h2><Decode text="Learn it. Try it. Prove it." /></h2>
            <div className="ld-cols">
              <div>
                <h3>Lessons</h3>
                <p>Short lessons, from binary numbers to cache design. A lesson counts as done when you pass its challenges, not when you reach the end of the page.</p>
              </div>
              <div>
                <h3>Labs</h3>
                <p>Hardware models that run in your browser. Step through one instruction at a time, replay a run, and change a setting to see what it does.</p>
              </div>
              <div>
                <h3>Challenges</h3>
                <p>Predict a result, find the bug in a faulty CPU, or design a cache to meet a goal. Some cases are hidden, so a lucky guess does not pass.</p>
              </div>
            </div>
          </Reveal>
        </section>

        <section id="labs" className="ld-section">
          <Reveal>
            <h2><Decode text="Hardware you can open up." /></h2>
            <ul className="ld-labs">
              {LABS.map(({ title, Icon, text }) => (
                <li key={title}>
                  <span className="ld-lab-icon"><Icon /></span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        <section id="topics" className="ld-section">
          <Reveal>
            <h2><Decode text="What you will cover." /></h2>
            <ol className="ld-topics">
              {LESSONS.map((l, i) => (
                <li key={l.id}><span>{String(i + 1).padStart(2, "0")}</span>{l.title}</li>
              ))}
            </ol>
          </Reveal>
        </section>

        <section className="ld-end">
          <BootLog lines={BOOT} />
          <h2><Decode text="Ready when you are." /></h2>
          <p>No account. Your progress stays in this browser.</p>
          <button className="ld-pill" onClick={onEnter}>Enter Siliconia Lab</button>
        </section>
      </main>

      <footer className="ld-foot">Siliconia. Nothing you do here is sent anywhere.</footer>
    </div>
  );
}