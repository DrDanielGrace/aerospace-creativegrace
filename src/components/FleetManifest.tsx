import { useState } from "react";
import { Github, ExternalLink, Play } from "lucide-react";

interface FleetRow {
  system: string; domain: string; stack: string; status: string; proof: string; live: boolean;
  links: { github: string; live: string | null; codelab?: string | null };
}

const FLEET: FleetRow[] = [
  {
    system: "RunwayGuard-RT", domain: "RTOS Safety", stack: "C11 · QNX Neutrino 8.0 · RT IPC", status: "LIVE · QNX 8.0", proof: "7/7 QEMU attacks · 28/28 tests", live: true,
    links: { github: "https://github.com/DrDanielGrace/runway-guard-qnx", live: "https://hackathon.creativegrace.tech/runwayguard/", codelab: "https://hackathon.creativegrace.tech/runwayguard/codelab" },
  },
  {
    system: "HoldShort-SOL", domain: "Solana RWA Risk Arbiter", stack: "Solana · Token-2022 · Blinks v2 · CoinGecko", status: "LIVE · SOLANA", proof: "29 tests · 27 smoke checks", live: true,
    links: { github: "https://github.com/DrDanielGrace", live: "https://hackathon.creativegrace.tech/holdshort-sol/" },
  },
  {
    system: "Hold Short", domain: "Aerospace Ops & Markets", stack: "Base · Launch Library · FAA/BTS", status: "LIVE", proof: "Live intelligence desk", live: true,
    links: { github: "https://github.com/DrDanielGrace/holdshort", live: "https://hs.creativegrace.tech/" },
  },
  {
    system: "SkyBurn", domain: "Avionics & Orbital Cockpit", stack: "TypeScript · SGP4 · ADS-B · SSE", status: "LIVE", proof: "Live telemetry cockpit", live: true,
    links: { github: "https://github.com/DrDanielGrace/skyburn", live: "https://hackathon.creativegrace.tech/openui/skyburn/" },
  },
  {
    system: "SkyPass", domain: "Orbital Prediction", stack: "Python · Skyfield · SGP4", status: "OPEN-SOURCE", proof: "CI test suite", live: false,
    links: { github: "https://github.com/DrDanielGrace/skypass", live: null },
  },
  {
    system: "Drone Mission Planner", domain: "UAS Dispatch", stack: "Python · flight physics", status: "CS50X FINAL", proof: "YouTube demo", live: false,
    links: { github: "https://github.com/DrDanielGrace/My-Flight-Software-Engineering-Learning", live: "https://drdanielgrace.github.io/projects/drone-mission-planner.html" },
  },
  {
    system: "Live Flight Tracker", domain: "ADS-B Surveillance", stack: "Python · live data", status: "CS50P FINAL", proof: "YouTube demo", live: false,
    links: { github: "https://github.com/DrDanielGrace/My-Flight-Software-Engineering-Learning", live: "https://drdanielgrace.github.io/projects/flight-tracker.html" },
  },
];

