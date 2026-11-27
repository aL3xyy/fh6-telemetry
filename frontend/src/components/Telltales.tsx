import { useEffect, useRef } from "react";
import { onFrame, hud } from "../sim/engine";

// Hand-drawn tell-tale lamps, 24×24 grid, stroke-based like real cluster icons.
const ICONS = {
  abs: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M3.6 6.8a9.6 9.6 0 0 0 0 10.4M20.4 6.8a9.6 9.6 0 0 1 0 10.4" />
      <text x="12" y="12.2" textAnchor="middle" dominantBaseline="central" className="lamp-text">
        ABS
      </text>
    </>
  ),
  tc: (
    <>
      <path d="M6.2 13.6l1.6-4.4c.2-.6.8-1 1.4-1h5.6c.6 0 1.2.4 1.4 1l1.6 4.4v2.6H6.2z" />
      <path d="M8.2 16.2v1.4M15.8 16.2v1.4M6.4 13.6h11.2" />
      <path d="M5.4 21c1.1-1.3 2.2 1.3 3.3 0s2.2 1.3 3.3 0M12 21c1.1-1.3 2.2 1.3 3.3 0s2.2 1.3 3.3 0" />
    </>
  ),
} as const;

type Lamp = keyof typeof ICONS;
const ORDER: Lamp[] = ["abs", "tc"];
const LABEL: Record<Lamp, string> = {
  abs: "ABS active",
  tc: "Traction control active",
};

export function Telltales({ bulbCheck }: { bulbCheck: boolean }) {
  const refs = useRef<Partial<Record<Lamp, HTMLSpanElement | null>>>({});
  const bulb = useRef(bulbCheck);
  bulb.current = bulbCheck;

  useEffect(() => {
    const state: Partial<Record<Lamp, boolean>> = {};
    return onFrame(() => {
      const b = bulb.current;
      const want: Record<Lamp, boolean> = {
        abs: b || hud.abs,
        tc: b || hud.tc,
      };
      for (const k of ORDER) {
        if (state[k] !== want[k]) {
          refs.current[k]?.classList.toggle("on", want[k]);
          refs.current[k]?.classList.toggle("active", want[k] && !b && (k === "abs" || k === "tc"));
          state[k] = want[k];
        }
      }
    });
  }, []);

  return (
    <div className="telltales" role="group" aria-label="Warning lamps">
      {ORDER.map((k) => (
        <span
          key={k}
          className={`lamp lamp-${k}`}
          title={LABEL[k]}
          ref={(el) => {
            refs.current[k] = el;
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {ICONS[k]}
          </svg>
        </span>
      ))}
    </div>
  );
}
