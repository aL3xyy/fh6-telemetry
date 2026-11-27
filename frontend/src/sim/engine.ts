// Two halves:
//  - `sim`: a drivetrain model that fills the Forza Telemetry struct when the game isn't connected.
//  - `hud`: derives what the cluster shows from the Telemetry frame, whatever its source.
// Everything is mutable and read by the render loop directly, so React never re-renders at 60fps.

import { T, isLive, WHEELS, wheel, type Telemetry } from "./telemetry";

export type Mode = "street" | "race";

export const SPEED_MAX = 600; // km/h on the dial (FH hypercars run past 500)
const G = 9.81;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const approach = (cur: number, target: number, rateUp: number, rateDown: number, dt: number) =>
  cur < target ? Math.min(target, cur + rateUp * dt) : Math.max(target, cur - rateDown * dt);
// frame-rate independent exponential smoothing
const lag = (cur: number, target: number, tau: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-dt / tau));

// ---------------------------------------------------------------------------
// Simulator
// ---------------------------------------------------------------------------
const MAX_RPM = 8000;
const IDLE = 820;
const LIMITER = 7900;
const RATIOS = [3.6, 2.42, 1.78, 1.38, 1.12, 0.93, 0.79];
const FINAL = 3.3;
const WHEEL_R = 0.34;
const MASS = 1620;
const LAP_LEN = 4200; // m
const RPM_PER_MS = (ratio: number) => (ratio * FINAL * 60) / (2 * Math.PI * WHEEL_R);
const fToC = (f: number) => ((f - 32) * 5) / 9;
const cToF = (c: number) => (c * 9) / 5 + 32;

function torque(rpm: number) {
  const x = (rpm - 5600) / 4200;
  return 470 + 260 * (1 - x * x);
}

// Demo driver: [throttle, brake, steer, seconds]
const DEMO: [number, number, number, number][] = [
  [0, 0, 0, 1.2],
  [1, 0, 0, 8.5],
  [0, 0, 0.2, 1.0],
  [0, 0.95, 0.1, 2.6],
  [0.55, 0, 0.75, 4.5],
  [1, 0, 0.15, 3.5],
  [0, 0.35, -0.5, 2.5],
  [0.4, 0, -0.9, 3],
  [1, 0, 0, 6],
  [0, 1, 0, 4.8],
  [0.25, 0, 0.6, 2],
  [0, 0.6, 0, 3],
  [0, 0, 0, 2],
];

class Sim {
  v = 0;
  rpm = 0;
  gear = 1;
  accel = 0;
  lat = 0;
  shiftTimer = 0;
  limiterCut = 0;
  flare = 0;
  spin = 0; // rear wheelspin, 0..1.5
  abs = false;
  absClock = 0;

  keyThrottle = false;
  keyBrake = false;
  keyLeft = false;
  keyRight = false;
  padThrottle = false;
  padBrake = false;
  throttle = 0;
  brake = 0;
  steer = 0;

  boost = -10;
  fuel = 0.82;
  dist = 0;
  tires = { FL: 120, FR: 120, RL: 120, RR: 120 } as Record<string, number>;
  lap = { n: 1, t: 0, start: 0, best: 0, last: 0, pos: 7, race: 0 };

  idle = 0;
  demo = false;
  demoIdx = 0;
  demoT = 0;
  running = false;
  time = 0;

  get kmh() {
    return this.v * 3.6;
  }

  /** engine fires after the needle sweep */
  start() {
    this.running = true;
    this.rpm = 300;
    this.flare = 1;
    this.idle = 0;
  }

  reset() {
    Object.assign(this, { running: false, v: 0, rpm: 0, gear: 1, accel: 0, lat: 0, throttle: 0, brake: 0, steer: 0, idle: 0, demo: false, dist: 0, boost: -10, fuel: 0.82 });
    this.lap = { n: 1, t: 0, start: 0, best: 0, last: 0, pos: 7, race: 0 };
    this.tires = { FL: 120, FR: 120, RL: 120, RR: 120 };
  }

  noteInput() {
    this.idle = 0;
    this.demo = false;
  }

