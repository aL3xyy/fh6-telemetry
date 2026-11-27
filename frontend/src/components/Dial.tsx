import { useEffect, useMemo, useRef } from "react";
import { Needle, onFrame, hud, SPEED_MAX } from "../sim/engine";

const A0 = -128;
const A1 = 128;
const C = 200;

const polar = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
};
const arc = (r: number, d0: number, d1: number) => {
  const [x0, y0] = polar(r, d0);
  const [x1, y1] = polar(r, d1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

type Kind = "rpm" | "speed";

/** What a gauge should show this frame: the boot sweep, or live data. */
export function readDial(kind: Kind) {
  const max = kind === "rpm" ? hud.dialMax : SPEED_MAX;
  if (hud.sweep !== null) return hud.sweep * max;
  return kind === "rpm" ? hud.rpm : hud.kmh;
}

export function Dial({ kind, id, rpmMax, redStart }: { kind: Kind; id: string; rpmMax: number; redStart: number }) {
  const max = kind === "rpm" ? rpmMax : SPEED_MAX;
  const big = kind === "rpm" && max > 12000;
  const minor = kind === "rpm" ? (big ? 500 : 250) : 10;
  const major = kind === "rpm" ? (big ? 2000 : 1000) : 50;
  const red = kind === "rpm" ? redStart : Infinity;
  const toDeg = (v: number) => A0 + (Math.min(v, max) / max) * (A1 - A0);

  const ticks = useMemo(() => {
    const out: { v: number; major: boolean; d: string; red: boolean }[] = [];
    for (let v = 0; v <= max + 0.001; v += minor) {
      const isMajor = v % major === 0;
      const deg = toDeg(v);
      const [x0, y0] = polar(isMajor ? 150 : 160, deg);
      const [x1, y1] = polar(171, deg);
      out.push({ v, major: isMajor, red: v >= red, d: `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max, minor, major, red]);

  const needleRef = useRef<SVGGElement>(null);
  const progRef = useRef<SVGPathElement>(null);
  const tickRefs = useRef<(SVGPathElement | null)[]>([]);
  const scale = useRef({ max, minor });
  scale.current = { max, minor };

  useEffect(() => {
    const n = new Needle(kind === "rpm" ? 220 : 90);
    let lit = -1;
    return onFrame((dt) => {
      const { max, minor } = scale.current;
      const target = readDial(kind);
      let v: number;
      if (hud.sweep !== null) {
        n.x = target;
        n.v = 0;
        v = target;
      } else v = n.update(target, dt);
      v = Math.max(0, v);
      const deg = A0 + (Math.min(v, max) / max) * (A1 - A0);
      needleRef.current?.setAttribute("transform", `rotate(${deg.toFixed(3)} ${C} ${C})`);
      progRef.current?.style.setProperty("stroke-dasharray", `${(Math.min(v, max) / max).toFixed(4)} 1`);
      const count = Math.floor(v / minor + 0.001) + 1;
      if (count !== lit) {
        tickRefs.current.forEach((el, i) => el?.classList.toggle("lit", i < count));
        lit = count;
      }
    });
  }, [kind]);

  return (
    <svg className={`dial dial-${kind}`} viewBox="0 0 400 400" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-face`} cx="50%" cy="38%" r="62%">
          <stop offset="0%" style={{ stopColor: "var(--face-hi)" }} />
          <stop offset="100%" stopColor="#000" />
        </radialGradient>
        <linearGradient id={`${id}-bezel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.55)" />
          <stop offset="45%" stopColor="rgba(255,255,255,0.08)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.22)" />
        </linearGradient>
        <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>

      <circle cx={C} cy={C} r={194} fill={`url(#${id}-face)`} />
      <circle className="bezel" cx={C} cy={C} r={196} fill="none" stroke={`url(#${id}-bezel)`} strokeWidth={1.5} pathLength={1} />

      {kind === "rpm" && (
        <>
          <path className="redzone" d={arc(181, toDeg(redStart), A1)} />
          <path className="redzone-bloom" d={arc(176, toDeg(redStart - max * 0.05), A1)} filter={`url(#${id}-glow)`} />
        </>
      )}

      <path className="track" d={arc(176, A0, A1)} />
      <path ref={progRef} className="progress-glow" d={arc(176, A0, A1)} pathLength={1} filter={`url(#${id}-glow)`} />

      <g className="ticks">
        {ticks.map((t, i) => (
          <path
            key={`${max}-${t.v}`}
            ref={(el) => {
              tickRefs.current[i] = el;
            }}
            d={t.d}
            className={`tick${t.major ? " major" : ""}${t.red ? " red" : ""}`}
          />
        ))}
      </g>

      <g className={`labels labels-${kind}`}>
        {ticks
          .filter((t) => t.major)
          .map((t) => {
            const [x, y] = polar(kind === "speed" ? 126 : 128, toDeg(t.v));
            return (
              <text key={`${max}-${t.v}`} x={x} y={y} className={t.red ? "red" : undefined} dominantBaseline="central" textAnchor="middle">
                {kind === "rpm" ? t.v / 1000 : t.v}
              </text>
            );
          })}
      </g>

      <text className="unit" x={C} y={354} textAnchor="middle">
        {kind === "rpm" ? "×1000 rpm" : "km/h"}
      </text>

      <g ref={needleRef} transform={`rotate(${A0} ${C} ${C})`}>
        <polygon className="needle-glow" points="197,112 203,112 201.2,22 198.8,22" filter={`url(#${id}-glow)`} />
        <polygon className="needle" points="197.2,112 202.8,112 200.9,22 199.1,22" />
      </g>

      <circle cx={C} cy={C} r={92} fill="#000" />
      <circle cx={C} cy={C} r={92} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={1} />
    </svg>
  );
}
