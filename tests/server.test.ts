import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { createServer } from "../server/index";
import { parseNasXml } from "../server/ops";

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address() as { port: number };
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
});

describe("GET /health", () => {
  it("returns service status with sector count and cache keys", async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.ok).toBe(true);
    expect(j.service).toBe("aerospace.creativegrace.tech");
    expect(j.sectorCount).toBe(5);
    expect(typeof j.uptimeSec).toBe("number");
    expect(Array.isArray(j.cacheKeys)).toBe(true);
  });

  it("serves uncompressed JSON when Accept-Encoding omits gzip", async () => {
    const res = await fetch(`${base}/health`, { headers: { "Accept-Encoding": "identity" } });
    expect(res.headers.get("content-encoding")).toBeNull();
    const text = await res.text();
    expect(() => JSON.parse(text)).not.toThrow();
    expect(JSON.parse(text).ok).toBe(true);
  });

  it("serves gzip when client accepts it", async () => {
    const res = await fetch(`${base}/health`, { headers: { "Accept-Encoding": "gzip" } });
    expect(res.headers.get("content-encoding")).toBe("gzip");
    const j = await res.json();
    expect(j.ok).toBe(true);
  });

  it("sets security headers", async () => {
    const res = await fetch(`${base}/health`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("permissions-policy")).toBe("camera=(), microphone=()");
  });
});

describe("GET /api/telemetry", () => {
  it("returns full sector snapshot with honest live flags", async () => {
    const res = await fetch(`${base}/api/telemetry?sector=LOS`, { signal: AbortSignal.timeout(15000) });
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.sector.id).toBe("LOS");
    expect(j.sector.icao).toBe("DNMM");
    expect(typeof j.live.tle).toBe("boolean");
    expect(typeof j.live.adsb).toBe("boolean");
    expect(typeof j.live.weather).toBe("boolean");
    expect(typeof j.live.launches).toBe("boolean");
    expect(typeof j.live.faa).toBe("boolean");
    expect(Array.isArray(j.satellites)).toBe(true);
    expect(Array.isArray(j.passes)).toBe(true);
    expect(Array.isArray(j.aircraft)).toBe(true);
    expect(j.ops).toHaveProperty("launches");
    expect(j.ops).toHaveProperty("faaAlerts");
    expect(j.weather).toHaveProperty("windKt");
  }, 20000);

  it("SGP4 positions are physically valid regardless of TLE source", async () => {
    const res = await fetch(`${base}/api/telemetry?sector=LOS`, { signal: AbortSignal.timeout(15000) });
    const j = await res.json();
    expect(j.satellites.length).toBeGreaterThanOrEqual(2);
    for (const s of j.satellites) {
      expect(s.altKm).toBeGreaterThan(300);
      expect(s.velKmS).toBeGreaterThan(6.5);
      expect(Math.abs(s.lat)).toBeLessThanOrEqual(52);
    }
  }, 20000);

  it("invalid sector falls back to LHR", async () => {
    const res = await fetch(`${base}/api/telemetry?sector=ZZZZ` , { signal: AbortSignal.timeout(15000) });
    const j = await res.json();
    expect(j.sector.id).toBe("LHR");
  }, 20000);

  it("valid non-default sector is honored", async () => {
    const res = await fetch(`${base}/api/telemetry?sector=LHR`, { signal: AbortSignal.timeout(15000) });
    const j = await res.json();
    expect(j.sector.id).toBe("LHR");
    expect(j.sector.icao).toBe("EGLL");
  }, 20000);
});

describe("GET /api/tle-pack", () => {
  it("serves plain-text TLE attachment", async () => {
    const res = await fetch(`${base}/api/tle-pack`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(res.headers.get("content-disposition")).toContain("skypass-tle-pack.txt");
    const text = await res.text();
    expect(text).toContain("ZARYA");
    expect(text).toMatch(/1 25544U/);
    expect(text).toContain("TIANHE");
  });
});

describe("parseNasXml — defensive FAA XML parsing", () => {
  it("parses delay entries", () => {
    const xml = `<AIRPORT_STATUS><Delay_type><ARPT><![CDATA[EWR]]></ARPT><Ground_Stop>yes</Ground_Stop><Reason><![CDATA[WEATHER]]></Reason><Avg_Delay>45 minutes</Avg_Delay></Delay_type></AIRPORT_STATUS>`;
    const alerts = parseNasXml(xml);
    expect(alerts.length).toBe(1);
    expect(alerts[0].airport).toBe("EWR");
    expect(alerts[0].type).toBe("GROUND STOP");
  });

  it("never throws on malformed XML", () => {
    expect(parseNasXml("not xml at all")).toEqual([]);
    expect(parseNasXml("<Delay_type><ARPT>incomplete")).toEqual([]);
    expect(parseNasXml("")).toEqual([]);
  });
});