  step(dt: number) {
    this.time += dt;
    if (!this.running) return;

    // ---- input & demo
    let wantT = this.keyThrottle || this.padThrottle ? 1 : 0;
    let wantB = this.keyBrake || this.padBrake ? 1 : 0;
    let wantS = (this.keyRight ? 1 : 0) - (this.keyLeft ? 1 : 0);
    if (wantT || wantB || wantS) this.noteInput();
    else this.idle += dt;
    if (!this.demo && this.idle > 5) {
      this.demo = true;
      this.demoIdx = 0;
      this.demoT = 0;
    }
    if (this.demo) {
      this.demoT += dt;
      if (this.demoT > DEMO[this.demoIdx][3]) {
        this.demoT = 0;
        this.demoIdx = (this.demoIdx + 1) % DEMO.length;
      }
      [wantT, wantB, wantS] = DEMO[this.demoIdx];
    }
    this.throttle = approach(this.throttle, wantT, 3.2, 5, dt);
    this.brake = approach(this.brake, wantB, 4, 6, dt);
    this.steer = approach(this.steer, wantS, 2.5, 3, dt);

    // ---- drivetrain
    const ratio = RATIOS[this.gear - 1];
    const wheelRpm = this.v * RPM_PER_MS(ratio);
    const shifting = this.shiftTimer > 0;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.limiterCut = Math.max(0, this.limiterCut - dt);

    let engineTarget = wheelRpm;
    if (this.gear === 1 && wheelRpm < 2600) {
      const slipRpm = IDLE + this.throttle * 3600;
      const t = (wheelRpm / 2600) ** 2;
      engineTarget = Math.max(wheelRpm, slipRpm + (wheelRpm - slipRpm) * t);
    }
    this.flare = lag(this.flare, 0, 0.35, dt);
    engineTarget = Math.max(IDLE, engineTarget) + this.flare * 1100;
    if (shifting) engineTarget = Math.max(IDLE, wheelRpm);
    this.rpm = lag(this.rpm, engineTarget, shifting ? 0.09 : 0.06, dt);
    if (this.rpm < IDLE + 60 && this.throttle < 0.05) this.rpm += Math.sin(this.time * 9) * 6;
    if (this.rpm > LIMITER && this.limiterCut === 0) this.limiterCut = 0.07;
    if (this.limiterCut > 0) this.rpm -= 1800 * dt;

    let drive = 0;
    let spinTarget = 0;
    if (!shifting && this.limiterCut === 0) {
      drive = (torque(this.rpm) * this.throttle * ratio * FINAL * 0.9) / WHEEL_R;
      const grip = MASS * G * 1.15;
      if (drive > grip) {
        spinTarget = clamp(drive / grip - 1, 0, 1.4);
        drive = grip;
      }
    }
    this.spin = lag(this.spin, spinTarget, 0.12, dt);

    // ---- brakes & ABS
    let brakeF = this.brake * MASS * G * 1.18;
    this.abs = this.brake > 0.72 && this.v > 4;
    if (this.abs) {
      this.absClock += dt;
      brakeF *= 0.86 + 0.14 * Math.sin(this.absClock * 2 * Math.PI * 14);
    }

    const drag = 0.62 * this.v * this.v + MASS * G * 0.014 * (this.v > 0.1 ? 1 : 0);
    const engineBrake = this.throttle < 0.05 ? (this.rpm / MAX_RPM) * 900 * ratio : 0;
    const resist = this.v > 0.05 ? brakeF + drag + engineBrake : 0;
    const a = (drive - resist) / MASS;
    this.v = Math.max(0, this.v + a * dt);
    this.accel = lag(this.accel, this.v > 0 || a > 0 ? a : 0, 0.15, dt);
    this.lat = lag(this.lat, clamp(this.v * this.v * this.steer * 0.006, -1.7 * G, 1.7 * G), 0.2, dt);

    // ---- gearbox (shifts deep into the redline, like a race box)
    const up = 7750;
    const down = this.brake > 0.2 ? 3400 : 2300;
    if (!shifting) {
      if (this.rpm > up && this.gear < RATIOS.length && this.throttle > 0.1) {
        this.gear++;
        this.shiftTimer = 0.1;
      } else if (this.gear > 1 && wheelRpm < down) {
        if (this.v * RPM_PER_MS(RATIOS[this.gear - 2]) < 7300) {
          this.gear--;
          this.shiftTimer = 0.12;
        }
      }
    }
    if (this.v < 0.3) this.gear = 1;

    // ---- the rest of the car
    const load = this.throttle * (this.rpm / MAX_RPM);
    this.boost = lag(this.boost, -11 + load * 34, 0.35, dt);
    this.fuel = Math.max(0, this.fuel - (0.00002 + load * 0.0004) * dt);
    this.dist += this.v * dt;
    const latG = Math.abs(this.lat) / G;
    for (const w of WHEELS) {
      const front = w[0] === "F";
      const outer = (w[1] === "L") === this.lat > 0;
      const heatC =
        52 +
        latG * (outer ? 38 : 16) +
        this.brake * (this.v / 40) * (front ? 30 : 14) +
        (front ? 0 : this.spin * 70) +
        (this.v / 90) * 18;
      this.tires[w] = lag(this.tires[w], cToF(heatC), 6, dt);
    }

    const L = this.lap;
    L.t += dt;
    L.race += dt;
    if (this.dist - L.start >= LAP_LEN) {
      L.pos = L.last && L.t < L.last ? Math.max(1, L.pos - 1) : Math.min(12, L.pos + 1);
      L.last = L.t;
      L.best = L.best ? Math.min(L.best, L.t) : L.t;
      L.t = 0;
      L.start = this.dist;
      L.n++;
    }
  }

