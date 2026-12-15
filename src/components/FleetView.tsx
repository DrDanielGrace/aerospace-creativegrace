import FleetManifest from "./FleetManifest";

export default function FleetView() {
  return (
    <div className="view-fleet">
      <div className="dash-head">
        <div>
          <h1 className="dash-title">Fleet</h1>
          <p className="dash-sub">Seven shipped aerospace systems — four live in production.</p>
        </div>
      </div>
      <FleetManifest />

      <div className="dispatch-band">
        <blockquote className="editorial-quote">
          <p>“A car can pull over when the tank is empty; a Boeing 767 cannot.”</p>
        </blockquote>
        <div className="dispatch-grid">
          <div className="dispatch-card">
            <div className="dispatch-card-title">CREDENTIALS</div>
            <div className="dispatch-line"><strong>Flight Dispatch</strong><span>Basic &amp; Advanced</span></div>
            <div className="dispatch-line"><strong>FAA Safety Team</strong><span>NAFI</span></div>
            <div className="dispatch-line"><strong>Harvard</strong><span>CS50x &amp; CS50P</span></div>
          </div>
          <div className="essay-panel">
            <div className="dispatch-card-title">THE MATHEMATICS OF FLIGHT</div>
            <h3>Why the 20% reserve is written in blood.</h3>
            <p className="essay-sub">Fuel policy, crosswind limits and orbital mechanics — the full essay.</p>
            <a className="btn-ghost" href="https://medium.com/@danielgrace" target="_blank" rel="noopener noreferrer">
              Read Essay →
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
