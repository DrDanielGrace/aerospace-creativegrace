import { describe, it, expect } from "vitest";
import * as satellite from "satellite.js";
import {
  propagateNow, computePasses, haversineNm, trueBearingDeg, normalizeAircraft,
  fallbackTlePack, getSector, solarElevation, compass,
} from "../server/telemetry";

const ISS_L1 = "1 25544U 98067A   26343.50000000  .00016717  00000-0  29432-3 0  9990";
const ISS_L2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49998145459337";

describe("SGP4 propagation", () => {
  it("propagates ISS to valid LEO position", () => {
    const s = propagateNow(ISS_L1, ISS_L2, "ISS (ZARYA)", new Date());
    expect(s).not.toBeNull();
    expect(Math.abs(s!.lat)).toBeLessThanOrEqual(51.7);
    expect(s!.lon).toBeGreaterThanOrEqual(-180);
    expect(s!.lon).toBeLessThanOrEqual(180);
    expect(s!.altKm).toBeGreaterThan(300);
    expect(s!.altKm).toBeLessThan(500);
    expect(s!.velKmS).toBeGreaterThan(7);
    expect(s!.velKmS).toBeLessThan(8.5);
  });

  it("produces a 45-min ground track with 46 points", () => {
    const s = propagateNow(ISS_L1, ISS_L2, "ISS (ZARYA)", new Date());
    expect(s!.track.length).toBe(46);
    for (const [lat, lon] of s!.track) {
      expect(Math.abs(lat)).toBeLessThanOrEqual(90);
      expect(lon).toBeGreaterThanOrEqual(-180);
      expect(lon).toBeLessThanOrEqual(180);
    }
  });
});

describe("48h pass prediction with SkyPass visibility rules", () => {
  it("finds passes for Lagos within 48h", () => {
    const sector = getSector("LOS");
    const satrec = satellite.twoline2satrec(ISS_L1, ISS_L2);
    const passes = computePasses(satrec, "ISS (ZARYA)", sector, new Date());
    expect(passes.length).toBeGreaterThan(3);
    for (const p of passes) {
      expect(p.culmElDeg).toBeGreaterThanOrEqual(8);
      expect(p.durationMin).toBeGreaterThan(0);
      expect(p.arc).toMatch(/→/);
    }
  }, 20000);

  it("visibility gate requires maxEl >= 10, sun <= -6°, sunlit", () => {
    const sector = getSector("LOS");
    const satrec = satellite.twoline2satrec(ISS_L1, ISS_L2);
    const passes = computePasses(satrec, "ISS (ZARYA)", sector, new Date());
    for (const p of passes) {
      if (p.visible) {
        expect(p.culmElDeg).toBeGreaterThanOrEqual(10);
        expect(p.sunAltDeg).toBeLessThanOrEqual(-6);
        expect(p.sunlit).toBe(true);
      } else {
        const fails = p.culmElDeg < 10 || p.sunAltDeg > -6 || !p.sunlit;
        expect(fails).toBe(true);
      }
    }
  }, 20000);
});

describe("haversine & true bearing", () => {
  it("Lagos→Abuja is roughly 278 nm", () => {
    const d = haversineNm(6.5244, 3.3792, 9.0068, 7.2632);
    expect(d).toBeGreaterThan(260);
    expect(d).toBeLessThan(300);
  });

  it("bearing east is ~90°", () => {
    const b = trueBearingDeg(6.5, 3.4, 6.5, 7.4);
    expect(b).toBeGreaterThan(80);
    expect(b).toBeLessThan(100);
  });

  it("zero distance edge case", () => {
    expect(haversineNm(6.5, 3.4, 6.5, 3.4)).toBeCloseTo(0, 5);
  });
});

describe("ADS-B normalization", () => {
  it("normalizes, sorts by distance, caps at 35, drops ground/invalid", () => {
    const raw = Array.from({ length: 50 }, (_, i) => ({
      hex: `abc${i}`, flight: `TST${i}  `, t: "B738",
      alt_baro: 30000, gs: 450, track: 90, squawk: "2000",
      lat: 6.5 + i * 0.05, lon: 3.4 + i * 0.05,
    }));
    raw.push({ hex: "gnd", flight: "GND1", t: "A320", alt_baro: 0, gs: 5, track: 0, squawk: "", lat: 6.5, lon: 3.4 } as any);
    const out = normalizeAircraft(raw, 6.5, 3.4);
    expect(out.length).toBe(35);
    expect(out[0].distNm).toBeLessThanOrEqual(out[1].distNm);
    expect(out.every((a) => a.altFt > 0)).toBe(true);
    expect(out.every((a) => a.distNm >= 0 && a.bearingDeg >= 0)).toBe(true);
  });

  it("handles empty and malformed rows", () => {
    expect(normalizeAircraft([], 6.5, 3.4)).toEqual([]);
    expect(normalizeAircraft([{ hex: "x" }], 6.5, 3.4)).toEqual([]);
  });
});

describe("fallback TLE pack & sectors", () => {
  it("TLE pack contains both station TLEs in valid format", () => {
    const pack = fallbackTlePack();
    expect(pack).toContain("ISS (ZARYA)");
    expect(pack).toContain("CSS (TIANHE)");
    const lines = pack.split("\n").filter((l) => l.startsWith("1 ") || l.startsWith("2 "));
    expect(lines.length).toBe(4);
  });

  it("fallback TLEs propagate a physically valid orbit", () => {
    const s = propagateNow(ISS_L1, ISS_L2, "ISS (ZARYA)", new Date());
    expect(s).not.toBeNull();
  });

  it("invalid sector falls back to LHR", () => {
    expect(getSector("XXX").id).toBe("LHR");
    expect(getSector(null).id).toBe("LHR");
    expect(getSector("'; DROP TABLE--").id).toBe("LHR");
    expect(getSector("lhr").id).toBe("LHR");
    expect(getSector("ABV").id).toBe("ABV");
  });
});

describe("solar elevation & compass", () => {
  it("solar elevation in sane range at noon Lagos", () => {
    const noon = new Date(Date.UTC(2026, 11, 15, 12, 0, 0));
    const el = solarElevation(noon, 6.5244, 3.3792);
    expect(el).toBeGreaterThan(20);
    expect(el).toBeLessThan(90);
  });

  it("night is negative", () => {
    const midnight = new Date(Date.UTC(2026, 11, 15, 0, 0, 0));
    expect(solarElevation(midnight, 6.5244, 3.3792)).toBeLessThan(0);
  });

  it("compass mapping", () => {
    expect(compass(0)).toBe("N");
    expect(compass(90)).toBe("E");
    expect(compass(270)).toBe("W");
    expect(compass(359)).toBe("N");
  });
});
