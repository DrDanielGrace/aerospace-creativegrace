import { useEffect, useState } from "react";
import TopBar, { type ViewId } from "./components/TopBar";
import OverviewView from "./components/OverviewView";
import RadarView from "./components/RadarView";
import FlightDeckView from "./components/FlightDeckView";
import FleetView from "./components/FleetView";
import { fetchTelemetry, streamTelemetry, type AircraftT, type Telemetry } from "./lib/api";

export default function App() {
  const [view, setView] = useState<ViewId>("overview");
  const [sector, setSector] = useState("LHR");
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [selected, setSelected] = useState<AircraftT | null>(null);
  const [pinTarget, setPinTarget] = useState<AircraftT | null>(null);

  useEffect(() => {
    let dead = false;
    const stop = streamTelemetry(sector, (t) => { if (!dead) setTelemetry(t); });
    fetchTelemetry(sector).then((t) => { if (!dead) setTelemetry(t); }).catch(() => undefined);
    return () => { dead = true; stop(); };
  }, [sector]);

  useEffect(() => { setSelected(null); setPinTarget(null); }, [sector]);

  const pinFlight = (a: AircraftT) => {
    setPinTarget(null);
    requestAnimationFrame(() => setPinTarget(a));
  };

  const anyLive = telemetry ? telemetry.live.tle || telemetry.live.adsb || telemetry.live.weather || telemetry.live.metar : false;

  return (
    <div className="app">
      <TopBar
        live={anyLive}
        view={view}
        onView={setView}
        sector={sector}
        onSectorChange={setSector}
      />
      <main className="shell">
        {view === "overview" && (
          <OverviewView
            telemetry={telemetry}
            sector={sector}
            onSectorChange={setSector}
            selected={selected}
            onSelect={setSelected}
            onView={setView}
            onPinFlight={pinFlight}
          />
        )}
        {view === "radar" && <RadarView telemetry={telemetry} selected={selected} onSelect={setSelected} />}
        {view === "deck" && <FlightDeckView telemetry={telemetry} />}
        {view === "fleet" && <FleetView />}
      </main>
      <footer className="site-footer">
        <div className="shell footer-inner">
          <div className="footer-brand">Creative Grace <span>Aerospace</span></div>
          <div className="footer-tag">Global orbit &amp; avionics</div>
          <div className="footer-links">
            <a href="https://creativegrace.tech" target="_blank" rel="noopener noreferrer">creativegrace.tech</a>
            <a href="https://github.com/CreativeGrace" target="_blank" rel="noopener noreferrer">GitHub</a>
            <a href="https://medium.com/@danielgrace" target="_blank" rel="noopener noreferrer">Medium</a>
            <a href="https://x.com/danielgrace" target="_blank" rel="noopener noreferrer">X</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
