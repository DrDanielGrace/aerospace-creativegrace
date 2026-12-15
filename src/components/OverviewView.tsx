import { useEffect, useState } from "react";
import GlobalFlightMap from "./GlobalFlightMap";
import { fmtCountdown, type AircraftT, type Telemetry } from "../lib/api";
import type { ViewId } from "./TopBar";

const HUB_MATRIX = [
  { id: "LHR", name: "London Heathrow", icao: "EGLL", tz: "Europe/London", lat: "51.47°N", lon: "0.45°W" },
  { id: "JFK", name: "New York JFK", icao: "KJFK", tz: "America/New_York", lat: "40.64°N", lon: "73.78°W" },
  { id: "HND", name: "Tokyo Haneda", icao: "RJTT", tz: "Asia/Tokyo", lat: "35.55°N", lon: "139.78°E" },
  { id: "LOS", name: "Lagos Murtala Muhammed", icao: "DNMM", tz: "Africa/Lagos", lat: "6.52°N", lon: "3.38°E" },
  { id: "ABV", name: "Abuja Nnamdi Azikiwe", icao: "DNAA", tz: "Africa/Lagos", lat: "9.01°N", lon: "7.26°E" },
];

const LIVE_SYSTEMS = [
  {
    title: "RunwayGuard-RT", platform: "QNX 8.0",
    desc: "Microkernel runway-incursion arbiter — 7/7 attacks defeated on real QEMU hardware.",
    url: "https://hackathon.creativegrace.tech/runwayguard/",
  },
  {
    title: "HoldShort-SOL", platform: "Solana",
    desc: "6-rule pre-trade safety arbiter for aerospace tokenized stocks — SHA-256 black box.",
    url: "https://hackathon.creativegrace.tech/holdshort-sol/",
  },
  {
    title: "Hold Short", platform: "Aerospace Ops",
    desc: "Live operations & prediction-market intelligence desk — launches, delays, airport ops.",
    url: "https://hs.creativegrace.tech/",
  },
  {
    title: "SkyBurn", platform: "Avionics Cockpit",
    desc: "Live SGP4 orbital tracking + ADS-B surveillance cockpit streaming over SSE.",
    url: "https://hackathon.creativegrace.tech/openui/skyburn/",
  },
];

const fmtTime = (iso: string, tz = "UTC") =>
  new Date(iso).toLocaleTimeString("en-GB", { hour12: false, hour: "2-digit", minute: "2-digit", timeZone: tz });
const fmtDay = (iso: string, tz = "UTC") =>
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: tz });

