import { describe, it, expect } from "vitest";
import { computeDispatchFuel, windComponents, computeDroneMission, skyVisibility } from "../src/lib/flightMath";

describe("computeDispatchFuel — ICAO fuel math", () => {
  const base = { routeNm: 278, cruiseKt: 450, burnKgHr: 2500, maxFuelKg: 20800, headwindKt: 15, alternateNm: 120, contingencyPct: 5 };

  it("computes ground speed reduced by headwind", () => {
    const r = computeDispatchFuel(base);
    expect(r.groundSpeedKt).toBe(435);
  });

  it("trip fuel = time × burn, contingency = 5% of trip, reserve = 30min burn", () => {
    const r = computeDispatchFuel(base);
    const timeHr = 278 / 435;
    expect(r.tripKg).toBeCloseTo(timeHr * 2500, 1);
    expect(r.contingencyKg).toBeCloseTo(r.tripKg * 0.05, 1);
    expect(r.reserveKg).toBeCloseTo(1250, 1);
    expect(r.totalKg).toBeCloseTo(r.tripKg + r.contingencyKg + r.alternateKg + r.reserveKg, 1);
  });

  it("tailwind increases ground speed", () => {
    const r = computeDispatchFuel({ ...base, headwindKt: -40 });
    expect(r.groundSpeedKt).toBe(490);
  });

  it("verdict DISPATCH CLEAR when within tank", () => {
    expect(computeDispatchFuel(base).verdict).toBe("DISPATCH CLEAR");
  });

  it("verdict TANK EXCEEDED on long-haul beyond capacity", () => {
    const r = computeDispatchFuel({ routeNm: 2703, cruiseKt: 470, burnKgHr: 4900, maxFuelKg: 20000, headwindKt: 30, alternateNm: 120, contingencyPct: 5 });
    expect(r.verdict).toBe("TANK EXCEEDED");
    expect(r.tankPct).toBeGreaterThan(100);
  });
});

describe("windComponents — headwind/crosswind decomposition", () => {
  it("pure headwind when aligned", () => {
    const r = windComponents(270, 20, 270);
    expect(r.headwindKt).toBeCloseTo(20, 1);
    expect(Math.abs(r.crosswindKt)).toBeLessThan(0.01);
  });

  it("pure crosswind at 90° off", () => {
    const r = windComponents(180, 20, 270);
    expect(Math.abs(r.headwindKt)).toBeLessThan(0.01);
    expect(Math.abs(r.crosswindKt)).toBeCloseTo(20, 1);
  });

  it("tailwind negative when wind from behind", () => {
    const r = windComponents(90, 20, 270);
    expect(r.headwindKt).toBeCloseTo(-20, 1);
  });
});

describe("computeDroneMission — GO/NO-GO feasibility", () => {
  const base = { legKm: 4, cruiseKmh: 45, payloadG: 500, batteryWh: 80, headwindKmh: 0, reservePct: 20 };

  it("MISSION FEASIBLE with comfortable margin", () => {
    const r = computeDroneMission(base);
    expect(r.verdict).toBe("MISSION FEASIBLE");
    expect(r.totalWh).toBeLessThan(80);
  });

  it("reserve is 20% floor of required energy", () => {
    const r = computeDroneMission(base);
    expect(r.reserveWh / r.totalWh).toBeCloseTo(0.2, 1);
  });

  it("NO-GO: RESERVE BREACH when battery too small for leg", () => {
    const r = computeDroneMission({ ...base, legKm: 15, batteryWh: 40 });
    expect(r.verdict).toBe("NO-GO: RESERVE BREACH");
  });

  it("headwind reduces ground speed and increases energy", () => {
    const calm = computeDroneMission(base);
    const windy = computeDroneMission({ ...base, headwindKmh: 20 });
    expect(windy.groundSpeedKmh).toBeLessThan(calm.groundSpeedKmh);
    expect(windy.usedWh).toBeGreaterThan(calm.usedWh);
  });
});

describe("skyVisibility — SkyPass gate", () => {
  it("visible when sun between -6° and shadow edge", () => {
    const r = skyVisibility(37, -9, 420);
    expect(r.state).toBe("visible");
  });

  it("glare when sun above -6°", () => {
    expect(skyVisibility(37, -4, 420).state).toBe("glare");
  });

  it("eclipsed when sun below shadow threshold", () => {
    const r = skyVisibility(37, -24, 420);
    expect(r.state).toBe("eclipsed");
    expect(r.shadowThresholdDeg).toBeGreaterThan(-24);
  });

  it("higher orbit → longer period", () => {
    expect(skyVisibility(37, -9, 550).periodMin).toBeGreaterThan(skyVisibility(37, -9, 420).periodMin);
  });
});
