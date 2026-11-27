import { useEffect, useRef } from "react";
import { onFrame, hud, fToC } from "../sim/engine";
import { T, WHEELS, wheel, type Wheel } from "../sim/telemetry";

// ---------------------------------------------------------------------------
// Slow values (text) refresh at 10 Hz through a tiny binder.
// Keys ending in ":w" set a horizontal bar (0..1), ":h" a vertical one.
// ---------------------------------------------------------------------------
type Getter = () => string | number;

function useBind(getters: Record<string, Getter>, hz = 10) {
  const refs = useRef<Record<string, HTMLElement | SVGElement | null>>({});
  const g = useRef(getters);
  g.current = getters;
  useEffect(() => {
    let acc = 1;
    const last: Record<string, string | number> = {};
    return onFrame((dt) => {
      acc += dt;
      if (acc < 1 / hz) return;
      acc = 0;
      for (const [k, fn] of Object.entries(g.current)) {
        const v = fn();
        const el = refs.current[k];
        if (!el || last[k] === v) continue;
        last[k] = v;
        if (k.endsWith(":w")) el.style.transform = `scaleX(${v})`;
        else if (k.endsWith(":h")) el.style.transform = `scaleY(${v})`;
        else if (k.endsWith(":c")) el.style.setProperty("--c", String(v));
        else if (k.endsWith(":cls")) el.setAttribute("data-state", String(v));
        else el.textContent = String(v);
      }
    });
  }, [hz]);
  return (k: string) => (el: HTMLElement | SVGElement | null) => {
    refs.current[k] = el;
  };
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const clock = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function lapTime(s: number) {
  if (!(s > 0)) return "-:--.---";
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(3).padStart(6, "0")}`;
}

// ---------------------------------------------------------------------------
// Street
// ---------------------------------------------------------------------------
export function StreetInfo() {
  const bind = useBind({ clock });
  return <div className="s-clock" ref={bind("clock")} />;
}

// ---------------------------------------------------------------------------
// Race: lap & position
// ---------------------------------------------------------------------------
export function RaceLap() {
  const bind = useBind(
    {
      pos: () => (T.RacePosition > 0 ? `P${T.RacePosition}` : "P-"),
      lap: () => (T.LapNumber > 0 ? `Lap ${T.LapNumber}` : "Free roam"),
      cur: () => lapTime(T.CurrentLap),
      delta: () => (hud.delta === null ? "--.---" : `${hud.delta > 0 ? "+" : "−"}${Math.abs(hud.delta).toFixed(3)}`),
      "delta:cls": () => (hud.delta === null ? "none" : hud.delta > 0 ? "slower" : "faster"),
      last: () => lapTime(T.LastLap),
      best: () => lapTime(T.BestLap),
    },
    20,
  );
  return (
    <div className="r-panel r-lap">
      <div className="r-pos">
        <span className="pos" ref={bind("pos")} />
        <span className="lapn" ref={bind("lap")} />
      </div>
      <div className="r-cur" ref={bind("cur")} />
      <div className="r-delta" ref={bind("delta:cls")}>
        <span ref={bind("delta")} />
        <small>to best</small>
      </div>
      <div className="r-pair">
        <div>
          <span className="r-k">Last</span>
          <span className="r-t" ref={bind("last")} />
        </div>
        <div>
          <span className="r-k">Best</span>
          <span className="r-t" ref={bind("best")} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Race: power, torque, boost, fuel
// ---------------------------------------------------------------------------
const BOOST_MIN = -15;
const BOOST_MAX = 30;
export function RacePower() {
  const bind = useBind({
    kw: () => String(Math.max(0, Math.round(T.Power / 1000))),
    hp: () => String(Math.max(0, Math.round(T.Power / 745.7))),
    nm: () => String(Math.max(0, Math.round(T.Torque))),
    boost: () => T.Boost.toFixed(1),
    // boost bar is drawn from the zero line, so it shows vacuum and pressure
    "boost:w": () => (clamp((T.Boost - BOOST_MIN) / (BOOST_MAX - BOOST_MIN))).toFixed(3),
  });
  const clutch = useRef<HTMLElement>(null);
  useEffect(
    () =>
      onFrame(() => {
        if (clutch.current) clutch.current.style.transform = `scaleX(${(T.Clutch / 255).toFixed(3)})`;
      }),
    [],
  );
  const zero = (-BOOST_MIN / (BOOST_MAX - BOOST_MIN)) * 100;
  return (
    <div className="r-panel r-power">
      <div className="r-twin">
        <div>
          <span className="r-k">Power</span>
          <span className="r-v">
            <span ref={bind("kw")} />
            <small>kW</small>
          </span>
          <span className="r-sub">
            <span ref={bind("hp")} /> hp
          </span>
        </div>
        <div>
          <span className="r-k">Torque</span>
          <span className="r-v">
            <span ref={bind("nm")} />
            <small>Nm</small>
          </span>
        </div>
      </div>
      <div className="r-meter">
        <span className="r-k">Boost</span>
        <span className="r-m">
          <span ref={bind("boost")} /> psi
        </span>
        <i className="bar boost" style={{ ["--zero" as string]: `${zero}%` }}>
          <b ref={bind("boost:w")} />
        </i>
      </div>
      <div className="r-meter">
        <span className="r-k">Clutch</span>
        <i className="bar clutch">
          <b ref={clutch} />
        </i>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Race: tyres (temperature, slip, suspension) on a plan view of the car
// ---------------------------------------------------------------------------
// temperature → hue: cold blue, working green, hot amber, overheating red
function tempColor(c: number) {
  const stops: [number, number][] = [
    [40, 212],
    [70, 150],
    [95, 135],
    [108, 42],
    [122, 4],
  ];
  if (c <= stops[0][0]) return `hsl(${stops[0][1]} 85% 62%)`;
  for (let i = 1; i < stops.length; i++) {
    if (c <= stops[i][0]) {
      const [c0, h0] = stops[i - 1];
      const [c1, h1] = stops[i];
      const h = h0 + ((c - c0) / (c1 - c0)) * (h1 - h0);
      return `hsl(${h.toFixed(0)} 85% 58%)`;
    }
  }
  return `hsl(4 90% 58%)`;
}

const TYRE_POS: Record<Wheel, { x: number; y: number }> = {
  FL: { x: 48, y: 46 },
  FR: { x: 192, y: 46 },
  RL: { x: 48, y: 196 },
  RR: { x: 192, y: 196 },
};

export function RaceTyres() {
  const getters: Record<string, Getter> = {};
  for (const w of WHEELS) {
    const c = () => fToC(wheel("TireTemp", w));
    getters[`t${w}`] = () => String(Math.round(c()));
    getters[`t${w}:c`] = () => tempColor(c());
    getters[`s${w}:cls`] = () => {
      const s = wheel("TireCombinedSlip", w);
      return s > 1 ? "lost" : s > 0.5 ? "edge" : "grip";
    };
    getters[`u${w}:h`] = () => clamp(wheel("NormSuspensionTravel", w)).toFixed(3);
  }
  const bind = useBind(getters, 15);
  return (
    <div className="r-tyres">
      <svg viewBox="0 0 240 280" aria-hidden="true">
        {/* chassis plan view */}
        <path className="chassis" d="M120 18c-34 0-52 10-56 30l-6 60v80l6 50c4 18 24 26 56 26s52-8 56-26l6-50v-80l-6-60c-4-20-22-30-56-30z" />
        <path className="chassis-glass" d="M84 92h72l-8 40H92zM90 196h60l6 26H84z" />
        {WHEELS.map((w) => {
          const p = TYRE_POS[w];
          const side = w[1] === "L" ? -1 : 1;
          return (
            <g key={w} transform={`translate(${p.x} ${p.y})`}>
              <rect ref={bind(`s${w}:cls`)} className="tyre-ring" x={-16} y={-30} width={32} height={60} rx={9} />
              <rect ref={bind(`t${w}:c`)} className="tyre" x={-12} y={-26} width={24} height={52} rx={6} />
              <g transform={`translate(${side * 26} 0)`}>
                <rect className="susp-track" x={-2} y={-26} width={4} height={52} rx={2} />
                <rect ref={bind(`u${w}:h`)} className="susp" x={-2} y={-26} width={4} height={52} rx={2} />
              </g>
            </g>
          );
        })}
      </svg>
      {WHEELS.map((w) => (
        <span key={w} className={`tyre-t tyre-t-${w}`}>
          <span ref={bind(`t${w}`)} />°
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Race: G-meter (per frame) with a short fading trail
// ---------------------------------------------------------------------------
const G = 9.81;
const G_R = 80; // px for 2 g
export function GMeter() {
  const dot = useRef<SVGCircleElement>(null);
  const trail = useRef<SVGPolylineElement>(null);
  const bind = useBind({
    lat: () => (Math.abs(T.AccelerationX) / G).toFixed(2),
    lon: () => (T.AccelerationZ / G).toFixed(2),
  });
  useEffect(() => {
    const pts: string[] = [];
    let x = 0;
    let y = 0;
    let acc = 0;
    return onFrame((dt) => {
      const tx = clamp(T.AccelerationX / G / 2, -1, 1) * G_R;
      const ty = clamp(-T.AccelerationZ / G / 2, -1, 1) * G_R;
      const k = 1 - Math.exp(-dt / 0.06);
      x += (tx - x) * k;
      y += (ty - y) * k;
      dot.current?.setAttribute("cx", x.toFixed(1));
      dot.current?.setAttribute("cy", y.toFixed(1));
      acc += dt;
      if (acc > 0.04) {
        acc = 0;
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        if (pts.length > 30) pts.shift();
        trail.current?.setAttribute("points", pts.join(" "));
      }
    });
  }, []);
  return (
    <div className="r-g">
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        <circle className="g-ring" r={G_R} />
        <circle className="g-ring faint" r={G_R / 2} />
        <path className="g-cross" d={`M${-G_R} 0H${G_R}M0 ${-G_R}V${G_R}`} />
        <text className="g-lbl" x={4} y={-G_R / 2 - 4}>
          1g
        </text>
        <text className="g-lbl" x={4} y={-G_R - 4}>
          2g
        </text>
        <polyline ref={trail} className="g-trail" points="" />
        <circle ref={dot} className="g-dot" r={7} />
      </svg>
      <div className="g-vals">
        <div>
          <span className="r-k">Lateral</span>
          <span className="r-m">
            <span ref={bind("lat")} /> g
          </span>
        </div>
        <div>
          <span className="r-k">Long.</span>
          <span className="r-m">
            <span ref={bind("lon")} /> g
          </span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Race: driver inputs around the gear digit
// ---------------------------------------------------------------------------
export function Inputs() {
  const brake = useRef<HTMLElement>(null);
  const gas = useRef<HTMLElement>(null);
  const steer = useRef<HTMLElement>(null);
  const hb = useRef<HTMLElement>(null);
  useEffect(() => {
    return onFrame(() => {
      if (brake.current) brake.current.style.transform = `scaleY(${(T.Brake / 255).toFixed(3)})`;
      if (gas.current) gas.current.style.transform = `scaleY(${(T.Accel / 255).toFixed(3)})`;
      if (steer.current) steer.current.style.transform = `translateX(${((T.Steer / 127) * 150).toFixed(1)}px)`;
      hb.current?.classList.toggle("on", T.HandBrake > 0);
    });
  }, []);
  return (
    <div className="inputs">
      <div className="pedal-bars left">
        <i className="vbar brake" title="Brake">
          <b ref={brake} />
        </i>
      </div>
      <div className="pedal-bars right">
        <i className="vbar gas" title="Throttle">
          <b ref={gas} />
        </i>
      </div>
      <div className="steer">
        <i className="steer-track" />
        <i className="steer-mark" ref={steer} />
        <span className="hb" ref={hb}>
          Handbrake
        </span>
      </div>
    </div>
  );
}