export default function OverviewView({
  telemetry, sector, onSectorChange, selected, onSelect, onView, onPinFlight,
}: {
  telemetry: Telemetry | null;
  sector: string;
  onSectorChange: (s: string) => void;
  selected: AircraftT | null;
  onSelect: (a: AircraftT | null) => void;
  onView: (v: ViewId) => void;
  onPinFlight: (a: AircraftT) => void;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const ac = telemetry?.aircraft ?? [];
  const wx = telemetry?.weather;
  const iss = telemetry?.satellites.find((s) => /ZARYA/i.test(s.name)) ?? telemetry?.satellites[0];
  const nextPass = telemetry?.nextVisiblePass ?? telemetry?.passes?.find((p) => new Date(p.setIso).getTime() > now) ?? null;
  const nextLaunch = telemetry?.ops.launches?.find((l) => l.netIso && new Date(l.netIso).getTime() > now) ?? null;
  const faa = telemetry?.ops.faaAlerts ?? [];
  const icao = telemetry?.sector.icao ?? "—";

  /* altitude distribution for the segmented bar */
  const low = ac.filter((a) => a.altFt < 10000).length;
  const mid = ac.filter((a) => a.altFt >= 10000 && a.altFt < 25000).length;
  const high = ac.filter((a) => a.altFt >= 25000).length;
  const total = Math.max(1, ac.length);

  return (
    <div className="view-overview">
      {/* header strip */}
      <div className="dash-head">
        <div>
          <h1 className="dash-title">Aerospace Command</h1>
          <p className="dash-sub">Live airspace radar, orbital mechanics, and dispatch engineering.</p>
        </div>
        <div className="dash-actions">
          <a className="btn-ghost" href="/api/tle-pack" download>Download TLE Pack</a>
          <button className="btn-primary" onClick={() => onView("deck")}>Open Flight Deck →</button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label"><span className="kpi-ico ico-cobalt" />Active Airspace · {telemetry?.sector.id ?? sector}</div>
          <div className="kpi-num num">{ac.length || "—"}</div>
          <div className="kpi-sub num">{ac[0] ? `Nearest ${ac[0].callsign} · ${ac[0].distNm} nm` : "Live ADS-B network"}</div>
          <div className="alt-bar" aria-hidden="true">
            <span className="ab-low" style={{ width: `${(low / total) * 100}%` }} />
            <span className="ab-mid" style={{ width: `${(mid / total) * 100}%` }} />
            <span className="ab-high" style={{ width: `${(high / total) * 100}%` }} />
          </div>
          <div className="alt-legend num"><span>‹10k {low}</span><span>10–25k {mid}</span><span>›25k {high}</span></div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label"><span className="kpi-ico ico-gold" />ISS Live Orbit</div>
          <div className="kpi-num num">{iss ? `${iss.altKm.toFixed(0)} km` : "—"}</div>
          <div className="kpi-sub num">{iss ? `${iss.velKmS.toFixed(2)} km/s · ${iss.lat.toFixed(1)}° / ${iss.lon.toFixed(1)}°` : "SGP4 propagation"}</div>
          {nextPass && <div className="kpi-pill gold num">Next pass {fmtCountdown(nextPass.riseIso, now)}</div>}
        </div>

        <div className="kpi-card">
          <div className="kpi-label"><span className="kpi-ico ico-emerald" />Sector Wind · {icao}</div>
          <div className="kpi-num num">
            {wx ? `${wx.windKt} kt` : "—"}
            {wx && (
              <svg className="wind-arrow" width="22" height="22" viewBox="0 0 24 24" style={{ transform: `rotate(${wx.windDirDeg}deg)` }}>
                <path d="M12 3 L16 15 L12 12.5 L8 15 Z" fill="currentColor" />
              </svg>
            )}
          </div>
          <div className="kpi-sub num">{wx ? `@ ${wx.windDirDeg}° · gusts ${wx.gustKt} kt` : "Open-Meteo"}</div>
          {telemetry?.metar?.flightCat && <div className="kpi-pill emerald num">{telemetry.metar.flightCat}</div>}
        </div>

        <div className="kpi-card">
          <div className="kpi-label"><span className="kpi-ico ico-cobalt" />{nextLaunch ? "Next Orbital Launch" : "Next SkyPass Window"}</div>
          <div className="kpi-num kpi-name">{nextLaunch ? nextLaunch.name.split(" | ")[0] : nextPass ? nextPass.satellite.replace(" (ZARYA)", "") : "—"}</div>
          {nextLaunch ? (
            <>
              <div className="kpi-sub num">{nextLaunch.provider} · {nextLaunch.rocket}</div>
              <div className="kpi-pill gold num">{fmtCountdown(nextLaunch.netIso, now)}</div>
            </>
          ) : nextPass ? (
            <>
              <div className="kpi-sub num">{nextPass.culmElDeg}° max elevation</div>
              <div className="kpi-pill gold num">{fmtCountdown(nextPass.riseIso, now)}</div>
            </>
          ) : null}
        </div>
      </div>

      {/* bento grid */}
      <div className="bento">
        <div className="bento-map">
          <GlobalFlightMap
            telemetry={telemetry}
            sector={sector}
            onSectorChange={onSectorChange}
            selected={selected}
            onSelect={onSelect}
          />

          <div className="map-subrow">
            <div className="subrow-card">
              <div className="feed-head"><span>Next Orbital Passes</span><span className="feed-badge num">SGP4</span></div>
              {(telemetry?.passes ?? []).slice(0, 4).map((p, i) => (
                <div className="pass-row" key={i}>
                  <span className="pass-sat">{p.satellite.replace(" (ZARYA)", "").replace(" (TIANHE)", "")}</span>
                  <span className="pass-time">{fmtDay(p.riseIso, telemetry?.sector.tz)} {fmtTime(p.riseIso, telemetry?.sector.tz)}</span>
                  <span className="pass-el">{p.culmElDeg}°</span>
                  <span className="pass-arc">{p.arc}</span>
                  {p.visible
                    ? <span className="pill-tag gold">VISIBLE</span>
                    : <span className="pill-tag">{p.sunlit ? "SUNLIT" : "PASS"}</span>}
                </div>
              ))}
              {(telemetry?.passes?.length ?? 0) === 0 && <div className="empty-note">Computing pass predictions…</div>}
              <button className="pass-link" onClick={() => onView("deck")}>SKYPASS ORBITS →</button>
            </div>

            <div className="subrow-card">
              <div className="feed-head"><span>Active Hub Matrix</span><span className="feed-badge num">5 GND STNS</span></div>
              {HUB_MATRIX.map((h) => (
                <button key={h.id} className={`hub-row num ${h.id === sector ? "active" : ""}`} onClick={() => onSectorChange(h.id)} aria-pressed={h.id === sector}>
                  <span className="hub-code">{h.id}</span>
                  <span className="hub-meta">
                    <span className="hub-name">{h.name}</span>
                    <span className="hub-detail">{h.icao} · {h.tz}</span>
                  </span>
                  <span className="hub-coords">{h.lat}<br />{h.lon}</span>
                </button>
              ))}
              {iss && (
                <div className="hub-footer">ISS <b>{iss.altKm.toFixed(0)} KM · {iss.velKmS.toFixed(2)} KM/S</b> · SGP4 LIVE PROPAGATION</div>
              )}
            </div>
          </div>
        </div>

        <div className="bento-feed">
          {/* live flights */}
          <div className="feed-card">
            <div className="feed-head">
              <span>Live Flights</span>
              <span className="feed-badge num">{ac.length} TRK</span>
            </div>
            <div className="flight-list">
              {ac.slice(0, 8).map((a) => (
                <button key={a.hex} className={`flight-row num ${selected?.hex === a.hex ? "selected" : ""}`} onClick={() => onPinFlight(a)}>
                  <span className="fr-cs">{a.callsign}</span>
                  {a.type && <span className="fr-type">{a.type}</span>}
                  <span className="fr-meta">{(a.altFt / 100).toFixed(0)}00 ft · {Math.round(a.gsKt)} kt</span>
                  <span className="fr-dist">{a.distNm} nm</span>
                </button>
              ))}
              {ac.length === 0 && <div className="empty-note">Sector quiet — try LHR or JFK</div>}
            </div>
          </div>

          {/* weather & airport ops */}
          <div className="feed-card">
            <div className="feed-head"><span>Weather &amp; Ops</span><span className="feed-badge num">{icao}</span></div>
            {wx && (
              <div className="wx-mini num">
                <div><strong>{wx.windKt} kt</strong><span>Wind {wx.windDirDeg}°</span></div>
                <div><strong>{wx.gustKt} kt</strong><span>Gusts</span></div>
                <div><strong>{wx.tempC}°C</strong><span>Temp</span></div>
                <div><strong>{wx.visibilityM != null ? `${(wx.visibilityM / 1000).toFixed(0)} km` : "—"}</strong><span>Vis</span></div>
              </div>
            )}
            {telemetry?.metar && <div className="metar-strip num">{telemetry.metar.raw}</div>}
            {faa.length > 0 && (
              <div className="faa-chips">
                {faa.slice(0, 4).map((f, i) => (
                  <span key={i} className="faa-chip num" title={f.reason}>{f.airport} · {f.type}{f.avgDelay !== "—" ? ` · ${f.avgDelay}` : ""}</span>
                ))}
              </div>
            )}
          </div>

          {/* launches */}
          {(telemetry?.ops.launches?.length ?? 0) > 0 && (
            <div className="feed-card">
              <div className="feed-head"><span>Upcoming Launches</span><span className="feed-badge live num">LIVE</span></div>
              {telemetry!.ops.launches.slice(0, 3).map((l, i) => (
                <div className="launch-mini num" key={i}>
                  <div className="lm-top"><span className="lm-name">{l.name}</span><span className="lm-t gold">{fmtCountdown(l.netIso, now)}</span></div>
                  <div className="lm-meta">{l.provider} · {l.rocket}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* live aerospace systems strip */}
      <div className="live-strip">
        <div className="live-strip-head">
          <div className="live-strip-title"><span className="dot" /> LIVE AEROSPACE SYSTEMS · IN PRODUCTION</div>
          <button className="btn-ghost" style={{ padding: "7px 13px", fontSize: 12 }} onClick={() => onView("fleet")}>View All 7 Systems →</button>
        </div>
        <div className="live-strip-grid">
          {LIVE_SYSTEMS.map((s) => (
            <a key={s.title} className="ls-card" href={s.url} target="_blank" rel="noopener noreferrer">
              <span className="ls-platform">{s.platform}</span>
              <span className="ls-live"><span className="dot" />LIVE</span>
              <div className="ls-title">{s.title}</div>
              <div className="ls-desc">{s.desc}</div>
              <div className="ls-cta">LAUNCH ↗</div>
            </a>
          ))}
        </div>
      </div>

      {/* quick access strip */}
      <div className="quick-strip">
        <button className="quick-card" onClick={() => onView("deck")}>
          <div className="qc-kicker">Flight Deck</div>
          <div className="qc-title">Fuel, crosswind &amp; 48h orbit passes</div>
          <div className="qc-cta">Open calculators →</div>
        </button>
        <button className="quick-card" onClick={() => onView("fleet")}>
          <div className="qc-kicker">Fleet</div>
          <div className="qc-title">7 shipped systems · 4 live</div>
          <div className="qc-cta">Explore builds →</div>
        </button>
        <a className="quick-card" href="https://medium.com/@danielgrace" target="_blank" rel="noopener noreferrer">
          <div className="qc-kicker">Essay</div>
          <div className="qc-title">The Mathematics of Flight</div>
          <div className="qc-cta">Read on Medium ↗</div>
        </a>
      </div>
    </div>
  );
}
