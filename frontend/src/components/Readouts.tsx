import { motion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { Needle, onFrame, hud, type Mode } from "../sim/engine";
import { readDial } from "./Dial";

// Persistent digital readouts. They never unmount between modes:
// they glide to their new home and their letterforms change width and weight.

const spring = { type: "spring", stiffness: 120, damping: 22, mass: 1 } as const;

type Place = { x: number; y: number; size: number; opacity?: number };

function Anchor({ place, className, children }: { place: Place; className: string; children: ReactNode }) {
  return (
    <motion.div className="anchor" initial={false} animate={{ x: place.x, y: place.y, opacity: place.opacity ?? 1 }} transition={spring}>
      <motion.div className={className} initial={false} animate={{ fontSize: place.size }} transition={spring}>
        {children}
      </motion.div>
    </motion.div>
  );
}

const PLACES: Record<Mode, Record<"gear" | "speed" | "rpm", Place>> = {
  street: {
    gear: { x: 800, y: 262, size: 176 },
    speed: { x: 1270, y: 298, size: 92 },
    rpm: { x: 330, y: 298, size: 54 },
  },
  race: {
    gear: { x: 800, y: 318, size: 220 },
    speed: { x: 800, y: 470, size: 72 },
    rpm: { x: 800, y: 318, size: 30, opacity: 0 },
  },
};

export function Readouts({ mode, booting }: { mode: Mode; booting: boolean }) {
  const speedRef = useRef<HTMLSpanElement>(null);
  const rpmRef = useRef<HTMLSpanElement>(null);
  const gearRef = useRef<HTMLSpanElement>(null);
  const gearBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sp = new Needle(90);
    let lastSpeed = "";
    let lastRpm = "";
    let lastGear = "";
    let lastShift = 0;
    let rpmAcc = 0;
    return onFrame((dt) => {
      const target = readDial("speed");
      const sv = Math.max(0, hud.sweep !== null ? ((sp.x = target), (sp.v = 0), target) : sp.update(target, dt));
      const s = String(Math.round(sv));
      if (s !== lastSpeed && speedRef.current) speedRef.current.textContent = lastSpeed = s;

      // digital rpm in steps of 50, refreshed at ~20 Hz so it stays readable
      rpmAcc += dt;
      if (rpmAcc > 0.05) {
        rpmAcc = 0;
        const r = String(Math.round(readDial("rpm") / 50) * 50);
        if (r !== lastRpm && rpmRef.current) rpmRef.current.textContent = lastRpm = r;
      }

      const g = hud.gearLabel;
      if (g !== lastGear && gearRef.current) {
        gearRef.current.textContent = lastGear = g;
        gearRef.current.classList.toggle("alt", g === "R" || g === "N");
      }
      if (hud.lastShift !== lastShift) {
        lastShift = hud.lastShift;
        gearBox.current?.animate(
          [
            { transform: "scale(1.08)", filter: "brightness(1.7)" },
            { transform: "scale(1)", filter: "brightness(1)" },
          ],
          { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
      }
    });
  }, []);

  const p = PLACES[mode];
  return (
    <div className={`readouts${booting ? " booting" : ""}`}>
      <Anchor place={p.gear} className="ro ro-gear">
        <div ref={gearBox} className="gear-box">
          <span ref={gearRef} className="gear-main">
            N
          </span>
        </div>
      </Anchor>
      <Anchor place={p.speed} className="ro ro-speed">
        <span ref={speedRef} className="num">
          0
        </span>
        <span className="ro-unit">km/h</span>
      </Anchor>
      <Anchor place={p.rpm} className="ro ro-rpm">
        <span ref={rpmRef} className="num">
          0
        </span>
        <span className="ro-unit">rpm</span>
      </Anchor>
    </div>
  );
}
