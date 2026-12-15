import { useEffect, useMemo, useRef, useState } from "react";
import RadarScope from "./RadarScope";
import { LAND_PATH } from "../lib/worldMapData";
import type { AircraftT, Telemetry } from "../lib/api";

/* Interactive global flight & orbital vector map — crisp Natural Earth
   continents, glowing great-circle aviation arcs with live animated
   aircraft, real SGP4 orbital ground tracks, computed UTC day/night
   terminator, clickable hub beacons. Zero raster imagery, pure SVG. */

interface Hub { id: string; name: string; lat: number; lon: number }
const HUBS: Hub[] = [
  { id: "LHR", name: "London Heathrow", lat: 51.47, lon: -0.4543 },
  { id: "JFK", name: "New York JFK", lat: 40.6413, lon: -73.7781 },
  { id: "HND", name: "Tokyo Haneda", lat: 35.5494, lon: 139.7798 },
  { id: "LOS", name: "Lagos", lat: 6.5244, lon: 3.3792 },
  { id: "ABV", name: "Abuja", lat: 9.0068, lon: 7.2632 },
];

const ROUTES: [string, string][] = [
  ["LHR", "JFK"], ["LHR", "LOS"], ["LHR", "HND"], ["JFK", "HND"], ["LOS", "ABV"],
];

const W = 1000, H = 500;
const px = (lon: number, lat: number): [number, number] => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];

const rad = (d: number) => (d * Math.PI) / 180;

/* spherical interpolation between two lat/lon points */
function greatCircle(a: Hub, b: Hub, segments = 64): [number, number][] {
  const lat1 = rad(a.lat), lon1 = rad(a.lon), lat2 = rad(b.lat), lon2 = rad(b.lon);
  const pts: [number, number][] = [];
  const d = 2 * Math.asin(Math.sqrt(
    Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2,
  ));
  if (d === 0) return [[a.lat, a.lon]];
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y));
    const lon = Math.atan2(y, x);
    pts.push([(lat * 180) / Math.PI, (lon * 180) / Math.PI]);
  }
  return pts;
}