  /** Fill the Forza struct exactly as the game would. */
  write(t: Telemetry, dt: number) {
    t.IsRaceOn = this.running ? 1 : 0;
    t.TimestampMS = (t.TimestampMS + dt * 1000) >>> 0;
    t.EngineMaxRpm = MAX_RPM;
    t.EngineIdleRpm = IDLE;
    t.CurrentEngineRpm = this.rpm;
    t.AccelerationX = this.lat;
    t.AccelerationZ = this.accel;
    t.VelocityZ = this.v;
    t.Speed = this.v;
    const tq = this.running ? torque(this.rpm) * this.throttle : 0;
    t.Torque = tq;
    t.Power = (tq * this.rpm * 2 * Math.PI) / 60;
    t.Boost = this.running ? this.boost : 0;
    t.Fuel = this.fuel;
    t.DistanceTraveled = this.dist;
    t.CurrentLap = this.lap.t;
    t.LastLap = this.lap.last;
    t.BestLap = this.lap.best;
    t.CurrentRaceTime = this.lap.race;
    t.LapNumber = this.lap.n;
    t.RacePosition = this.lap.pos;
    t.Accel = Math.round(this.throttle * 255);
    t.Brake = Math.round(this.brake * 255);
    t.Clutch = this.shiftTimer > 0 ? 255 : 0;
    t.HandBrake = 0;
    t.Gear = this.v < 0.3 && this.throttle < 0.05 ? 11 : this.gear;
    t.Steer = Math.round(this.steer * 127);
    t.CarOrdinal = 1;
    t.DrivetrainType = 2;
    t.NumCylinders = 10;

    const latG = this.lat / G;
    const longG = this.accel / G;
    const absPulse = this.abs ? -(0.32 + 0.22 * Math.sin(this.absClock * 2 * Math.PI * 14)) : 0;
    for (const w of WHEELS) {
      const front = w[0] === "F";
      const left = w[1] === "L";
      const ratio = absPulse || (front ? 0.01 * this.throttle : 0.02 * this.throttle + this.spin);
      const angle = latG * 0.06 * (front ? 1.1 : 0.9);
      const susp = clamp(0.45 + (front ? -longG : longG) * 0.07 + (left ? latG : -latG) * 0.06);
      const set = (p: string, v: number) => ((t as unknown as Record<string, number>)[p + w] = v);
      set("TireSlipRatio", ratio);
      set("TireSlipAngle", angle);
      set("TireCombinedSlip", Math.hypot(ratio, angle * 4));
      set("NormSuspensionTravel", susp);
      set("SuspensionTravelMeters", susp * 0.12);
      set("TireTemp", this.tires[w]);
      set("WheelRotationSpeed", this.v / WHEEL_R);
    }
  }
}

export const sim = new Sim();

// ---------------------------------------------------------------------------
// HUD: everything the cluster displays, derived from the Telemetry frame
// ---------------------------------------------------------------------------
class Hud {
  mode: Mode = "street";
  ready = false;
  sweep: number | null = null;
  live = false;

  red = 0; // smoothed redline intensity 0..1
  abs = false;
  tc = false;
  lastShift = 0;
  private prevGear = -1;

