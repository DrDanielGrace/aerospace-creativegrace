import { useState } from "react";
import RadarScope from "./RadarScope";
import type { AircraftT, Telemetry } from "../lib/api";

type SortKey = "callsign" | "altFt" | "gsKt" | "distNm";

export default function RadarView({
  telemetry, selected, onSelect,
}: {
  telemetry: Telemetry | null;
  selected: AircraftT | null;
  onSelect: (a: AircraftT | null) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("distNm");
  const [asc, setAsc] = useState(true);

  const ac = [...(telemetry?.aircraft ?? [])].sort((a, b) => {
    const va = a[sortKey], vb = b[sortKey];
    const cmp = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
    return asc ? cmp : -cmp;
  });
  const faa = telemetry?.ops.faaAlerts ?? [];

  const sort = (k: SortKey) => {
    if (k === sortKey) setAsc(!asc);
    else { setSortKey(k); setAsc(true); }
  };

  return (
    <div className="view-radar">
      <div className="dash-head">
        <div>
          <h1 className="dash-title">Live Radar</h1>
          <p className="dash-sub">{telemetry?.sector.name ?? "—"} · 120 nm primary surveillance · live ADS-B</p>
        </div>
        <span className="feed-badge live num">{ac.length} TRACKS</span>
      </div>

      <div className="radar-layout">
        <div className="radar-main">
          <RadarScope telemetry={telemetry} selected={selected} onSelect={onSelect} />
        </div>

        <div className="radar-side">
          {selected ? (
            <div className="feed-card sel-card">
              <div className="feed-head">
                <span className="num">{selected.callsign}</span>
                <button className="layer-chip" onClick={() => onSelect(null)}>Close</button>
              </div>
              <div className="sel-grid num">
                <div><span>Altitude</span><strong>{selected.altFt.toLocaleString()} ft</strong></div>
                <div><span>Ground speed</span><strong>{Math.round(selected.gsKt)} kt</strong></div>
                <div><span>Heading</span><strong>{Math.round(selected.trackDeg)}°</strong></div>
                <div><span>Distance</span><strong>{selected.distNm} nm</strong></div>
                <div><span>Bearing</span><strong>{Math.round(selected.bearingDeg)}°</strong></div>
                <div><span>Squawk</span><strong>{selected.squawk || "—"}</strong></div>
                <div><span>Type</span><strong>{selected.type || "—"}</strong></div>
                <div><span>Position</span><strong>{selected.lat.toFixed(3)}° / {selected.lon.toFixed(3)}°</strong></div>
              </div>
              {/* heading compass dial */}
              <div className="compass num">
                <svg viewBox="0 0 100 100" width="96" height="96">
                  <circle cx="50" cy="50" r="44" fill="none" stroke="var(--hairline)" strokeWidth="1" />
                  <text x="50" y="14" textAnchor="middle" className="compass-n">N</text>
                  <g transform={`rotate(${selected.trackDeg} 50 50)`}>
                    <path d="M50 20 L55 56 L50 50 L45 56 Z" fill="var(--gold)" />
                  </g>
                  <text x="50" y="54" textAnchor="middle" className="compass-hdg">{Math.round(selected.trackDeg)}°</text>
                </svg>
              </div>
            </div>
          ) : (
            <div className="feed-card sel-card">
              <div className="feed-head"><span>Target Inspector</span></div>
              <div className="empty-note">Click any aircraft blip or table row</div>
            </div>
          )}

          <div className="feed-card">
            <div className="feed-head"><span>METAR · {telemetry?.sector.icao ?? "—"}</span></div>
            {telemetry?.metar && <div className="metar-strip num">{telemetry.metar.raw}</div>}
            {faa.length > 0 && (
              <div className="faa-chips">
                {faa.slice(0, 5).map((f, i) => (
                  <span key={i} className="faa-chip num" title={f.reason}>{f.airport} · {f.type}{f.avgDelay !== "—" ? ` · ${f.avgDelay}` : ""}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* sortable aircraft table */}
      <div className="feed-card table-card">
        <div className="feed-head"><span>All Aircraft</span><span className="feed-badge num">{ac.length}</span></div>
        <div className="table-scroll">
          <table className="actable num">
            <thead>
              <tr>
                <th onClick={() => sort("callsign")}>Callsign {sortKey === "callsign" ? (asc ? "↑" : "↓") : ""}</th>
                <th>Type</th>
                <th onClick={() => sort("altFt")}>Altitude {sortKey === "altFt" ? (asc ? "↑" : "↓") : ""}</th>
                <th onClick={() => sort("gsKt")}>Speed {sortKey === "gsKt" ? (asc ? "↑" : "↓") : ""}</th>
                <th>Heading</th>
                <th onClick={() => sort("distNm")}>Distance {sortKey === "distNm" ? (asc ? "↑" : "↓") : ""}</th>
                <th>Squawk</th>
              </tr>
            </thead>
            <tbody>
              {ac.map((a) => (
                <tr key={a.hex} className={selected?.hex === a.hex ? "selected" : ""} onClick={() => onSelect(a)}>
                  <td className="cs">{a.callsign}</td>
                  <td>{a.type || "—"}</td>
                  <td>{a.altFt.toLocaleString()} ft</td>
                  <td>{Math.round(a.gsKt)} kt</td>
                  <td>{Math.round(a.trackDeg)}°</td>
                  <td>{a.distNm} nm</td>
                  <td>{a.squawk || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