function YouTubeFacade({ videoId, title }: { videoId: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  if (loaded) {
    return (
      <div className="yt-facade">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }
  return (
    <div className="yt-facade" onClick={() => setLoaded(true)} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") setLoaded(true); }}
      aria-label={`Play YouTube video: ${title}`}>
      <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt="" loading="lazy" />
      <div className="play"><Play size={20} color="#fff" fill="#fff" /></div>
    </div>
  );
}

interface CaseStudy {
  idx: string; title: string; tagline: string; terminal: string; pills: string[];
  github: string; live: string | null; codelab?: string | null; videoId: string | null; featured?: boolean;
}

const CASES: CaseStudy[] = [
  {
    idx: "01", title: "RunwayGuard-RT (QNX 8.0)", featured: true,
    tagline: "Deterministic runway-incursion safety arbiter on QNX Neutrino 8.0 — 4 isolated microkernel processes that veto unsafe AI taxi proposals in microseconds.",
    terminal: `/* runway_proto.h — QNX 8.0 IPC safety arbiter */
enum runway_msg {
  RWY_MSG_SENSOR,          /* radar/ADS-B target update   */
  RWY_MSG_PROPOSAL,        /* crossing/lineup request     */
};
enum runway_verdict {
  RWY_DENY_OCCUPIED,       /* runway already occupied     */
  RWY_DENY_FINAL_TRAFFIC,  /* conflict on short final     */
  RWY_DENY_SPEED_SPOOF,    /* implausible target speed    */
};
/* make selftest-qemu -> 7/7 attacks defeated on real QNX 8.0 */`,
    pills: ["QNX 8.0 microkernel", "MsgSend/MsgReceive IPC", "7/7 attacks defeated", "5-module Codelab"],
    github: "https://github.com/DrDanielGrace/runway-guard-qnx",
    live: "https://hackathon.creativegrace.tech/runwayguard/",
    codelab: "https://hackathon.creativegrace.tech/runwayguard/codelab",
    videoId: null,
  },
  {
    idx: "02", title: "HoldShort-SOL",
    tagline: "6-rule deterministic pre-trade safety arbiter for 9 aerospace tokenized stocks (SPCX, RKLB, BA, LMT, GE) on Solana.",
    terminal: `$ holdshort-sol arbiter --mint BAONK --venue solana
rule 1: UNVERIFIED MINT (not in CoinGecko Solana RWA registry)
verdict: HOLD SHORT — TRADE VETOED (execution links locked)

$ holdshort-sol arbiter --pool RKLBon-manifest
quote $21.53 vs ~$60.00 ref (-64% depeg > 250 bps gate)
verdict: HOLD SHORT — VETO DEPEG | sealed to SHA-256 black box`,
    pills: ["6-rule safety arbiter", "Token-2022 Mainnet audit", "Solana Blinks v2", "SHA-256 black box"],
    github: "https://github.com/DrDanielGrace",
    live: "https://hackathon.creativegrace.tech/holdshort-sol/",
    videoId: null,
  },
  {
    idx: "03", title: "Hold Short",
    tagline: "Aerospace operations & prediction-market research desk — launches, delays, airport ops data.",
    terminal: `$ holdshort research desk
launch library: 6 upcoming orbital launches tracked
faa nas status: ground stops & delay programs parsed
bts on-time data: airport delay distributions
verdict: live ops picture, zero fabricated numbers`,
    pills: ["Launch Library", "FAA/BTS data", "Base chain markets"],
    github: "https://github.com/DrDanielGrace/holdshort",
    live: "https://hs.creativegrace.tech/",
    videoId: null,
  },
  {
    idx: "04", title: "SkyBurn",
    tagline: "Live avionics cockpit — SGP4 orbital tracking, ADS-B surveillance and SSE telemetry in one console.",
    terminal: `[skyburn] telemetry engine online
tle: celestrak stations (ISS ZARYA + CSS TIANHE)
sgp4: iss alt 416 km vel 7.66 km/s
adsb: 35 aircraft within 120 nm of LHR sector
sse: pushing sector snapshot every 15s — live:true`,
    pills: ["SGP4 propagation", "adsb.lol live feed", "SSE streaming"],
    github: "https://github.com/DrDanielGrace/skyburn",
    live: "https://hackathon.creativegrace.tech/openui/skyburn/",
    videoId: null,
  },
  {
    idx: "05", title: "SkyPass",
    tagline: "Offline-first SGP4 visible satellite pass predictor for Africa on 3G Android.",
    terminal: `$ python -m skypass --lat 6.5244 --lon 3.3792 --days 15
Target: ISS (ZARYA) | TLE: cache (2026-11-19 09:23 UTC)
Observer: 6.5244°N, 3.3792°E | Window: 15 days

Found 2 VISIBLE pass(es) over the next 15 days:
2026-12-02 19:39:29 WAT  NNW  37.3°  ESE  6m 14s
2026-12-03 20:27:48 WAT  W    15.3°  SSW  4m 07s`,
    pills: ["On-device SGP4", "TLE caching", "Twilight + shadow gate", "pytest CI"],
    github: "https://github.com/DrDanielGrace/skypass",
    live: null,
    videoId: null,
  },
  {
    idx: "06", title: "Drone Mission Planner (CS50x)",
    tagline: "Pre-flight battery & feasibility planner — dispatch discipline on hobby hardware.",
    terminal: `$ python planner.py --leg 4.0km --payload 500g --battery 80Wh
Leg energy: 21.4 Wh out+back (wind penalty on)
Reserve floor (20%): 6.1 Wh
Required total: 27.5 Wh / 80.0 Wh on board

verdict: MISSION FEASIBLE — margin 65.6%`,
    pills: ["Reserve-margin math", "Waypoint planning", "Interactive calculator"],
    github: "https://github.com/DrDanielGrace/My-Flight-Software-Engineering-Learning",
    live: "https://drdanielgrace.github.io/projects/drone-mission-planner.html",
    videoId: "85jDRyjy_Ww",
  },
  {
    idx: "07", title: "Live Flight Tracker (CS50P)",
    tagline: "Real-time ADS-B aircraft surveillance with distance, bearing and altitude readout.",
    terminal: `$ python tracker.py --lat 6.5244 --lon 3.3792 --dist 120
17 aircraft within 120 nm of Lagos
nearest: ET-AQP B738  34,000 ft  452 kt  8.2 nm  brg 214°
         LOS arrivals bank in progress`,
    pills: ["Live ADS-B parsing", "Haversine dist/brg", "Terminal UI"],
    github: "https://github.com/DrDanielGrace/My-Flight-Software-Engineering-Learning",
    live: "https://drdanielgrace.github.io/projects/flight-tracker.html",
    videoId: "PTuW3GHoPZ4",
  },
];

export default function FleetManifest() {
  return (
    <div>

      <div className="fleet-table-wrap">
        <table className="fleet">
          <thead>
            <tr><th>System</th><th>Domain</th><th>Stack</th><th>Status</th><th>Proof</th></tr>
          </thead>
          <tbody>
            {FLEET.map((f) => (
              <tr key={f.system}>
                <td>
                  <span className="sys">{f.system}</span>
                  <span className="mono-sub">
                    <a href={f.links.github} target="_blank" rel="noopener">GITHUB ↗</a>
                    {f.links.live ? <> · <a href={f.links.live} target="_blank" rel="noopener" className="link-live">LAUNCH LIVE ↗</a></> : null}
                    {f.links.codelab ? <> · <a href={f.links.codelab} target="_blank" rel="noopener">CODELAB ↗</a></> : null}
                  </span>
                </td>
                <td>{f.domain}</td>
                <td><span className="stack">{f.stack}</span></td>
                <td><span className={`status-tag ${f.live ? "ok" : f.status.includes("CS50") ? "gold" : ""}`}>{f.status}</span></td>
                <td><span className="status-tag proof">{f.proof}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="case-grid">
        {CASES.map((c) => (
          <article className={`case-panel ${c.featured ? "featured" : ""}`} key={c.title}>
            <div className="case-intro">
              <span className="case-idx">{c.idx}</span>
              <h3>{c.title}</h3>
              <p className="case-tagline">{c.tagline}</p>
              {c.videoId && <YouTubeFacade videoId={c.videoId} title={c.title} />}
              <div className="case-pills">
                {c.pills.map((p) => <span key={p} className="pill-tag accent">{p}</span>)}
              </div>
              <div className="case-links">
                <a href={c.github} target="_blank" rel="noopener"><Github size={11} /> GITHUB</a>
                {c.live && <a href={c.live} target="_blank" rel="noopener" className="link-live"><ExternalLink size={11} /> LAUNCH LIVE</a>}
                {c.codelab && <a href={c.codelab} target="_blank" rel="noopener"><ExternalLink size={11} /> CODELAB</a>}
              </div>
            </div>
            <div className="terminal">{c.terminal}</div>
          </article>
        ))}
      </div>
    </div>
  );
}
