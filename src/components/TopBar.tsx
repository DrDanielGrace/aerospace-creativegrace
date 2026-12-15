import { useEffect, useRef, useState } from "react";
import { Moon, Sun, ChevronDown } from "lucide-react";
import type { Telemetry } from "../lib/api";

export type ViewId = "overview" | "radar" | "deck" | "fleet";

const VIEWS: { id: ViewId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "radar", label: "Live Radar" },
  { id: "deck", label: "Flight Deck" },
  { id: "fleet", label: "Fleet" },
];

const SECTORS = ["LHR", "JFK", "HND", "LOS", "ABV"];

const UNIVERSE = [
  { label: "Creative Grace", host: "creativegrace.tech", url: "https://creativegrace.tech" },
  { label: "CG Trivia", host: "cgtrivia", url: "https://cgtrivia.creativegrace.tech" },
  { label: "Jury", host: "jury", url: "https://jury.creativegrace.tech" },
  { label: "Hackathon", host: "hackathon", url: "https://hackathon.creativegrace.tech" },
  { label: "Testnet", host: "testnet", url: "https://testnet.creativegrace.tech" },
  { label: "PoA Chain", host: "poa", url: "https://poa.creativegrace.tech" },
  { label: "RunwayGuard-RT", host: "runwayguard", url: "https://hackathon.creativegrace.tech/runwayguard/" },
  { label: "HoldShort-SOL", host: "holdshort-sol", url: "https://hackathon.creativegrace.tech/holdshort-sol/" },
  { label: "Hold Short", host: "hs", url: "https://hs.creativegrace.tech/" },
  { label: "SkyBurn", host: "skyburn", url: "https://hackathon.creativegrace.tech/openui/skyburn/" },
];

export default function TopBar({
  live, view, onView, sector, onSectorChange,
}: {
  live: boolean;
  cached?: boolean;
  telemetry?: Telemetry | null;
  view: ViewId;
  onView: (v: ViewId) => void;
  sector: string;
  onSectorChange: (s: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<string>(() =>
    typeof document !== "undefined" ? document.documentElement.dataset.theme ?? "dark" : "dark",
  );

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("cg-theme", next);
      const host = location.hostname;
      const domain = host === "creativegrace.tech" || host.endsWith(".creativegrace.tech") ? "; Domain=.creativegrace.tech; Secure" : "";
      document.cookie = `cg-theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax${domain}`;
    } catch { /* private mode */ }
  };

  return (
    <header className="topbar glass">
      <div className="tb-row">
        <div className="tb-zone tb-left">
          <a className="tb-brand" href="#" onClick={(e) => { e.preventDefault(); onView("overview"); }} aria-label="Creative Grace Aerospace">
            <img src="/cg-mark.svg" alt="" width="26" height="26" />
            <span className="tb-wordmark">
              Creative Grace <span className="tb-aero-pill">Aerospace</span>
            </span>
          </a>
        </div>

        <nav className="tb-zone tb-center" aria-label="Views">
          <div className="seg-switch">
            {VIEWS.map((v) => (
              <button key={v.id} className={view === v.id ? "active" : ""} onClick={() => onView(v.id)} aria-pressed={view === v.id}>
                {v.label}
              </button>
            ))}
          </div>
        </nav>

        <div className="tb-zone tb-right">
          <div className="seg-switch sector-switch" role="group" aria-label="Sector">
            {SECTORS.map((s) => (
              <button key={s} className={sector === s ? "active" : ""} onClick={() => onSectorChange(s)} aria-pressed={sector === s}>
                {s}
              </button>
            ))}
          </div>
          <span className={`tb-live ${live ? "" : "cached"}`}>
            <span className="dot" />{live ? "LIVE" : "SYNC"}
          </span>
          <div className="menu" ref={menuRef}>
            <button className="tb-universe-btn" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-haspopup="true">
              Universe <ChevronDown size={11} />
            </button>
            {menuOpen && (
              <div className="menu-pop" role="menu">
                {UNIVERSE.map((u) => (
                  <a key={u.host} href={u.url} target="_blank" rel="noopener" role="menuitem">
                    <span>{u.label}</span>
                    <span className="host">{u.host}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
          <button className="tb-theme" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>

      {/* mobile scrollable view bar */}
      <div className="tb-mobile-views">
        <div className="seg-switch">
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? "active" : ""} onClick={() => onView(v.id)} aria-pressed={view === v.id}>
              {v.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
