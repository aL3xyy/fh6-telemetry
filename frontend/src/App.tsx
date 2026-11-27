import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ease, hud, onFrame, sim, type Mode } from "./sim/engine";
import { connectBridge } from "./sim/telemetry";
import { Dial } from "./components/Dial";
import { RevWedge } from "./components/RevWedge";
import { Readouts } from "./components/Readouts";
import { Telltales } from "./components/Telltales";
import { GMeter, Inputs, RaceLap, RacePower, RaceTyres, StreetInfo } from "./components/Info";

type Phase = "intro" | "ignite" | "sweep" | "ready";

// start-up timeline (ms)
const T_IGNITE = 1900;
const T_SWEEP = T_IGNITE + 1000;
const SWEEP_UP = 1150;
const SWEEP_HOLD = 220;
const SWEEP_DOWN = 1350;
const T_READY = T_SWEEP + SWEEP_UP + SWEEP_HOLD + SWEEP_DOWN;

const STAGE_W = 1600;
const STAGE_H = 600;
const silk = [0.22, 1, 0.36, 1] as const;

function sweepAt(ms: number) {
  if (ms < SWEEP_UP) return ease.inOutCubic(ms / SWEEP_UP);
  if (ms < SWEEP_UP + SWEEP_HOLD) return 1;
  const t = (ms - SWEEP_UP - SWEEP_HOLD) / SWEEP_DOWN;
  return t >= 1 ? 0 : 1 - ease.inOutQuart(t);
}

// Intro: each word slams in hard from oversize, then the line streaks off
// to the right as the gauges light up.
const slam = [0.12, 0.9, 0.2, 1] as const;
function ReadyToRace() {
  const words = ["Ready", "to", "race"];
  return (
    <motion.div
      className="intro"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, x: 220, scaleX: 1.35, filter: "blur(14px)", transition: { duration: 0.55, ease: [0.6, 0, 0.9, 0.4] } }}
    >
      <h1 aria-label="Ready to race">
        {words.map((w, i) => (
          <motion.span
            key={w}
            aria-hidden="true"
            className={`intro-word${i === 1 ? " small" : ""}`}
            initial={{ opacity: 0, scale: 2.4, x: -60, filter: "blur(18px)" }}
            animate={{ opacity: 1, scale: 1, x: 0, filter: "blur(0px)" }}
            transition={{ delay: 0.15 + i * 0.22, duration: 0.42, ease: slam }}
          >
            {w}
          </motion.span>
        ))}
      </h1>
      <motion.i
        className="intro-rule"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ delay: 0.85, duration: 0.5, ease: slam }}
      />
    </motion.div>
  );
}

type Scale = { dialMax: number; redStart: number };

function StreetLayer({ lit, scale }: { lit: boolean; scale: Scale }) {
  return (
    <motion.div className="layer street-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.5 } }}>
      {(["rpm", "speed"] as const).map((k) => (
        <motion.div
          key={k}
          className={`dial-wrap dial-wrap-${k}${lit ? " lit" : ""}`}
          initial={{ opacity: 0, scale: 0.88, x: k === "rpm" ? -70 : 70, filter: "blur(10px)" }}
          animate={lit ? { opacity: 1, scale: 1, x: 0, filter: "blur(0px)" } : {}}
          exit={{ opacity: 0, scale: 0.9, x: k === "rpm" ? -90 : 90, filter: "blur(12px)" }}
          transition={{ duration: 0.95, ease: silk }}
        >
          <Dial kind={k} id={`d-${k}`} rpmMax={scale.dialMax} redStart={scale.redStart} />
        </motion.div>
      ))}
      <motion.div
        className="street-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: lit ? 1 : 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.8, delay: lit ? 0.3 : 0 }}
      >
        <StreetInfo />
      </motion.div>
    </motion.div>
  );
}

function Side({ lit, from, delay, children }: { lit: boolean; from: number; delay: number; children: ReactNode }) {
  return (
    <motion.div
      className="race-side"
      initial={{ opacity: 0, x: from }}
      animate={lit ? { opacity: 1, x: 0 } : {}}
      exit={{ opacity: 0, x: from }}
      transition={{ duration: 0.8, delay, ease: silk }}
    >
      {children}
    </motion.div>
  );
}

