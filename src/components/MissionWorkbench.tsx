import { useEffect, useMemo, useState } from "react";
import { Plane, Download } from "lucide-react";
import {
  computeDispatchFuel, windComponents, computeDroneMission, skyVisibility,
  ROUTE_PRESETS, type RouteKey,
} from "../lib/flightMath";
import { fmtCountdown, type Telemetry } from "../lib/api";

const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const fmtTime = (iso: string, tz = "UTC") =>
  iso ? new Date(iso).toLocaleTimeString("en-GB", { hour12: false, hour: "2-digit", minute: "2-digit", timeZone: tz }) : "—";
const fmtDay = (iso: string, tz = "UTC") =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: tz }) : "";

const CONTINGENCIES = [3, 5, 10];
const TABS = [
  { id: "fuel", idx: "01", label: "FUEL & CROSSWIND" },
  { id: "sky", idx: "02", label: "SKYPASS ORBITS" },
  { id: "drone", idx: "03", label: "DRONE FEASIBILITY" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function MissionWorkbench({ telemetry }: { telemetry: Telemetry | null }) {
  const [tab, setTab] = useState<TabId>("fuel");
  return (
    <div className="instruments">
        <div className="inst-rail" role="tablist" aria-label="Flight instruments">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`inst-tab ${tab === t.id ? "active" : ""}`}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              <span className="idx">{t.idx}</span>{t.label}
            </button>
          ))}
        </div>
        <div className="inst-panel">
          {tab === "fuel" && <FuelTab telemetry={telemetry} />}
          {tab === "sky" && <SkyTab telemetry={telemetry} />}
          {tab === "drone" && <DroneTab telemetry={telemetry} />}
        </div>
      </div>
  );
}

/* ---------------- 01 · Dispatch Fuel & Crosswind ---------------- */

