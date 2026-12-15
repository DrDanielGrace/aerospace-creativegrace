/* Spaceflight & airport ops feeds — real live data only.
   Launch Library 2.3.0 upcoming launches (10 min SWR cache) and FAA NAS
   Status airport delays (5 min cache, XML parsed defensively).
   On upstream failure: honest live:false empty payloads, never fabricated. */

import { swr } from "./telemetry";

export interface Launch {
  name: string;
  provider: string;
  rocket: string;
  pad: string;
  location: string;
  netIso: string;
  statusAbbrev: string;
}

export async function fetchLaunches(): Promise<{ data: Launch[]; live: boolean }> {
  return swr("launches:upcoming", 10 * 60_000, async () => {
    const res = await fetch("https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=6", {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "aerospace.creativegrace.tech" },
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = (await res.json()) as any;
    if (!Array.isArray(j?.results)) throw new Error("bad payload");
    const out: Launch[] = j.results.slice(0, 6).map((r: any) => ({
      name: String(r.mission?.name ?? r.name ?? "Unknown mission"),
      provider: String(r.launch_service_provider?.name ?? "—"),
      rocket: String(r.rocket?.configuration?.name ?? "—"),
      pad: String(r.pad?.name ?? "—"),
      location: String(r.pad?.location?.name ?? "—"),
      netIso: r.net ? new Date(r.net).toISOString() : "",
      statusAbbrev: String(r.status?.abbrev ?? "TBD"),
    }));
    if (out.length === 0) throw new Error("no launches");
    return out;
  }, []);
}

export interface FaaAlert {
  airport: string;
  type: string;
  reason: string;
  avgDelay: string;
}

export async function fetchFaaStatus(): Promise<{ data: FaaAlert[]; live: boolean }> {
  return swr("faa:nas", 5 * 60_000, async () => {
    const res = await fetch("https://nasstatus.faa.gov/api/airport-status-information", {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "aerospace.creativegrace.tech" },
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const xml = await res.text();
    return parseNasXml(xml);
  }, []);
}

/** Defensive NAS XML parse — never throws on malformed input. */
export function parseNasXml(xml: string): FaaAlert[] {
  const alerts: FaaAlert[] = [];
  try {
    const delays = xml.match(/<Delay_type>[\s\S]*?<\/Delay_type>/g) ?? [];
    for (const block of delays.slice(0, 12)) {
      const pick = (tag: string) => {
        const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
        return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : "";
      };
      const airport = pick("ARPT");
      const groundStop = pick("Ground_Stop") || "";
      const groundDelay = pick("Ground_Delay") || "";
      const arrDep = pick("Arrival_Departure") || "";
      const type = groundStop ? "GROUND STOP" : groundDelay ? "GROUND DELAY" : arrDep ? "ARR/DEP DELAY" : "DELAY";
      alerts.push({
        airport: airport || "—",
        type,
        reason: pick("Reason") || "—",
        avgDelay: pick("Avg_Delay") || pick("Average_Delay") || "—",
      });
    }
  } catch {
    return [];
  }
  return alerts.filter((a) => a.airport !== "—").slice(0, 8);
}