function RaceLayer({ lit, scale }: { lit: boolean; scale: Scale }) {
  return (
    <motion.div className="layer race-layer" exit={{ opacity: 0, transition: { duration: 0.45 } }}>
      <motion.div
        className="wedge-wrap"
        initial={{ clipPath: "inset(0% 100% 0% 0%)", opacity: 0.4 }}
        animate={lit ? { clipPath: "inset(0% 0% 0% 0%)", opacity: 1 } : {}}
        exit={{ clipPath: "inset(0% 0% 0% 100%)" }}
        transition={{ duration: 0.85, ease: silk }}
      >
        <RevWedge rpmMax={scale.dialMax} redStart={scale.redStart} />
      </motion.div>
      <Side lit={lit} from={-40} delay={0.2}>
        <RaceLap />
      </Side>
      <Side lit={lit} from={-40} delay={0.32}>
        <RacePower />
      </Side>
      <Side lit={lit} from={40} delay={0.2}>
        <RaceTyres />
      </Side>
      <Side lit={lit} from={40} delay={0.32}>
        <GMeter />
      </Side>
      <motion.div className="race-side" initial={{ opacity: 0 }} animate={{ opacity: lit ? 1 : 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.8, delay: 0.45 }}>
        <Inputs />
      </motion.div>
    </motion.div>
  );
}

function useStageScale() {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setScale(Math.min(width / STAGE_W, height / STAGE_H));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, scale };
}

