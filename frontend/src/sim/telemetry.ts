// The Forza "Data Out" packet, field for field, as the Go bridge encodes it.
// Nothing on screen reads anything that isn't in here (ABS and TC are derived from it).

export interface Telemetry {
  IsRaceOn: number;
  TimestampMS: number;
  EngineMaxRpm: number;
  EngineIdleRpm: number;
  CurrentEngineRpm: number;
  AccelerationX: number;
  AccelerationY: number;
  AccelerationZ: number;
  VelocityX: number;
  VelocityY: number;
  VelocityZ: number;
  AngularVelocityX: number;
  AngularVelocityY: number;
  AngularVelocityZ: number;
  Yaw: number;
  Pitch: number;
  Roll: number;
  NormSuspensionTravelFL: number;
  NormSuspensionTravelFR: number;
  NormSuspensionTravelRL: number;
  NormSuspensionTravelRR: number;
  TireSlipRatioFL: number;
  TireSlipRatioFR: number;
  TireSlipRatioRL: number;
  TireSlipRatioRR: number;
  WheelRotationSpeedFL: number;
  WheelRotationSpeedFR: number;
  WheelRotationSpeedRL: number;
  WheelRotationSpeedRR: number;
  WheelOnRumbleStripFL: number;
  WheelOnRumbleStripFR: number;
  WheelOnRumbleStripRL: number;
  WheelOnRumbleStripRR: number;
  WheelInPuddleFL: number;
  WheelInPuddleFR: number;
  WheelInPuddleRL: number;
  WheelInPuddleRR: number;
  SurfaceRumbleFL: number;
  SurfaceRumbleFR: number;
  SurfaceRumbleRL: number;
  SurfaceRumbleRR: number;
  TireSlipAngleFL: number;
  TireSlipAngleFR: number;
  TireSlipAngleRL: number;
  TireSlipAngleRR: number;
  TireCombinedSlipFL: number;
  TireCombinedSlipFR: number;
  TireCombinedSlipRL: number;
  TireCombinedSlipRR: number;
  SuspensionTravelMetersFL: number;
  SuspensionTravelMetersFR: number;
  SuspensionTravelMetersRL: number;
  SuspensionTravelMetersRR: number;
  CarOrdinal: number;
  CarClass: number;
  CarPerformanceIndex: number;
  DrivetrainType: number;
  NumCylinders: number;
  CarGroup: number;
  SmashableVelDiff: number;
  SmashableMass: number;
  PositionX: number;
  PositionY: number;
  PositionZ: number;
  Speed: number; // m/s
  Power: number; // W
  Torque: number; // Nm
  TireTempFL: number; // °F
  TireTempFR: number;
  TireTempRL: number;
  TireTempRR: number;
  Boost: number; // psi
  Fuel: number; // 0..1
  DistanceTraveled: number; // m
  BestLap: number; // s
  LastLap: number;
  CurrentLap: number;
  CurrentRaceTime: number;
  LapNumber: number;
  RacePosition: number;
  Accel: number; // 0..255
  Brake: number;
  Clutch: number;
  HandBrake: number;
  Gear: number; // 0 = R, 11 = N
  Steer: number; // -127..127
  NormalizedDrivingLine: number;
  NormalizedAIBrakeDifference: number;
}

const KEYS = [
  "IsRaceOn", "TimestampMS", "EngineMaxRpm", "EngineIdleRpm", "CurrentEngineRpm",
  "AccelerationX", "AccelerationY", "AccelerationZ", "VelocityX", "VelocityY", "VelocityZ",
  "AngularVelocityX", "AngularVelocityY", "AngularVelocityZ", "Yaw", "Pitch", "Roll",
  "NormSuspensionTravelFL", "NormSuspensionTravelFR", "NormSuspensionTravelRL", "NormSuspensionTravelRR",
  "TireSlipRatioFL", "TireSlipRatioFR", "TireSlipRatioRL", "TireSlipRatioRR",
  "WheelRotationSpeedFL", "WheelRotationSpeedFR", "WheelRotationSpeedRL", "WheelRotationSpeedRR",
  "WheelOnRumbleStripFL", "WheelOnRumbleStripFR", "WheelOnRumbleStripRL", "WheelOnRumbleStripRR",
  "WheelInPuddleFL", "WheelInPuddleFR", "WheelInPuddleRL", "WheelInPuddleRR",
  "SurfaceRumbleFL", "SurfaceRumbleFR", "SurfaceRumbleRL", "SurfaceRumbleRR",
  "TireSlipAngleFL", "TireSlipAngleFR", "TireSlipAngleRL", "TireSlipAngleRR",
  "TireCombinedSlipFL", "TireCombinedSlipFR", "TireCombinedSlipRL", "TireCombinedSlipRR",
  "SuspensionTravelMetersFL", "SuspensionTravelMetersFR", "SuspensionTravelMetersRL", "SuspensionTravelMetersRR",
  "CarOrdinal", "CarClass", "CarPerformanceIndex", "DrivetrainType", "NumCylinders", "CarGroup",
  "SmashableVelDiff", "SmashableMass", "PositionX", "PositionY", "PositionZ",
  "Speed", "Power", "Torque", "TireTempFL", "TireTempFR", "TireTempRL", "TireTempRR",
  "Boost", "Fuel", "DistanceTraveled", "BestLap", "LastLap", "CurrentLap", "CurrentRaceTime",
  "LapNumber", "RacePosition", "Accel", "Brake", "Clutch", "HandBrake", "Gear",
  "Steer", "NormalizedDrivingLine", "NormalizedAIBrakeDifference",
] as const satisfies readonly (keyof Telemetry)[];

export function blank(): Telemetry {
  const t = {} as Record<string, number>;
  for (const k of KEYS) t[k] = 0;
  return t as unknown as Telemetry;
}

/** The current frame. Mutated in place by whichever source is active. */
export const T: Telemetry = blank();

export const WHEELS = ["FL", "FR", "RL", "RR"] as const;
export type Wheel = (typeof WHEELS)[number];
export const wheel = <P extends string>(prefix: P, w: Wheel) => T[`${prefix}${w}` as keyof Telemetry] as number;

// ---- live source: Go bridge over Server-Sent Events
export const live = { connected: false, lastAt: -Infinity, url: "" };

export function connectBridge() {
  const q = new URLSearchParams(location.search).get("bridge");
  live.url = q || "http://localhost:8080/telemetry";
  let es: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    es = new EventSource(live.url);
    es.onopen = () => (live.connected = true);
    es.onmessage = (e) => {
      try {
        Object.assign(T, JSON.parse(e.data));
        live.lastAt = performance.now();
      } catch {
        /* ignore a malformed frame */
      }
    };
    es.onerror = () => {
      live.connected = false;
      es?.close();
      clearTimeout(retry);
      retry = setTimeout(open, 4000);
    };
  };
  open();
  return () => {
    clearTimeout(retry);
    es?.close();
  };
}

/** Game data counts as live while packets keep arriving. */
export const isLive = () => performance.now() - live.lastAt < 600;
