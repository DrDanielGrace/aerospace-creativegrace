import MissionWorkbench from "./MissionWorkbench";
import type { Telemetry } from "../lib/api";

export default function FlightDeckView({ telemetry }: { telemetry: Telemetry | null }) {
  return (
    <div className="view-deck">
      <div className="dash-head">
        <div>
          <h1 className="dash-title">Flight Deck</h1>
          <p className="dash-sub">Dispatch fuel, crosswind limits, orbital passes, and drone feasibility.</p>
        </div>
      </div>
      <MissionWorkbench telemetry={telemetry} />
    </div>
  );
}