function Pedal({ kind }: { kind: "brake" | "throttle" }) {
  const set = (on: boolean) => {
    if (kind === "brake") sim.padBrake = on;
    else sim.padThrottle = on;
  };
  return (
    <button
      type="button"
      className={`pedal pedal-${kind}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="pedal-grip" aria-hidden="true" />
      {kind === "brake" ? "Brake" : "Throttle"}
    </button>
  );
}

const TT_PLACE: Record<Mode, { x: number; y: number; scale: number }> = {
  street: { x: 800, y: 432, scale: 1 },
  race: { x: 1092, y: 30, scale: 0.82 },
};

export default function App() {
  const [mode, setModeState] = useState<Mode>("street");
  const [phase, setPhase] = useState<Phase>("intro");
  const [bootId, setBootId] = useState(0);
  const [bulb, setBulb] = useState(false);
  const [status, setStatus] = useState({ demo: false, live: false });
  const [rpmScale, setRpmScale] = useState<Scale>({ dialMax: hud.dialMax, redStart: hud.redStart });
  const stageRef = useRef<HTMLDivElement>(null);
  const { ref: fitRef, scale } = useStageScale();

  const setMode = useCallback((m: Mode) => {
    if (!hud.ready) return;
    hud.mode = m;
    setModeState(m);
  }, []);

  useEffect(() => connectBridge(), []);

  // ---- start-up: "Ready to race", ignite, sweep, engine on
  useEffect(() => {
    sim.reset();
    hud.resetBoot();
    setPhase("intro");
    setBulb(false);
    const t0 = performance.now();
    const timers = [
      setTimeout(() => {
        setPhase("ignite");
        setBulb(true);
      }, T_IGNITE),
      setTimeout(() => setPhase("sweep"), T_SWEEP),
    ];
    // the sweep and the hand-off to live data share the frame clock,
    // so the needles always land exactly on zero before the engine fires
    let done = false;
    const off = onFrame((_, now) => {
      if (done) return;
      const ms = now - t0 - T_SWEEP;
      if (ms < 0) return;
      if (ms < T_READY - T_SWEEP) {
        hud.sweep = sweepAt(ms);
        return;
      }
      done = true;
      hud.sweep = null;
      hud.ready = true;
      sim.start();
      setPhase("ready");
      timers.push(setTimeout(() => setBulb(false), 700));
    });
    return () => {
      timers.forEach(clearTimeout);
      off();
    };
  }, [bootId]);

  // ---- redline: one smoothed 0..1 value drives every red blend, written straight to CSS
  useEffect(() => {
    let last = -1;
    return onFrame(() => {
      const r = Math.round(hud.red * 1000) / 1000;
      if (r !== last) {
        stageRef.current?.style.setProperty("--red", String(r));
        last = r;
      }
    });
  }, []);

  // ---- slow UI state: demo/live badge and the car's rpm range
  useEffect(() => {
    const id = setInterval(() => {
      setStatus((s) => (s.demo === sim.demo && s.live === hud.live ? s : { demo: sim.demo, live: hud.live }));
      setRpmScale((s) => (s.dialMax === hud.dialMax && Math.abs(s.redStart - hud.redStart) < 50 ? s : { dialMax: hud.dialMax, redStart: hud.redStart }));
    }, 250);
    return () => clearInterval(id);
  }, []);

  // ---- keyboard
  useEffect(() => {
    const key = (down: boolean) => (e: KeyboardEvent) => {
      if (e.repeat && down) return;
      const k = e.key.toLowerCase();
      if (k === "w" || k === "arrowup") sim.keyThrottle = down;
      else if (k === "s" || k === "arrowdown" || k === " ") sim.keyBrake = down;
      else if (k === "a" || k === "arrowleft") sim.keyLeft = down;
      else if (k === "d" || k === "arrowright") sim.keyRight = down;
      else if (down && k === "m") setMode(hud.mode === "street" ? "race" : "street");
      else if (down && k === "r") setBootId((n) => n + 1);
      else return;
      e.preventDefault();
    };
    const kd = key(true);
    const ku = key(false);
    const blur = () => {
      sim.keyThrottle = sim.keyBrake = sim.keyLeft = sim.keyRight = sim.padBrake = sim.padThrottle = false;
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
    };
  }, [setMode]);

  const lit = phase !== "intro";
  const ready = phase === "ready";
  const tt = TT_PLACE[mode];

  return (
    <MotionConfig reducedMotion="user">
      <main className="app" data-mode={mode}>
        <div className="fit" ref={fitRef}>
          <div
            className="stage"
            ref={stageRef}
            data-mode={mode}
            data-phase={phase}
            style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
          >
            <div className="shake">
              <div className="glass-bloom" aria-hidden="true" />

              <AnimatePresence>
                {mode === "street" ? (
                  <StreetLayer key={`s${bootId}`} lit={lit} scale={rpmScale} />
                ) : (
                  <RaceLayer key={`r${bootId}`} lit={lit} scale={rpmScale} />
                )}
              </AnimatePresence>

              <motion.div className="persist" initial={false} animate={{ opacity: lit ? 1 : 0 }} transition={{ duration: 0.9, delay: lit ? 0.5 : 0 }}>
                <Readouts mode={mode} booting={!ready} />
                <motion.div className="anchor" initial={false} animate={{ x: tt.x, y: tt.y, scale: tt.scale }} transition={{ type: "spring", stiffness: 120, damping: 22 }}>
                  <div className="tt-center">
                    <Telltales bulbCheck={bulb} />
                  </div>
                </motion.div>
              </motion.div>

              <AnimatePresence>{phase === "intro" && <ReadyToRace key={`i${bootId}`} />}</AnimatePresence>

              {/* single pass of light across the glass when the mode changes */}
              <AnimatePresence initial={false}>
                <motion.div
                  key={mode}
                  className="sheen"
                  aria-hidden="true"
                  initial={{ x: -700, opacity: 0 }}
                  animate={{ x: 1900, opacity: [0, 1, 0] }}
                  transition={{ duration: 1.1, ease: [0.45, 0, 0.2, 1] }}
                />
              </AnimatePresence>

            </div>
            <div className="glass" aria-hidden="true" />
          </div>
        </div>

        <footer className={`controls${status.live ? " is-live" : ""}`}>
          {!status.live && <Pedal kind="brake" />}

          <div className="controls-mid">
            <div className="mode-switch" role="radiogroup" aria-label="Drive mode">
              {(["street", "race"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  disabled={!ready}
                  onClick={() => setMode(m)}
                  className={mode === m ? "on" : undefined}
                >
                  {mode === m && <motion.span layoutId="thumb" className="thumb" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
                  <span className="label">{m === "street" ? "Street" : "Race"}</span>
                </button>
              ))}
            </div>
            <p className="hint" aria-live="polite">
              <span className={`source${status.live ? " live" : ""}`}>{status.live ? "Live from game" : "Simulator"}</span>
              {!ready ? (
                "Starting up"
              ) : status.live ? (
                <>
                  <kbd>M</kbd> switch mode
                </>
              ) : status.demo ? (
                <>
                  Demo drive. Hold <kbd>W</kbd> to take over.
                </>
              ) : (
                <>
                  <kbd>W</kbd> <kbd>S</kbd> drive, <kbd>A</kbd> <kbd>D</kbd> steer, <kbd>M</kbd> mode
                </>
              )}
            </p>
            <button type="button" className="replay" onClick={() => setBootId((n) => n + 1)}>
              Replay start-up
            </button>
          </div>

          {!status.live && <Pedal kind="throttle" />}
        </footer>
      </main>
    </MotionConfig>
  );
}
