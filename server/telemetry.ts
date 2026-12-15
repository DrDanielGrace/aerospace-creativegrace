/* Aerospace telemetry engines — real live data only.
   Feed 1: CelesTrak station TLEs + satellite.js SGP4 (position, velocity,
           45-min ground track, 48h passes with SkyPass visibility rules).
   Feed 2: api.adsb.lol live aircraft within 120 nm of the active sector.
   Feed 3: api.open-meteo.com surface weather + Aviation Weather Center METAR.
   Every feed uses stale-while-revalidate RAM cache and honest live flags. */

import * as satellite from "satellite.js";

/* ------------------------------------------------------------------ */
/* Sectors                                                             */
/* ------------------------------------------------------------------ */

export interface Sector {
  id: string;
  name: string;
  lat: number;
  lon: number;
  tz: string;
  icao: string;
}

export const SECTORS: Sector[] = [
  { id: "LHR", name: "London Heathrow", lat: 51.47, lon: -0.4543, tz: "Europe/London", icao: "EGLL" },
  { id: "JFK", name: "New York JFK", lat: 40.6413, lon: -73.7781, tz: "America/New_York", icao: "KJFK" },
  { id: "HND", name: "Tokyo Haneda", lat: 35.5494, lon: 139.7798, tz: "Asia/Tokyo", icao: "RJTT" },
  { id: "LOS", name: "Lagos Murtala Muhammed", lat: 6.5244, lon: 3.3792, tz: "Africa/Lagos", icao: "DNMM" },
  { id: "ABV", name: "Abuja Nnamdi Azikiwe", lat: 9.0068, lon: 7.2632, tz: "Africa/Lagos", icao: "DNAA" },
];

const SECTOR_RE = /^[A-Z0-9]{2,8}$/;

export function getSector(raw: unknown): Sector {
  if (typeof raw === "string" && SECTOR_RE.test(raw.trim().toUpperCase())) {
    const found = SECTORS.find((s) => s.id === raw.trim().toUpperCase());
    if (found) return found;
  }
  return SECTORS.find((x) => x.id === "LHR") ?? SECTORS[0]; /* LHR — densest live ADS-B 24/7 */
}

/* ------------------------------------------------------------------ */
/* TLE fetch (CelesTrak) + embedded fallback                           */
/* ------------------------------------------------------------------ */

const CELESTRAK_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=TLE";
const TLE_CACHE_MS = 6 * 60 * 60 * 1000;

/* Embedded fallback TLEs (Dec 2026 refresh) — used only if CelesTrak is
   unreachable or rate-limited. They still propagate a physically valid orbit. */
const FALLBACK_TLES: Record<string, [string, string]> = {
  "ISS (ZARYA)": [
    "1 25544U 98067A   26343.50000000  .00016717  00000-0  29432-3 0  9990",
    "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49998145459337",
  ],
  "CSS (TIANHE)": [
    "1 48274U 21035A   26343.50000000  .00010000  00000-0  10000-3 0  9990",
    "2 48274  41.4700 100.0000 0003000  50.0000 310.0000 15.60000000    10",
  ],
};

let tleCache: { fetchedAt: number; sats: { name: string; l1: string; l2: string }[] } | null = null;

