import { useEffect, useMemo, useRef } from "react";
import { Needle, onFrame, hud } from "../sim/engine";
import { readDial } from "./Dial";

// Race tachometer: a rising wedge of skewed segments, read left to right.
const N = 72;
const W = 1200;
const BASE = 150;
const GAP = 4;
const SEG = W / N - GAP;
const SHIFT_LEDS = 9;

export function RevWedge({ rpmMax, redStart }: { rpmMax: number; redStart: number }) {
  const segs = useMemo(
    () =>
      Array.from({ length: N }, (_, i) => {
        const h = 18 + Math.pow(i / (N - 1), 1.35) * 92;
        const x = i * (SEG + GAP);
        const sk = h * 0.32;
        const rpm = ((i + 1) / N) * rpmMax;
        const zone = rpm > redStart ? "red" : rpm > redStart - rpmMax * 0.12 ? "warn" : "base";
        return {
          pts: `${x},${BASE} ${x + SEG},${BASE} ${x + SEG + sk},${BASE - h} ${x + sk},${BASE - h}`,
          zone,
          tipX: x + SEG / 2 + sk / 2,
          tipY: BASE - h / 2,
        };
      }),
    [rpmMax, redStart],
  );

  const step = rpmMax > 12000 ? 2000 : 1000;
  const marks = Array.from({ length: Math.floor(rpmMax / step) + 1 }, (_, k) => k * step);

  const segRefs = useRef<(SVGPolygonElement | null)[]>([]);
  const ledRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const tipRef = useRef<SVGEllipseElement>(null);
  const ledRow = useRef<HTMLDivElement>(null);
  const cfg = useRef({ segs, rpmMax });
  cfg.current = { segs, rpmMax };

  useEffect(() => {
    const n = new Needle(600);
    let lit = -1;
    let leds = -1;
    let flashing = false;
    return onFrame((dt, now) => {
      const { segs, rpmMax } = cfg.current;
      const target = readDial("rpm");
      const v = hud.sweep !== null ? ((n.x = target), (n.v = 0), target) : n.update(target, dt);
      const count = Math.max(0, Math.min(N, Math.round((v / rpmMax) * N)));
      if (count !== lit) {
        segRefs.current.forEach((el, i) => el?.classList.toggle("lit", i < count));
        lit = count;
      }
      const s = segs[Math.max(0, count - 1)];
      if (tipRef.current) {
        tipRef.current.setAttribute("transform", `translate(${s.tipX.toFixed(1)} ${s.tipY.toFixed(1)})`);
        tipRef.current.style.opacity = count > 0 ? "1" : "0";
      }

      // shift lights fill from 72% to 93% of the car's max rpm, then flash
      const lo = hud.maxRpm * 0.72;
      const hi = hud.maxRpm * 0.93;
      const want = Math.max(0, Math.min(SHIFT_LEDS, Math.ceil(((v - lo) / (hi - lo)) * SHIFT_LEDS)));
      const flash = v >= hi && hud.ready;
      if (flash !== flashing) {
        ledRow.current?.classList.toggle("flash", flash);
        flashing = flash;
      }
      if (flash) ledRow.current?.classList.toggle("blink", Math.floor(now / 55) % 2 === 0);
      if (want !== leds) {
        ledRefs.current.forEach((el, i) => el?.classList.toggle("on", i < want));
        leds = want;
      }
    });
  }, []);

  return (
    <div className="wedge">
      <div className="shift-leds" ref={ledRow} aria-hidden="true">
        {Array.from({ length: SHIFT_LEDS }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              ledRefs.current[i] = el;
            }}
            className={i < 3 ? "g" : i < 6 ? "y" : "r"}
          />
        ))}
      </div>
      <svg viewBox={`-10 0 ${W + 60} 200`} aria-hidden="true">
        <defs>
          <radialGradient id="tip">
            <stop offset="0%" style={{ stopColor: "var(--tip)", stopOpacity: 0.85 }} />
            <stop offset="100%" style={{ stopColor: "var(--tip)", stopOpacity: 0 }} />
          </radialGradient>
        </defs>
        <ellipse ref={tipRef} rx={70} ry={60} fill="url(#tip)" className="wedge-tip" />
        {segs.map((s, i) => (
          <polygon
            key={`${rpmMax}-${i}`}
            ref={(el) => {
              segRefs.current[i] = el;
            }}
            points={s.pts}
            className={`seg ${s.zone}`}
          />
        ))}
        {marks.map((m, k) => {
          const x = (m / rpmMax) * W - (k === 0 ? 0 : GAP / 2);
          return (
            <g key={m} className={m >= redStart ? "red" : undefined}>
              <line x1={x} x2={x} y1={BASE + 8} y2={BASE + 16} className="wedge-tick" />
              <text x={x} y={BASE + 44} textAnchor={k === 0 ? "start" : "middle"} className="wedge-num">
                {m / 1000}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
