import { useEffect, useRef, useState, useCallback } from "react";
import type { AircraftT, Telemetry } from "../lib/api";

/* 60fps PPI radar scope — 40/80/120 nm rings, rotating cobalt sweep,
   real ADS-B blips with heading vector tails + click-to-inspect. */

const RANGES = [40, 80, 120];

export default function RadarScope({ telemetry, selected, onSelect }: {
  telemetry: Telemetry | null;
  selected: AircraftT | null;
  onSelect: (a: AircraftT | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sweepRef = useRef(0);
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const blipPos = useRef(new Map<string, { x: number; y: number }>());

  const project = useCallback((ac: AircraftT, cx: number, cy: number, scale: number) => {
    /* bearing/dist polar projection: 0° = up (north) */
    const brg = (ac.bearingDeg * Math.PI) / 180;
    const r = (ac.distNm / 120) * scale;
    return { x: cx + r * Math.sin(brg), y: cy - r * Math.cos(brg) };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const paint = () => {
      raf = requestAnimationFrame(paint);
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = parent.clientWidth, h = parent.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr; canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dark = document.documentElement.dataset.theme !== "light";
      const cx = w / 2, cy = h / 2;
      const scale = Math.min(w, h) / 2 - 22;

      const colRing = dark ? "rgba(65,104,214,0.35)" : "rgba(53,87,183,0.3)";
      const colText = dark ? "rgba(155,167,190,0.9)" : "rgba(85,95,113,0.9)";
      const colSweep = dark ? "rgba(147,173,255,0.55)" : "rgba(53,87,183,0.5)";
      const colBlip = dark ? "#FFD466" : "#B5680C";

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = dark ? "#090B10" : "#F2EFE6";
      ctx.fillRect(0, 0, w, h);

      /* range rings */
      ctx.strokeStyle = colRing;
      ctx.lineWidth = 1;
      ctx.font = "9px 'JetBrains Mono', monospace";
      ctx.fillStyle = colText;
      for (const rng of RANGES) {
        const r = (rng / 120) * scale;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillText(`${rng}`, cx + 3, cy - r + 10);
      }
      /* compass rose */
      for (let deg = 0; deg < 360; deg += 30) {
        const a = (deg * Math.PI) / 180;
        const x1 = cx + (scale - 6) * Math.sin(a), y1 = cy - (scale - 6) * Math.cos(a);
        const x2 = cx + scale * Math.sin(a), y2 = cy - scale * Math.cos(a);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        if (deg % 90 === 0) {
          const lx = cx + (scale + 12) * Math.sin(a), ly = cy - (scale + 12) * Math.cos(a);
          ctx.textAlign = "center";
          ctx.fillText(["N", "E", "S", "W"][deg / 90], lx, ly + 3);
        }
      }
      /* crosshairs */
      ctx.strokeStyle = dark ? "rgba(65,104,214,0.18)" : "rgba(53,87,183,0.15)";
      ctx.beginPath(); ctx.moveTo(cx - scale, cy); ctx.lineTo(cx + scale, cy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - scale); ctx.lineTo(cx, cy + scale); ctx.stroke();

      /* rotating sweep */
      if (!reduced) sweepRef.current = (sweepRef.current + 0.012) % (Math.PI * 2);
      const sweep = sweepRef.current;
      const grad = ctx.createConicGradient
        ? (() => {
            const g = ctx.createConicGradient(sweep - 0.9, cx, cy);
            g.addColorStop(0, "transparent");
            g.addColorStop(0.12, dark ? "rgba(147,173,255,0.10)" : "rgba(53,87,183,0.10)");
            g.addColorStop(0.14, "transparent");
            g.addColorStop(1, "transparent");
            return g;
          })()
        : null;
      if (grad) {
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, scale, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = colSweep;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + scale * Math.sin(sweep), cy - scale * Math.cos(sweep));
      ctx.stroke();

      /* aircraft blips */
      blipPos.current.clear();
      const ac = telemetryRef.current?.aircraft ?? [];
      for (const a of ac) {
        const p = project(a, cx, cy, scale);
        blipPos.current.set(a.hex, p);
        /* heading vector tail */
        const trk = (a.trackDeg * Math.PI) / 180;
        const tailLen = Math.min(18, 4 + a.gsKt / 30);
        ctx.strokeStyle = dark ? "rgba(255,212,102,0.5)" : "rgba(181,104,12,0.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + tailLen * Math.sin(trk), p.y - tailLen * Math.cos(trk));
        ctx.stroke();
        /* blip */
        ctx.fillStyle = selected?.hex === a.hex ? "#3FB96B" : colBlip;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 3.4);
        ctx.lineTo(p.x + 3, p.y + 2.4);
        ctx.lineTo(p.x - 3, p.y + 2.4);
        ctx.closePath();
        ctx.fill();
        /* altitude tag for nearest 8 */
        if (a.distNm < 60) {
          ctx.fillStyle = colText;
          ctx.textAlign = "left";
          ctx.fillText(`${Math.round(a.altFt / 100)}`, p.x + 6, p.y - 4);
        }
      }
      /* center station */
      ctx.fillStyle = dark ? "#93ADFF" : "#3557B7";
      ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [project, selected?.hex]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    let best: AircraftT | null = null;
    let bestD = 18;
    for (const a of telemetry?.aircraft ?? []) {
      const p = blipPos.current.get(a.hex);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = a; }
    }
    onSelect(best);
  };

  return (
    <>
      <canvas ref={canvasRef} onClick={onClick} aria-label="2D airspace radar scope — click a target to inspect" style={{ cursor: "crosshair" }} />
      <div className="hud hud-tl">
        <div>PPI RADAR · 120 NM</div>
        <div className="hudline">TFC <b>{telemetry?.aircraft?.length ?? 0}</b> TRK</div>
      </div>
      <div className="hud hud-tr"><div>SWEEP ACTIVE</div></div>
      {telemetry && telemetry.aircraft.length === 0 && (
        <div className="hud hud-br"><div>QUIET SECTOR · NO TARGETS IN 120 NM</div></div>
      )}
      {selected && (
        <div className="radar-card num">
          <h4>{selected.callsign} · {selected.type}</h4>
          <div className="row"><span>ALT</span><b>{selected.altFt.toLocaleString()} ft</b></div>
          <div className="row"><span>GS</span><b>{Math.round(selected.gsKt)} kt</b></div>
          <div className="row"><span>DIST</span><b>{selected.distNm} nm</b></div>
          <div className="row"><span>BRG</span><b>{selected.bearingDeg}°</b></div>
          <div className="row"><span>SQK</span><b>{selected.squawk || "—"}</b></div>
        </div>
      )}
    </>
  );
}