/* split a lat/lon polyline into equirectangular path segments at the antimeridian */
function trackPaths(pts: [number, number][]): string[] {
  const segs: string[] = [];
  let d = "";
  let prevLon: number | null = null;
  for (const [lat, lon] of pts) {
    const [x, y] = px(lon, lat);
    const jump = prevLon !== null && Math.abs(lon - prevLon) > 180;
    if (!d || jump) {
      if (d) segs.push(d);
      d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    prevLon = lon;
  }
  if (d) segs.push(d);
  return segs;
}

/* day/night terminator polygon for current UTC time */
function nightPolygon(date: Date): string {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const doy = Math.floor((date.getTime() - start) / 86400000);
  const dec = rad(-23.44 * Math.cos(((360 / 365) * (doy + 10) * Math.PI) / 180));
  const utcHrs = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const subLon = -15 * (utcHrs - 12); /* subsolar longitude */
  /* terminator latitude for each longitude: tan(lat) = -cos(lon - subLon) / tan(dec) */
  const pts: [number, number][] = [];
  const tanDec = Math.tan(dec);
  for (let lon = -180; lon <= 180; lon += 2) {
    let lat: number;
    if (Math.abs(tanDec) < 1e-6) {
      lat = 0;
    } else {
      lat = Math.atan(-Math.cos(rad(lon - subLon)) / tanDec) * (180 / Math.PI);
    }
    pts.push([lon, lat]);
  }
  /* night pole: if dec > 0 (northern summer) north pole is sunlit → night closes at south */
  const nightPoleLat = dec > 0 ? -90 : 90;
  /* determine which side of the terminator is night by testing anti-solar longitude */
  const antiLon = ((subLon + 180 + 540) % 360) - 180;
  void antiLon;
  let d = "";
  pts.forEach(([lon, lat], i) => {
    const [x, y] = px(lon, lat);
    d += i === 0 ? `M${x.toFixed(1)} ${y.toFixed(1)}` : `L${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  /* close around the night pole edge */
  const [, py] = px(0, nightPoleLat);
  d += `L${W} ${py.toFixed(1)}L0 ${py.toFixed(1)}Z`;
  /* but the closing must follow the correct ordering: terminate at right edge then sweep */
  return d;
}

export default function GlobalFlightMap({
  telemetry, sector, onSectorChange, selected, onSelect, pinTarget,
}: {
  telemetry: Telemetry | null;
  sector: string;
  onSectorChange: (s: string) => void;
  selected: AircraftT | null;
  onSelect: (a: AircraftT | null) => void;
  pinTarget?: AircraftT | null;
}) {
  const [mode, setMode] = useState<"map" | "radar">("map");
  const [layers, setLayers] = useState({ routes: true, orbits: true, terminator: true });
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== "light");

  /* external pin request (overview ops feed): flip into radar + select target */
  useEffect(() => {
    if (pinTarget) {
      setMode("radar");
      onSelect(pinTarget);
    }
  }, [pinTarget]);

  /* watch theme flips */
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.dataset.theme !== "light"));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const nightPath = useMemo(() => nightPolygon(new Date(now)), [now]);

  /* great-circle route paths */
  const routeData = useMemo(() => ROUTES.map(([a, b]) => {
    const ha = HUBS.find((h) => h.id === a)!;
    const hb = HUBS.find((h) => h.id === b)!;
    const pts = greatCircle(ha, hb);
    return { key: `${a}-${b}`, a, b, segs: trackPaths(pts), pts };
  }), []);

  /* animated aircraft positions along arcs — smooth RAF loop */
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!reduced) setPhase(((performance.now() - t0) / 26000) % 1);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const aircraftOnRoute = (pts: [number, number][], offset: number): { x: number; y: number; angle: number } | null => {
    if (pts.length < 2) return null;
    const f = ((phase + offset) % 1) * (pts.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(pts.length - 1, i0 + 1);
    const [la0, lo0] = pts[i0];
    const [la1, lo1] = pts[i1];
    const t = f - i0;
    const lat = la0 + (la1 - la0) * t;
    let dlon = lo1 - lo0;
    if (dlon > 180) dlon -= 360;
    if (dlon < -180) dlon += 360;
    const lon = lo0 + dlon * t;
    const [x, y] = px(lon, lat);
    const angle = (Math.atan2(dlon * Math.cos(rad(lat)), la1 - la0) * 180) / Math.PI;
    return { x, y, angle };
  };

  const iss = telemetry?.satellites.find((s) => /ZARYA/i.test(s.name)) ?? telemetry?.satellites[0];
  const css = telemetry?.satellites.find((s) => /TIANHE/i.test(s.name));

  const wx = telemetry?.weather;
  const hubName = telemetry?.sector.name ?? "";
  const acCount = telemetry?.aircraft.length ?? 0;

  return (
    <div className="gfm-card">
      {/* floating HUD controls */}
      <div className="gfm-hud-tl">
        <div className="seg-mini">
          <button className={mode === "map" ? "active" : ""} onClick={() => setMode("map")}>Global Map</button>
          <button className={mode === "radar" ? "active" : ""} onClick={() => setMode("radar")}>Live 120nm Radar</button>
        </div>
      </div>
      {mode === "map" && (
        <div className="gfm-hud-tr">
          {(["routes", "orbits", "terminator"] as const).map((k) => (
            <button
              key={k}
              className={`layer-chip ${layers[k] ? "on" : ""}`}
              onClick={() => setLayers((l) => ({ ...l, [k]: !l[k] }))}
            >
              {k[0].toUpperCase() + k.slice(1)}
            </button>
          ))}
        </div>
      )}

      {mode === "radar" ? (
        <div className="gfm-radar">
          <RadarScope telemetry={telemetry} selected={selected} onSelect={onSelect} />
        </div>
      ) : (
        <svg className="gfm-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Global flight and orbital map">
          <defs>
            <linearGradient id="arcGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor={dark ? "#4168D6" : "#29469B"} stopOpacity="0.15" />
              <stop offset="0.5" stopColor={dark ? "#93ADFF" : "#29469B"} stopOpacity="0.95" />
              <stop offset="1" stopColor={dark ? "#4168D6" : "#29469B"} stopOpacity="0.15" />
            </linearGradient>
            <radialGradient id="hubGlow">
              <stop offset="0" stopColor="#FFD466" stopOpacity="0.55" />
              <stop offset="1" stopColor="#FFD466" stopOpacity="0" />
            </radialGradient>
            <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="1.1" />
            </filter>
          </defs>

          {/* ocean */}
          <rect width={W} height={H} fill={dark ? "#0C1220" : "#E6E1D4"} rx="0" />

          {/* graticule */}
          {[-120, -60, 0, 60, 120].map((lon) => {
            const [x] = px(lon, 0);
            return <line key={lon} x1={x} y1={0} x2={x} y2={H} stroke={dark ? "rgba(101,132,214,0.14)" : "rgba(53,87,183,0.1)"} strokeWidth="0.5" />;
          })}
          {[-60, -30, 0, 30, 60].map((lat) => {
            const [, y] = px(0, lat);
            return <line key={lat} x1={0} y1={y} x2={W} y2={y} stroke={dark ? "rgba(101,132,214,0.14)" : "rgba(53,87,183,0.1)"} strokeWidth="0.5" />;
          })}

          {/* continents */}
          <path
            d={LAND_PATH}
            fill={dark ? "#202E4C" : "#D4CEBF"}
            stroke={dark ? "#44598C" : "#9E9683"}
            strokeWidth="0.8"
            strokeLinejoin="round"
          />

          {/* day/night terminator */}
          {layers.terminator && (
            <path d={nightPath} fill={dark ? "rgba(4,6,12,0.30)" : "rgba(30,40,70,0.14)"} filter="url(#soft)" />
          )}

          {/* great-circle routes */}
          {layers.routes && routeData.map((r) => (
            <g key={r.key}>
              {r.segs.map((d, i) => (
                <path key={i} d={d} fill="none" stroke="url(#arcGrad)" strokeWidth={r.a === sector || r.b === sector ? 2.3 : 1.4}
                  strokeLinecap="round" opacity={r.a === sector || r.b === sector ? 1 : 0.72}
                  strokeDasharray={dark ? "none" : "none"} />
              ))}
            </g>
          ))}

          {/* animated aircraft along routes */}
          {layers.routes && routeData.map((r, ri) => {
            const pos = aircraftOnRoute(r.pts, ri * 0.23);
            if (!pos) return null;
            return (
              <g key={`ac-${r.key}`} transform={`translate(${pos.x} ${pos.y}) rotate(${pos.angle})`} opacity="0.95">
                <path d="M0 -5.6 L1.9 4 L0 2.4 L-1.9 4 Z" fill={dark ? "#FFD466" : "#B5680C"} />
              </g>
            );
          })}

          {/* orbital ground tracks */}
          {layers.orbits && iss && trackPaths(iss.track).map((d, i) => (
            <path key={`iss-${i}`} d={d} fill="none" stroke="#FFD466" strokeWidth="1.4" opacity="0.8" strokeLinecap="round" />
          ))}
          {layers.orbits && css && trackPaths(css.track).map((d, i) => (
            <path key={`css-${i}`} d={d} fill="none" stroke="#93ADFF" strokeWidth="1.1" opacity="0.55" strokeDasharray="4 3" strokeLinecap="round" />
          ))}

          {/* live satellite positions */}
          {layers.orbits && iss && (() => {
            const [x, y] = px(iss.lon, iss.lat);
            return (
              <g>
                <circle cx={x} cy={y} r="16" fill="url(#hubGlow)" className="sat-pulse" />
                <circle cx={x} cy={y} r="3.4" fill="#FFD466" stroke={dark ? "#0A0F1B" : "#fff"} strokeWidth="1" />
                <text x={x + 9} y={y - 7} className="gfm-sat-label" fill={dark ? "#FFD466" : "#B5680C"}>ISS · {iss.altKm.toFixed(0)} km</text>
              </g>
            );
          })()}
          {layers.orbits && css && (() => {
            const [x, y] = px(css.lon, css.lat);
            return (
              <g>
                <circle cx={x} cy={y} r="2.8" fill="#93ADFF" stroke={dark ? "#0A0F1B" : "#fff"} strokeWidth="1" />
                <text x={x + 8} y={y + 12} className="gfm-sat-label" fill={dark ? "#93ADFF" : "#3557B7"}>CSS · {css.altKm.toFixed(0)} km</text>
              </g>
            );
          })()}

          {/* hub beacons */}
          {HUBS.map((hub) => {
            const [x, y] = px(hub.lon, hub.lat);
            const active = hub.id === sector;
            return (
              <g key={hub.id} className="gfm-hub" onClick={() => onSectorChange(hub.id)} style={{ cursor: "pointer" }}>
                {active && <circle cx={x} cy={y} r="17" fill="url(#hubGlow)" className="sat-pulse" />}
                <circle cx={x} cy={y} r={active ? 5 : 3.6} fill={active ? "#FFD466" : dark ? "#4168D6" : "#3557B7"}
                  stroke={dark ? "#0A0F1B" : "#FCFAF7"} strokeWidth="1.4" />
                <circle cx={x} cy={y} r={active ? 9.5 : 7} fill="none" stroke={active ? "#FFD466" : dark ? "rgba(147,173,255,0.5)" : "rgba(53,87,183,0.45)"} strokeWidth="0.8" />
                <text x={x + 10} y={y + 3.5} className="gfm-hub-label" fill={active ? (dark ? "#FFD466" : "#B5680C") : dark ? "#C6D2F2" : "#3A4558"}>{hub.id}</text>
              </g>
            );
          })}
        </svg>
      )}

      {/* bottom-left telemetry chip */}
      <div className="gfm-chip num">
        {mode === "radar" && selected ? (
          <>{selected.callsign} · {selected.type || "—"} · {selected.altFt.toLocaleString()} ft · {Math.round(selected.gsKt)} kt · {selected.distNm} nm</>
        ) : (
          <>{telemetry?.sector.id ?? sector} · {hubName}{wx ? ` · ${acCount} live aircraft · ${wx.windKt} kt @ ${wx.windDirDeg}°` : ""}</>
        )}
      </div>
    </div>
  );
}
