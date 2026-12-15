/* Client telemetry API hooks — plain fetch + SSE with fallback polling. */

export interface Telemetry {
  sector: { id: string; name: string; lat: number; lon: number; tz: string; icao: string };
  fetchedAt: string;
  live: { tle: boolean; adsb: boolean; weather: boolean; metar: boolean; launches: boolean; faa: boolean };
  satellites: { name: string; lat: number; lon: number; altKm: number; velKmS: number; track: [number, number][] }[];
  passes: SatPassT[];
  nextVisiblePass: SatPassT | null;
  aircraft: AircraftT[];
  weather: { windKt: number; gustKt: number; windDirDeg: number; tempC: number; visibilityM: number | null; cloudCoverPct: number };
  metar: { icao: string; raw: string; flightCat: string; observedIso: string } | null;
  ops: {
    launches: { name: string; provider: string; rocket: string; pad: string; location: string; netIso: string; statusAbbrev: string }[];
    faaAlerts: { airport: string; type: string; reason: string; avgDelay: string }[];
  };
}

export interface SatPassT {
  satellite: string; riseIso: string; culmIso: string; setIso: string;
  riseAzDeg: number; culmAzDeg: number; culmElDeg: number; setAzDeg: number;
  durationMin: number; sunAltDeg: number; sunlit: boolean; visible: boolean; arc: string;
}

export interface AircraftT {
  hex: string; callsign: string; type: string; altFt: number; gsKt: number;
  trackDeg: number; lat: number; lon: number; squawk: string; distNm: number; bearingDeg: number;
}

export async function fetchTelemetry(sector: string): Promise<Telemetry> {
  const res = await fetch(`/api/telemetry?sector=${encodeURIComponent(sector)}`);
  if (!res.ok) throw new Error(`telemetry http ${res.status}`);
  return (await res.json()) as Telemetry;
}

export function streamTelemetry(sector: string, onData: (t: Telemetry) => void): () => void {
  let es: EventSource | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const startPoll = () => {
    if (pollTimer) return;
    const tick = async () => {
      try { onData(await fetchTelemetry(sector)); } catch { /* transient */ }
    };
    void tick();
    pollTimer = setInterval(tick, 15_000);
  };

  try {
    es = new EventSource(`/api/stream?sector=${encodeURIComponent(sector)}`);
    es.onmessage = (ev) => {
      try { onData(JSON.parse(ev.data) as Telemetry); } catch { /* malformed frame */ }
    };
    es.onerror = () => {
      es?.close();
      es = null;
      if (!stopped) startPoll();
    };
  } catch {
    startPoll();
  }

  return () => {
    stopped = true;
    es?.close();
    if (pollTimer) clearInterval(pollTimer);
  };
}

export const fmtCountdown = (iso: string, now: number): string => {
  const ms = new Date(iso).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return "T−00:00:00";
  const s = Math.floor(ms / 1000);
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hh >= 100 ? `T−${hh}h ${pad(mm)}m` : `T−${pad(hh)}:${pad(mm)}:${pad(ss)}`;
};