function FuelTab({ telemetry }: { telemetry: Telemetry | null }) {
  const [preset, setPreset] = useState<RouteKey>("los-abv");
  const [wind, setWind] = useState(15);
  const [altNm, setAltNm] = useState(120);
  const [contIdx, setContIdx] = useState(1);
  const [synced, setSynced] = useState(false);

  const p = ROUTE_PRESETS[preset];
  const result = useMemo(
    () => computeDispatchFuel({
      routeNm: p.nm, cruiseKt: p.cruise, burnKgHr: p.burn, maxFuelKg: p.maxFuel,
      headwindKt: wind, alternateNm: altNm, contingencyPct: CONTINGENCIES[contIdx],
    }),
    [p, wind, altNm, contIdx],
  );

  const wxComp = useMemo(() => {
    if (!telemetry) return null;
    return windComponents(telemetry.weather.windDirDeg, telemetry.weather.windKt, 270);
  }, [telemetry]);

  const syncWind = () => {
    if (!telemetry) return;
    const comp = windComponents(telemetry.weather.windDirDeg, telemetry.weather.windKt, 270);
    const hw = Math.max(-60, Math.min(80, Math.round(comp.headwindKt / 5) * 5));
    setWind(hw);
    setSynced(true);
  };

  const pct = (v: number) => `${((v / result.totalKg) * 100).toFixed(2)}%`;
  const hh = Math.floor(result.timeHr), mm = Math.round((result.timeHr - hh) * 60);

  return (
    <div className="inst-grid">
      <div>
        <div className="preset-row" role="group" aria-label="Route presets">
          {(Object.keys(ROUTE_PRESETS) as RouteKey[]).map((k) => (
            <button key={k} className={`preset-btn ${preset === k ? "active" : ""}`} onClick={() => setPreset(k)} aria-pressed={preset === k}>
              {ROUTE_PRESETS[k].label}
            </button>
          ))}
        </div>
        <p className="preset-note">{p.meta}</p>

        <div className="control-row">
          <label htmlFor="wb-wind">Headwind / tailwind</label>
          <input id="wb-wind" type="range" min={-60} max={80} step={5} value={wind} onChange={(e) => { setWind(+e.target.value); setSynced(false); }} />
          <output className="num">{wind >= 0 ? `+${wind} kt head` : `${-wind} kt tail`}</output>
        </div>
        <div className="control-row">
          <label htmlFor="wb-alt">Alternate distance</label>
          <input id="wb-alt" type="range" min={50} max={250} step={10} value={altNm} onChange={(e) => setAltNm(+e.target.value)} />
          <output className="num">{altNm} nm</output>
        </div>
        <div className="control-row">
          <label htmlFor="wb-cont">ICAO contingency</label>
          <input id="wb-cont" type="range" min={0} max={2} step={1} value={contIdx} onChange={(e) => setContIdx(+e.target.value)} />
          <output className="num">{CONTINGENCIES[contIdx]}%{CONTINGENCIES[contIdx] === 5 ? " (ICAO)" : ""}</output>
        </div>

        <button className={`btn-sharp-sm ${synced ? "on" : ""}`} onClick={syncWind} disabled={!telemetry}>
          <Plane size={13} /> {synced ? "LIVE WIND SYNCED" : "SYNC LIVE WIND"}
        </button>
        {wxComp && (
          <p className="preset-note" style={{ marginTop: 14 }}>
            LIVE SECTOR WIND {telemetry!.weather.windKt} KT @ {telemetry!.weather.windDirDeg}° → HEADWIND {wxComp.headwindKt} KT · CROSSWIND {wxComp.crosswindKt} KT (REF 270°)
          </p>
        )}
      </div>

      <div>
        <div className="metric-rows num">
          <div className="mrow"><span className="ml">Ground speed</span><span className="mv">{fmt(result.groundSpeedKt)} kt</span></div>
          <div className="mrow"><span className="ml">Flight time</span><span className="mv">{hh}h {String(mm).padStart(2, "0")}m</span></div>
          <div className="mrow"><span className="ml">Trip fuel</span><span className="mv">{fmt(result.tripKg)} kg</span></div>
          <div className="mrow"><span className="ml">Contingency {CONTINGENCIES[contIdx]}%</span><span className="mv">{fmt(result.contingencyKg)} kg</span></div>
          <div className="mrow"><span className="ml">Alternate</span><span className="mv">{fmt(result.alternateKg)} kg</span></div>
          <div className="mrow"><span className="ml">Final reserve · 30 min</span><span className="mv">{fmt(result.reserveKg)} kg</span></div>
          <div className="mrow"><span className="ml">Total dispatch fuel</span><span className="mv gold">{fmt(result.totalKg)} kg</span></div>
          <div className="mrow"><span className="ml">Usable tank</span><span className="mv">{fmt(p.maxFuel)} kg</span></div>
        </div>
        <div className="stacked-bar" role="img" aria-label="Stacked fuel breakdown">
          <span className="seg seg-trip" style={{ width: pct(result.tripKg) }} />
          <span className="seg seg-cont" style={{ width: pct(result.contingencyKg) }} />
          <span className="seg seg-alt" style={{ width: pct(result.alternateKg) }} />
          <span className="seg seg-res" style={{ width: pct(result.reserveKg) }} />
        </div>
        <div className="bar-legend">
          <span className="l-trip"><i />Trip</span>
          <span className="l-cont"><i />Contingency</span>
          <span className="l-alt"><i />Alternate</span>
          <span className="l-res"><i />Reserve</span>
        </div>
        <div>
          <span className={`verdict ${result.verdict === "DISPATCH CLEAR" ? "go" : "nogo"}`}>
            {result.verdict === "DISPATCH CLEAR" ? "●" : "▲"} {result.verdict} · {fmt(result.tankPct, 1)}% OF TANK
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 02 · SkyPass predictor ---------------- */

function SkyTab({ telemetry }: { telemetry: Telemetry | null }) {
  const [elDeg, setElDeg] = useState(37);
  const [sunEl, setSunEl] = useState(-9);
  const [altKm, setAltKm] = useState(420);
  const sky = useMemo(() => skyVisibility(elDeg, sunEl, altKm), [elDeg, sunEl, altKm]);
  const passes = telemetry?.passes ?? [];
  const tz = telemetry?.sector.tz ?? "UTC";

  const elRad = (elDeg * Math.PI) / 180;
  const cx = 120, cy = 110, r = 90;
  const satX = cx + r * Math.cos(elRad), satY = cy - r * Math.sin(elRad);
  const g = (v: number) => 20 + ((15 - v) / 39) * 84;

  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <div className="intel-title" style={{ marginBottom: 10 }}>
          48H SGP4 PASS SCHEDULE · {telemetry?.sector.name?.toUpperCase() ?? "…"}
          <span className={`tag ${telemetry?.live.tle ? "tag-live" : "tag-gold"}`}>{telemetry?.live.tle ? "LIVE TLE" : "EMBEDDED TLE"}</span>
        </div>
        {passes.length === 0 ? (
          <div className="empty-note">COMPUTING PASS PREDICTIONS…</div>
        ) : (
          <div className="table-scroll" style={{ maxHeight: 260 }}>
            <table className="telemetry">
              <thead>
                <tr><th>Satellite</th><th>Rise</th><th>Peak</th><th>Set</th><th>Max el</th><th>Arc</th><th>Dur</th><th>Sun</th><th>Gate</th></tr>
              </thead>
              <tbody>
                {passes.map((ps, i) => (
                  <tr key={i}>
                    <td style={{ color: "var(--text)" }}>{ps.satellite.replace(" (ZARYA)", "").replace(" (TIANHE)", "")}</td>
                    <td>{fmtDay(ps.riseIso, tz)} {fmtTime(ps.riseIso, tz)}</td>
                    <td>{fmtTime(ps.culmIso, tz)}</td>
                    <td>{fmtTime(ps.setIso, tz)}</td>
                    <td>{ps.culmElDeg}°</td>
                    <td>{ps.arc}</td>
                    <td>{ps.durationMin}m</td>
                    <td>{ps.sunAltDeg}°{ps.sunlit ? " LIT" : " SHDW"}</td>
                    <td>{ps.visible ? <span className="pill-tag gold">VISIBLE</span> : <span className="pill-tag">PASS</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ marginTop: 14 }}>
          <a className="btn-sharp-sm" href="/api/tle-pack" download>
            <Download size={12} /> OFFLINE TLE PACK ↓
          </a>
        </div>
      </div>

      <div className="inst-grid">
        <div>
          <div className="control-row">
            <label htmlFor="sky-el">Max pass elevation</label>
            <input id="sky-el" type="range" min={10} max={90} step={1} value={elDeg} onChange={(e) => setElDeg(+e.target.value)} />
            <output className="num">{elDeg}°</output>
          </div>
          <div className="control-row">
            <label htmlFor="sky-sun">Sun elevation</label>
            <input id="sky-sun" type="range" min={-24} max={15} step={1} value={sunEl} onChange={(e) => setSunEl(+e.target.value)} />
            <output className="num">{sunEl}°</output>
          </div>
          <div className="control-row">
            <label htmlFor="sky-alt">Orbit altitude</label>
            <input id="sky-alt" type="range" min={420} max={550} step={10} value={altKm} onChange={(e) => setAltKm(+e.target.value)} />
            <output className="num">{altKm} km</output>
          </div>
          <div className="metric-rows num" style={{ marginTop: 18 }}>
            <div className="mrow"><span className="ml">Slant range</span><span className="mv">{fmt(sky.slantKm)} km</span></div>
            <div className="mrow"><span className="ml">Shadow edge</span><span className="mv">{sky.shadowThresholdDeg.toFixed(1)}°</span></div>
            <div className="mrow"><span className="ml">Orbital period</span><span className="mv">{fmt(sky.periodMin, 1)} min</span></div>
            <div className="mrow"><span className="ml">Pass duration</span><span className="mv">≈{Math.floor(sky.durationMin)}m {String(Math.round((sky.durationMin % 1) * 60)).padStart(2, "0")}s</span></div>
          </div>
          <span className={`verdict ${sky.state === "visible" ? "go" : "nogo"}`}>
            {sky.state === "visible" ? "● VISIBLE NAKED-EYE" : sky.state === "glare" ? "◇ DAYTIME / GLARE" : "▲ ECLIPSED IN EARTH SHADOW"}
          </span>
        </div>
        <div>
          <svg viewBox="0 0 240 154" role="img" aria-label="Sky dome elevation and Earth shadow simulator" style={{ width: "100%", border: "1px solid var(--hairline-dark)", borderRadius: 2 }}>
            <rect x="10" y="112" width="200" height="18" rx="1" fill="rgba(147,173,255,0.06)" />
            <text x="14" y="124" fontSize="7" fill="var(--text-muted)" fontFamily="var(--font-mono)">EARTH SHADOW</text>
            <path d="M 30 110 A 90 90 0 0 1 210 110" fill="none" stroke="var(--accent)" strokeWidth="1" opacity="0.5" />
            <line x1="10" y1="110" x2="230" y2="110" stroke="var(--border-strong)" strokeWidth="1" />
            <text x="14" y="106" fontSize="7" fill="var(--text-muted)" fontFamily="var(--font-mono)">HORIZON</text>
            <circle cx="120" cy="110" r="3" fill="var(--accent)" />
            <text x="128" y="114" fontSize="7" fill="var(--text-muted)" fontFamily="var(--font-mono)">OBSERVER</text>
            <circle cx={satX.toFixed(1)} cy={satY.toFixed(1)} r="4.5" fill="var(--gold)" />
            <text x={(satX - 12).toFixed(1)} y={(satY - 10).toFixed(1)} fontSize="7" fill="var(--gold)" fontFamily="var(--font-mono)">SAT</text>
            <line x1="222" y1="20" x2="222" y2="104" stroke="var(--border)" strokeWidth="1" />
            <circle cx="222" cy={g(sunEl).toFixed(1)} r="3.5" fill="#E59822" />
            <line x1="216" y1={g(sky.shadowThresholdDeg).toFixed(1)} x2="228" y2={g(sky.shadowThresholdDeg).toFixed(1)} stroke="var(--danger)" strokeWidth="1.5" />
            <text x="212" y="14" fontSize="7" fill="var(--text-muted)" fontFamily="var(--font-mono)">SUN</text>
            <text x="208" y="140" fontSize="7" fill="var(--text-muted)" fontFamily="var(--font-mono)">SHDW</text>
          </svg>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 03 · Drone feasibility ---------------- */

function DroneTab({ telemetry }: { telemetry: Telemetry | null }) {
  const [legKm, setLegKm] = useState(4);
  const [cruise, setCruise] = useState(45);
  const [payload, setPayload] = useState(500);
  const [battery, setBattery] = useState(80);
  const [useWind, setUseWind] = useState(false);

  const windKmh = useWind && telemetry ? +(telemetry.weather.windKt * 1.852).toFixed(1) : 0;
  const result = useMemo(
    () => computeDroneMission({ legKm, cruiseKmh: cruise, payloadG: payload, batteryWh: battery, headwindKmh: windKmh, reservePct: 20 }),
    [legKm, cruise, payload, battery, windKmh],
  );
  const pctOf = (v: number) => `${Math.min(100, (v / Math.max(result.totalWh, battery)) * 100).toFixed(2)}%`;

  return (
    <div className="inst-grid">
      <div>
        <p className="preset-note">CS50X PLANNER · OUT-AND-BACK LEG · 20% RESERVE FLOOR · DISPATCH-GRADE ENERGY MATH ON SMALL UAS</p>
        <div className="control-row">
          <label htmlFor="dr-leg">Leg distance</label>
          <input id="dr-leg" type="range" min={1} max={15} step={0.5} value={legKm} onChange={(e) => setLegKm(+e.target.value)} />
          <output className="num">{legKm} km</output>
        </div>
        <div className="control-row">
          <label htmlFor="dr-cruise">Cruise speed</label>
          <input id="dr-cruise" type="range" min={20} max={80} step={5} value={cruise} onChange={(e) => setCruise(+e.target.value)} />
          <output className="num">{cruise} km/h</output>
        </div>
        <div className="control-row">
          <label htmlFor="dr-payload">Payload</label>
          <input id="dr-payload" type="range" min={0} max={2000} step={100} value={payload} onChange={(e) => setPayload(+e.target.value)} />
          <output className="num">{payload} g</output>
        </div>
        <div className="control-row">
          <label htmlFor="dr-batt">Battery</label>
          <input id="dr-batt" type="range" min={40} max={200} step={10} value={battery} onChange={(e) => setBattery(+e.target.value)} />
          <output className="num">{battery} Wh</output>
        </div>
        <button className={`btn-sharp-sm ${useWind ? "on" : ""}`} onClick={() => setUseWind((v) => !v)} disabled={!telemetry}>
          {useWind ? "●" : "○"} LIVE WIND PENALTY {useWind ? `· ${windKmh} KM/H HEADWIND` : ""}
        </button>
      </div>
      <div>
        <div className="metric-rows num">
          <div className="mrow"><span className="ml">Ground speed</span><span className="mv">{result.groundSpeedKmh} km/h</span></div>
          <div className="mrow"><span className="ml">Flight time</span><span className="mv">{result.flightMin} min</span></div>
          <div className="mrow"><span className="ml">Average power</span><span className="mv">{result.powerW} W</span></div>
          <div className="mrow"><span className="ml">Mission energy</span><span className="mv">{result.usedWh} Wh</span></div>
          <div className="mrow"><span className="ml">20% reserve floor</span><span className="mv">{result.reserveWh} Wh</span></div>
          <div className="mrow"><span className="ml">Required total</span><span className="mv gold">{result.totalWh} Wh</span></div>
          <div className="mrow"><span className="ml">On board</span><span className="mv">{battery} Wh</span></div>
          <div className="mrow"><span className="ml">Margin</span><span className="mv">{result.marginPct}%</span></div>
        </div>
        <div className="stacked-bar" role="img" aria-label="Stacked energy breakdown">
          <span className="seg seg-trip" style={{ width: pctOf(result.usedWh) }} />
          <span className="seg seg-res" style={{ width: pctOf(result.reserveWh) }} />
        </div>
        <div className="bar-legend">
          <span className="l-trip"><i />Mission energy</span>
          <span className="l-res"><i />Reserve floor</span>
        </div>
        <div>
          <span className={`verdict ${result.verdict === "MISSION FEASIBLE" ? "go" : "nogo"}`}>
            {result.verdict === "MISSION FEASIBLE" ? "●" : "▲"} {result.verdict}
          </span>
        </div>
      </div>
    </div>
  );
}