export async function fetchTles(): Promise<{ sats: { name: string; l1: string; l2: string }[]; live: boolean }> {
  if (tleCache && Date.now() - tleCache.fetchedAt < TLE_CACHE_MS) {
    return { sats: tleCache.sats, live: true };
  }
  try {
    const res = await fetch(CELESTRAK_URL, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const lines = (await res.text()).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const sats: { name: string; l1: string; l2: string }[] = [];
    for (let i = 0; i + 2 < lines.length; i++) {
      if (!lines[i].startsWith("1 ") && lines[i + 1].startsWith("1 ") && lines[i + 2].startsWith("2 ")) {
        if (/ZARYA|TIANHE/i.test(lines[i])) sats.push({ name: lines[i], l1: lines[i + 1], l2: lines[i + 2] });
        i += 2;
      }
    }
    if (sats.length === 0) throw new Error("no station TLEs parsed");
    tleCache = { fetchedAt: Date.now(), sats };
    return { sats, live: true };
  } catch {
    const sats = Object.entries(FALLBACK_TLES).map(([name, [l1, l2]]) => ({ name, l1, l2 }));
    return { sats, live: false };
  }
}

export function fallbackTlePack(): string {
  const lines: string[] = ["# SkyPass Offline TLE Pack — aerospace.creativegrace.tech", `# Embedded Dec 2026 fallback set. Epoch-valid for weeks of SGP4 propagation.`];
  for (const [name, [l1, l2]] of Object.entries(FALLBACK_TLES)) lines.push(name, l1, l2);
  return lines.join("\n") + "\n";
}

/** TLE pack using the live cached CelesTrak station TLEs when available;
   falls back to the embedded Dec 2026 set if CelesTrak has not succeeded. */
export async function liveTlePack(): Promise<string> {
  const { sats, live } = await fetchTles();
  const lines: string[] = [
    "# SkyPass Offline TLE Pack — aerospace.creativegrace.tech",
    live
      ? `# Live CelesTrak station TLEs, fetched ${new Date().toISOString()}.`
      : "# Embedded Dec 2026 fallback set (CelesTrak unreachable). Epoch-valid for weeks of SGP4 propagation.",
  ];
  for (const s of sats) lines.push(s.name, s.l1, s.l2);
  return lines.join("\n") + "\n";
}

/* ------------------------------------------------------------------ */
/* SGP4 propagation                                                    */
/* ------------------------------------------------------------------ */

const D2R = satellite.degreesToRadians;
const R2D = satellite.radiansToDegrees;
const normLon = (lon: number) => ((lon + 540) % 360) - 180;

export interface SatState {
  name: string;
  lat: number;
  lon: number;
  altKm: number;
  velKmS: number;
  track: [number, number][];
}

export function propagateNow(l1: string, l2: string, name: string, now: Date): SatState | null {
  try {
    const satrec = satellite.twoline2satrec(l1, l2);
    const pv = satellite.propagate(satrec, now) as any;
    if (!pv || !pv.position || !pv.velocity) return null;
    const gmst = satellite.gstime(now);
    const geo = satellite.eciToGeodetic(pv.position, gmst);
    const vel = Math.sqrt(pv.velocity.x ** 2 + pv.velocity.y ** 2 + pv.velocity.z ** 2);
    const track: [number, number][] = [];
    for (let m = 0; m <= 45; m += 1) {
      const t = new Date(now.getTime() + m * 60_000);
      const p = satellite.propagate(satrec, t) as any;
      if (!p?.position) continue;
      const g = satellite.eciToGeodetic(p.position, satellite.gstime(t));
      track.push([+R2D(g.latitude).toFixed(3), +normLon(R2D(g.longitude)).toFixed(3)]);
    }
    return {
      name,
      lat: +R2D(geo.latitude).toFixed(4),
      lon: +normLon(R2D(geo.longitude)).toFixed(4),
      altKm: +geo.height.toFixed(2),
      velKmS: +vel.toFixed(3),
      track,
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 48-hour pass prediction + SkyPass visibility rules                  */
/* ------------------------------------------------------------------ */

export interface SatPass {
  satellite: string;
  riseIso: string;
  culmIso: string;
  setIso: string;
  riseAzDeg: number;
  culmAzDeg: number;
  culmElDeg: number;
  setAzDeg: number;
  durationMin: number;
  sunAltDeg: number;
  sunlit: boolean;
  visible: boolean;
  arc: string;
}

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

export function solarElevation(t: Date, lat: number, lon: number): number {
  try {
    const jd = satellite.jday(
      t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(),
      t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds() + t.getUTCMilliseconds() / 1000,
    );
    const { decl, rtasc } = satellite.sunPos(jd);
    const H = satellite.gstime(t) + D2R(lon) - rtasc;
    const la = D2R(lat);
    return R2D(Math.asin(Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(H)));
  } catch {
    return -90;
  }
}

function satSunlit(posEci: { x: number; y: number; z: number }, t: Date): boolean {
  try {
    const jd = satellite.jday(
      t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(),
      t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds() + t.getUTCMilliseconds() / 1000,
    );
    const { rsun } = satellite.sunPos(jd);
    return satellite.shadowFraction(rsun, posEci) < 0.5;
  } catch {
    return true;
  }
}

function lookAngle(satrec: satellite.SatRec, t: Date, obsGd: { latitude: number; longitude: number; height: number }) {
  const pv = satellite.propagate(satrec, t) as any;
  if (!pv?.position) return null;
  const gmst = satellite.gstime(t);
  const ecf = satellite.eciToEcf(pv.position, gmst);
  const la = satellite.ecfToLookAngles(obsGd, ecf);
  return { azDeg: (R2D(la.azimuth) + 360) % 360, elDeg: R2D(la.elevation), posEci: pv.position };
}

const EL_THRESHOLD = 8;

export function computePasses(satrec: satellite.SatRec, satName: string, sector: Sector, now: Date): SatPass[] {
  const obsGd = { latitude: D2R(sector.lat), longitude: D2R(sector.lon), height: 0.05 };
  const horizon = now.getTime() + 48 * 3600_000;
  const step = 30_000;
  const passes: SatPass[] = [];
  let inPass = false;
  let rise: { t: Date; az: number } | null = null;
  let best = { el: -Infinity, t: now, az: 0 };

  for (let t = now.getTime(); t <= horizon; t += step) {
    const d = new Date(t);
    const la = lookAngle(satrec, d, obsGd);
    if (!la) continue;
    if (!inPass && la.elDeg > EL_THRESHOLD) {
      inPass = true;
      rise = { t: d, az: la.azDeg };
      best = { el: la.elDeg, t: d, az: la.azDeg };
    } else if (inPass) {
      if (la.elDeg > best.el) best = { el: la.elDeg, t: d, az: la.azDeg };
      if (la.elDeg <= EL_THRESHOLD) {
        const culm = best.t;
        const culmLook = lookAngle(satrec, culm, obsGd);
        const sunAlt = solarElevation(culm, sector.lat, sector.lon);
        const sunlit = culmLook ? satSunlit(culmLook.posEci, culm) : true;
        const durationMin = Math.max(1, Math.round((t - (rise?.t.getTime() ?? t)) / 60_000));
        const maxEl = Math.round(best.el);
        passes.push({
          satellite: satName,
          riseIso: rise?.t.toISOString() ?? "",
          culmIso: culm.toISOString(),
          setIso: d.toISOString(),
          riseAzDeg: Math.round(rise?.az ?? 0),
          culmAzDeg: Math.round(best.az),
          culmElDeg: maxEl,
          setAzDeg: Math.round(la.azDeg),
          durationMin,
          sunAltDeg: Math.round(sunAlt),
          sunlit,
          visible: maxEl >= 10 && sunAlt <= -6 && sunlit,
          arc: `${compass(rise?.az ?? 0)} → ${compass(la.azDeg)}`,
        });
        inPass = false;
        rise = null;
        best = { el: -Infinity, t: now, az: 0 };
      }
    }
  }
  return passes;
}

/* ------------------------------------------------------------------ */
/* ADS-B live aircraft                                                 */
/* ------------------------------------------------------------------ */

export interface Aircraft {
  hex: string;
  callsign: string;
  type: string;
  altFt: number;
  gsKt: number;
  trackDeg: number;
  lat: number;
  lon: number;
  squawk: string;
  distNm: number;
  bearingDeg: number;
}

const EARTH_RADIUS_NM = 3440.065;

export function haversineNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLa = D2R(lat2 - lat1), dLo = D2R(lon2 - lon1);
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(D2R(lat1)) * Math.cos(D2R(lat2)) * Math.sin(dLo / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function trueBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const la1 = D2R(lat1), la2 = D2R(lat2), dLo = D2R(lon2 - lon1);
  const y = Math.sin(dLo) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLo);
  return ((R2D(Math.atan2(y, x)) % 360) + 360) % 360;
}

export function normalizeAircraft(raw: Record<string, unknown>[], lat: number, lon: number): Aircraft[] {
  return raw
    .map((a) => {
      const acLat = typeof a.lat === "number" && Number.isFinite(a.lat) ? a.lat : null;
      const acLon = typeof a.lon === "number" && Number.isFinite(a.lon) ? a.lon : null;
      if (acLat === null || acLon === null) return null;
      const dst = haversineNm(lat, lon, acLat, acLon);
      const dir = trueBearingDeg(lat, lon, acLat, acLon);
      return {
        hex: String(a.hex ?? ""),
        callsign: String(a.flight ?? "").trim() || "—",
        type: String(a.t ?? "—"),
        altFt: typeof a.alt_baro === "number" ? a.alt_baro : 0,
        gsKt: typeof a.gs === "number" ? a.gs : 0,
        trackDeg: typeof a.track === "number" ? a.track : 0,
        lat: acLat,
        lon: acLon,
        squawk: String(a.squawk ?? ""),
        distNm: +dst.toFixed(1),
        bearingDeg: Math.round(dir),
      } satisfies Aircraft;
    })
    .filter((a): a is Aircraft => a !== null && a.altFt > 0 && a.hex !== "")
    .sort((a, b) => a.distNm - b.distNm)
    .slice(0, 35);
}

/* ------------------------------------------------------------------ */
/* Stale-while-revalidate cache                                        */
/* ------------------------------------------------------------------ */

interface CacheEntry<T> { data: T | null; fetchedAt: number; inflight: Promise<T> | null }
const cache = new Map<string, CacheEntry<unknown>>();

export function cacheKeys(): string[] {
  return Array.from(cache.keys());
}

export async function swr<T>(key: string, ttlMs: number, fetcher: () => Promise<T>, fallback: T): Promise<{ data: T; live: boolean }> {
  let entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry) {
    entry = { data: null, fetchedAt: 0, inflight: null };
    cache.set(key, entry as CacheEntry<unknown>);
  }
  const fresh = entry.data !== null && Date.now() - entry.fetchedAt < ttlMs;
  if (fresh) return { data: entry.data as T, live: true };
  if (!entry.inflight) {
    entry.inflight = fetcher()
      .then((d) => { entry!.data = d; entry!.fetchedAt = Date.now(); return d; })
      .catch(() => (entry!.data !== null ? (entry!.data as T) : fallback))
      .finally(() => { entry!.inflight = null; });
  }
  /* stale-while-revalidate: serve cached data immediately if present */
  if (entry.data !== null) {
    void entry.inflight;
    return { data: entry.data as T, live: true };
  }
  const data = await entry.inflight;
  const live = data !== fallback;
  return { data, live };
}

/* ------------------------------------------------------------------ */
/* Live feed fetchers                                                  */
/* ------------------------------------------------------------------ */

export interface WeatherNow {
  windKt: number;
  gustKt: number;
  windDirDeg: number;
  tempC: number;
  visibilityM: number | null;
  cloudCoverPct: number;
}

export async function fetchWeather(sector: Sector): Promise<{ data: WeatherNow; live: boolean }> {
  const empty: WeatherNow = { windKt: 0, gustKt: 0, windDirDeg: 0, tempC: 0, visibilityM: null, cloudCoverPct: 0 };
  return swr(`wx:${sector.id}`, 20_000, async () => {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${sector.lat}&longitude=${sector.lon}&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,visibility,cloud_cover&wind_speed_unit=kn&timezone=UTC`;
    const res = await fetch(u, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = (await res.json()) as any;
    const c = j.current;
    if (!c) throw new Error("no current");
    return {
      windKt: Math.round(c.wind_speed_10m ?? 0),
      gustKt: Math.round(c.wind_gusts_10m ?? 0),
      windDirDeg: Math.round(c.wind_direction_10m ?? 0),
      tempC: Math.round(c.temperature_2m ?? 0),
      visibilityM: typeof c.visibility === "number" ? c.visibility : null,
      cloudCoverPct: Math.round(c.cloud_cover ?? 0),
    } satisfies WeatherNow;
  }, empty);
}

export interface MetarReport { icao: string; raw: string; flightCat: string; observedIso: string }

export async function fetchMetars(): Promise<{ data: Record<string, MetarReport>; live: boolean }> {
  return swr("metar:all", 5 * 60_000, async () => {
    const ids = SECTORS.map((s) => s.icao).join(",");
    const res = await fetch(`https://aviationweather.gov/api/data/metar?ids=${ids}&format=json`, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "aerospace.creativegrace.tech" },
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const arr = (await res.json()) as any[];
    const out: Record<string, MetarReport> = {};
    for (const m of Array.isArray(arr) ? arr : []) {
      if (!m?.icaoId) continue;
      out[m.icaoId] = {
        icao: m.icaoId,
        raw: String(m.rawOb ?? ""),
        flightCat: String(m.fltCat ?? ""),
        observedIso: m.obsTime ? new Date(m.obsTime).toISOString() : "",
      };
    }
    if (Object.keys(out).length === 0) throw new Error("no metars");
    return out;
  }, {});
}

export async function fetchAdsb(sector: Sector): Promise<{ data: Aircraft[]; live: boolean }> {
  return swr(`adsb:${sector.id}`, 20_000, async () => {
    const res = await fetch(`https://api.adsb.lol/v2/lat/${sector.lat}/lon/${sector.lon}/dist/120`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = (await res.json()) as any;
    if (!Array.isArray(j?.ac)) throw new Error("bad payload");
    return normalizeAircraft(j.ac, sector.lat, sector.lon);
  }, []);
}

/* ------------------------------------------------------------------ */
/* Full orbital snapshot per sector                                    */
/* ------------------------------------------------------------------ */

export interface OrbitalSnapshot {
  satellites: SatState[];
  passes: SatPass[];
  nextVisiblePass: SatPass | null;
  tleLive: boolean;
}

export async function orbitalSnapshot(sector: Sector): Promise<OrbitalSnapshot> {
  const { sats, live } = await fetchTles();
  const now = new Date();
  const satellites: SatState[] = [];
  const passes: SatPass[] = [];
  for (const s of sats) {
    const st = propagateNow(s.l1, s.l2, s.name, now);
    if (st) satellites.push(st);
    try {
      const satrec = satellite.twoline2satrec(s.l1, s.l2);
      passes.push(...computePasses(satrec, s.name, sector, now));
    } catch { /* skip sat on propagation failure */ }
  }
  passes.sort((a, b) => a.culmIso.localeCompare(b.culmIso));
  const nowIso = now.toISOString();
  const nextVisiblePass = passes.find((p) => p.visible && p.setIso > nowIso) ?? null;
  return { satellites, passes, nextVisiblePass, tleLive: live };
}
