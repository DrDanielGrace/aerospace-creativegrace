/* Flight dispatch physics — ICAO-style fuel reserve math, wind component
   decomposition, and drone mission feasibility. Mirrors the SkyPass /
   AerospaceLab derivation on creativegrace.tech. */

export interface FuelInput {
  routeNm: number;
  cruiseKt: number;
  burnKgHr: number;
  maxFuelKg: number;
  headwindKt: number;   /* + = headwind, − = tailwind */
  alternateNm: number;
  contingencyPct: number; /* ICAO standard 5% */
}

export interface FuelResult {
  groundSpeedKt: number;
  timeHr: number;
  tripKg: number;
  contingencyKg: number;
  alternateKg: number;
  reserveKg: number;
  totalKg: number;
  tankPct: number;
  verdict: "DISPATCH CLEAR" | "TANK EXCEEDED";
}

export function computeDispatchFuel(i: FuelInput): FuelResult {
  const gs = Math.max(50, i.cruiseKt - i.headwindKt);
  const timeHr = i.routeNm / gs;
  const tripKg = timeHr * i.burnKgHr;
  const contingencyKg = (tripKg * i.contingencyPct) / 100;
  const alternateKg = (i.alternateNm / gs) * i.burnKgHr;
  const reserveKg = 0.5 * i.burnKgHr; /* ICAO final reserve: 30 min hold */
  const totalKg = tripKg + contingencyKg + alternateKg + reserveKg;
  const tankPct = (totalKg / i.maxFuelKg) * 100;
  return {
    groundSpeedKt: gs,
    timeHr,
    tripKg,
    contingencyKg,
    alternateKg,
    reserveKg,
    totalKg,
    tankPct,
    verdict: totalKg <= i.maxFuelKg ? "DISPATCH CLEAR" : "TANK EXCEEDED",
  };
}

/** Decompose wind into headwind & crosswind components for a given runway/route heading. */
export function windComponents(windDirDeg: number, windKt: number, headingDeg: number): { headwindKt: number; crosswindKt: number } {
  const angle = ((windDirDeg - headingDeg) * Math.PI) / 180;
  return {
    headwindKt: +(windKt * Math.cos(angle)).toFixed(1),
    crosswindKt: +(windKt * Math.sin(angle)).toFixed(1),
  };
}

/* ------------------------------------------------------------------ */
/* Drone mission feasibility (CS50x planner math)                      */
/* ------------------------------------------------------------------ */

export interface DroneInput {
  legKm: number;
  cruiseKmh: number;
  payloadG: number;
  batteryWh: number;
  headwindKmh: number;  /* + = headwind */
  reservePct: number;   /* 20% floor */
}

export interface DroneResult {
  groundSpeedKmh: number;
  flightMin: number;
  powerW: number;
  usedWh: number;
  reserveWh: number;
  totalWh: number;
  marginPct: number;
  verdict: "MISSION FEASIBLE" | "NO-GO: RESERVE BREACH";
}

export function computeDroneMission(i: DroneInput): DroneResult {
  const gs = Math.max(5, i.cruiseKmh - i.headwindKmh);
  const flightHr = (i.legKm * 2) / gs; /* out & back */
  /* power model: base 130W + payload penalty 0.09W/g, wind adds 15% per 20kmh headwind */
  const powerW = 130 + i.payloadG * 0.09 + Math.max(0, i.headwindKmh) * 0.9;
  const usedWh = powerW * flightHr;
  const totalNeeded = usedWh / (1 - i.reservePct / 100);
  const reserveWh = totalNeeded - usedWh;
  const marginPct = ((i.batteryWh - totalNeeded) / i.batteryWh) * 100;
  return {
    groundSpeedKmh: +gs.toFixed(1),
    flightMin: +(flightHr * 60).toFixed(1),
    powerW: +powerW.toFixed(0),
    usedWh: +usedWh.toFixed(1),
    reserveWh: +reserveWh.toFixed(1),
    totalWh: +totalNeeded.toFixed(1),
    marginPct: +marginPct.toFixed(1),
    verdict: totalNeeded <= i.batteryWh ? "MISSION FEASIBLE" : "NO-GO: RESERVE BREACH",
  };
}

/* ------------------------------------------------------------------ */
/* SkyPass visibility window (spherical-earth model)                   */
/* ------------------------------------------------------------------ */

export function skyVisibility(maxElDeg: number, sunElDeg: number, altKm: number) {
  const R = 6371, MU = 398600.4;
  const elRad = (maxElDeg * Math.PI) / 180;
  const slantKm = Math.sqrt(Math.pow(R * Math.sin(elRad), 2) + 2 * R * altKm + altKm * altKm) - R * Math.sin(elRad);
  const shadowThresholdDeg = -Math.acos(R / (R + altKm)) * (180 / Math.PI);
  const periodMin = (2 * Math.PI * Math.sqrt(Math.pow(R + altKm, 3) / MU)) / 60;
  const durationMin = ((maxElDeg / 90) * 6 + 1.2) * (periodMin / 92.8);
  let state: "visible" | "glare" | "eclipsed";
  if (sunElDeg > -6) state = "glare";
  else if (sunElDeg < shadowThresholdDeg) state = "eclipsed";
  else state = "visible";
  return { slantKm, shadowThresholdDeg, periodMin, durationMin, state };
}

export const ROUTE_PRESETS = {
  "los-abv": { label: "LOS → ABV", meta: "B737-800 · 515 km / 278 nm · cruise 450 kt · burn 2,500 kg/hr", nm: 278, cruise: 450, burn: 2500, maxFuel: 20800 },
  "los-lhr": { label: "LOS → LHR", meta: "B767-300ER · 5,005 km / 2,703 nm · cruise 470 kt · burn 4,900 kg/hr", nm: 2703, cruise: 470, burn: 4900, maxFuel: 73000 },
  "los-acc": { label: "LOS → ACC", meta: "Dash 8 Q400 · 402 km / 217 nm · cruise 350 kt · burn 950 kg/hr", nm: 217, cruise: 350, burn: 950, maxFuel: 5300 },
  "lhr-jfk": { label: "LHR → JFK", meta: "B777-300ER · 5,554 km / 2,999 nm · cruise 480 kt · burn 5,600 kg/hr", nm: 2999, cruise: 480, burn: 5600, maxFuel: 135000 },
} as const;

export type RouteKey = keyof typeof ROUTE_PRESETS;