  // lap delta against the best lap's distance/time trace
  delta: number | null = null;
  private trace: number[] = [];
  private bestTrace: number[] | null = null;
  private lapNo = -1;
  private lapStart = 0;

  get rpm() {
    return this.ready ? T.CurrentEngineRpm : 0;
  }
  get kmh() {
    return this.ready ? T.Speed * 3.6 : 0;
  }
  get maxRpm() {
    return T.EngineMaxRpm > 1000 ? T.EngineMaxRpm : 8000;
  }
  /** dial top end, rounded up to the next thousand */
  get dialMax() {
    return Math.max(6000, Math.ceil(this.maxRpm / 1000) * 1000);
  }
  get redStart() {
    return this.maxRpm * 0.88;
  }
  get gearLabel() {
    if (!this.ready) return "N";
    if (T.Gear === 0) return "R";
    if (T.Gear >= 11) return "N";
    return String(T.Gear);
  }

  derive(dt: number, now: number) {
    this.live = isLive();
    if (!this.ready) return;

    const redTarget = clamp((T.CurrentEngineRpm - this.redStart) / (this.maxRpm * 0.06));
    this.red = lag(this.red, redTarget, redTarget > this.red ? 0.1 : 0.4, dt);

    const v = T.Speed;
    const brake = T.Brake / 255;
    const accel = T.Accel / 255;
    let fr = 0;
    let rr = 0;
    for (const w of WHEELS) {
      const s = Math.abs(wheel("TireSlipRatio", w));
      if (w[0] === "F") fr = Math.max(fr, s);
      else rr = Math.max(rr, s);
    }
    // ABS: hard braking with a wheel at the edge of lock-up. TC: throttle with wheelspin.
    this.abs = brake > 0.4 && v > 3 && Math.max(fr, rr) > 0.25;
    this.tc = accel > 0.5 && v > 0.5 && Math.max(fr, rr) > 0.4 && brake < 0.1;

    if (T.Gear !== this.prevGear) {
      if (this.prevGear !== -1) this.lastShift = now;
      this.prevGear = T.Gear;
    }

    // lap trace sampled every 5 m of lap distance
    if (T.LapNumber !== this.lapNo) {
      if (this.lapNo !== -1 && T.LastLap > 0 && T.LastLap <= T.BestLap + 0.001 && this.trace.length > 20) {
        this.bestTrace = this.trace;
      }
      this.trace = [];
      this.lapNo = T.LapNumber;
      this.lapStart = T.DistanceTraveled;
    }
    const lapDist = T.DistanceTraveled - this.lapStart;
    const idx = Math.floor(lapDist / 5);
    if (idx >= 0 && this.trace.length <= idx) this.trace[idx] = T.CurrentLap;
    if (this.bestTrace && idx >= 0 && idx < this.bestTrace.length && this.bestTrace[idx] !== undefined) {
      this.delta = T.CurrentLap - this.bestTrace[idx];
    } else this.delta = null;
  }

  resetBoot() {
    this.ready = false;
    this.sweep = null;
    this.red = 0;
    this.prevGear = -1;
  }
}

export const hud = new Hud();

// ---- single rAF loop + subscribers
type FrameFn = (dt: number, now: number) => void;
const subs = new Set<FrameFn>();
let running = false;
let last = 0;

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  if (!isLive()) {
    const n = 4; // sub-step the physics for stability
    for (let i = 0; i < n; i++) sim.step(dt / n);
    sim.write(T, dt);
  }
  hud.derive(dt, now);
  subs.forEach((f) => f(dt, now));
  requestAnimationFrame(frame);
}

export function onFrame(fn: FrameFn) {
  subs.add(fn);
  if (!running) {
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  return () => {
    subs.delete(fn);
  };
}

// Critically damped spring for needles: mass without wobble
export class Needle {
  x = 0;
  v = 0;
  constructor(public stiffness = 120) {}
  update(target: number, dt: number) {
    const w = Math.sqrt(this.stiffness);
    const f = 1 + 2 * dt * w;
    const hoo = dt * w * w;
    const hhoo = dt * hoo;
    const det = 1 / (f + hhoo);
    const x = det * (f * this.x + dt * this.v + hhoo * target);
    this.v = det * (this.v + hoo * (target - this.x));
    this.x = x;
    return x;
  }
}

export const ease = {
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutQuart: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2),
};

export { fToC };
