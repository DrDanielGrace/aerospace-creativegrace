/* Zero-framework production server for aerospace.creativegrace.tech.
   Static dist/client with gzip + immutable caching, live telemetry JSON,
   SSE stream, TLE pack download, and security headers. */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import {
  getSector, orbitalSnapshot, fetchAdsb, fetchWeather, fetchMetars,
  liveTlePack, cacheKeys, SECTORS,
} from "./telemetry";
import { fetchLaunches, fetchFaaStatus } from "./ops";

const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number(process.env.PORT ?? 3855);
const START = Date.now();

const CLIENT_DIR = fs.existsSync(path.resolve(process.cwd(), "dist/client/index.html"))
  ? path.resolve(process.cwd(), "dist/client")
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

function securityHeaders(res: http.ServerResponse) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=()");
}

function sendJson(req: http.IncomingMessage, res: http.ServerResponse, code: number, body: unknown) {
  const payload = JSON.stringify(body);
  securityHeaders(res);
  const acceptsGzip = String(req.headers["accept-encoding"] ?? "").includes("gzip");
  if (acceptsGzip) {
    res.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Encoding": "gzip",
      "Cache-Control": "no-store",
    });
    res.end(zlib.gzipSync(payload));
  } else {
    res.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(payload);
  }
}

async function buildTelemetry(sectorId: unknown) {
  const sector = getSector(sectorId);
  const [orbital, adsb, wx, metars, launches, faa] = await Promise.all([
    orbitalSnapshot(sector),
    fetchAdsb(sector),
    fetchWeather(sector),
    fetchMetars(),
    fetchLaunches(),
    fetchFaaStatus(),
  ]);
  return {
    sector,
    fetchedAt: new Date().toISOString(),
    live: {
      tle: orbital.tleLive,
      adsb: adsb.live,
      weather: wx.live,
      metar: metars.live,
      launches: launches.live,
      faa: faa.live,
    },
    satellites: orbital.satellites,
    passes: orbital.passes,
    nextVisiblePass: orbital.nextVisiblePass,
    aircraft: adsb.data,
    weather: wx.data,
    metar: metars.data[sector.icao] ?? null,
    ops: { launches: launches.data, faaAlerts: faa.data },
  };
}

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, urlPath: string): boolean {
  let rel = decodeURIComponent(urlPath.split("?")[0]);
  if (rel === "/") rel = "/index.html";
  const file = path.normalize(path.join(CLIENT_DIR, rel));
  if (!file.startsWith(CLIENT_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    /* SPA fallback */
    const index = path.join(CLIENT_DIR, "index.html");
    if (!fs.existsSync(index)) return false;
    return serveFile(res, index, "text/html; charset=utf-8", "no-cache", req);
  }
  const ext = path.extname(file).toLowerCase();
  const mime = MIME[ext] ?? "application/octet-stream";
  const immutable = rel.startsWith("/assets/") || rel.startsWith("/fonts/") || rel.startsWith("/textures/");
  const cache = immutable ? "public, max-age=31536000, immutable" : "no-cache";
  return serveFile(res, file, mime, cache, req);
}

function serveFile(res: http.ServerResponse, file: string, mime: string, cache: string, req: http.IncomingMessage): boolean {
  const raw = fs.readFileSync(file);
  securityHeaders(res);
  const compressible = /text|javascript|json|svg|manifest/.test(mime);
  const acceptGzip = String(req.headers["accept-encoding"] ?? "").includes("gzip");
  if (compressible && acceptGzip && raw.length > 1024) {
    res.writeHead(200, {
      "Content-Type": mime,
      "Content-Encoding": "gzip",
      "Cache-Control": cache,
    });
    res.end(zlib.gzipSync(raw));
  } else {
    res.writeHead(200, { "Content-Type": mime, "Cache-Control": cache });
    res.end(raw);
  }
  return true;
}

/* SSE client registry — max 60 concurrent */
const sseClients = new Set<http.ServerResponse>();
const MAX_SSE = 60;

export function createServer(): http.Server {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      const p = url.pathname;

      if (p === "/health") {
        return sendJson(req, res, 200, {
          ok: true,
          service: "aerospace.creativegrace.tech",
          uptimeSec: Math.round((Date.now() - START) / 1000),
          sectorCount: SECTORS.length,
          cacheKeys: cacheKeys(),
        });
      }

      if (p === "/api/telemetry") {
        const snapshot = await buildTelemetry(url.searchParams.get("sector"));
        return sendJson(req, res, 200, snapshot);
      }

      if (p === "/api/stream") {
        if (sseClients.size >= MAX_SSE) {
          return sendJson(req, res, 503, { error: "stream capacity reached" });
        }
        securityHeaders(res);
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });
        res.write(": connected\n\n");
        sseClients.add(res);
        const sector = url.searchParams.get("sector");
        /* immediate push */
        buildTelemetry(sector).then((snap) => {
          try { res.write(`data: ${JSON.stringify(snap)}\n\n`); } catch { /* closed */ }
        }).catch(() => {});
        const pushTimer = setInterval(() => {
          buildTelemetry(sector).then((snap) => {
            try { res.write(`data: ${JSON.stringify(snap)}\n\n`); } catch { /* closed */ }
          }).catch(() => {});
        }, 15_000);
        const heartbeat = setInterval(() => {
          try { res.write(": heartbeat\n\n"); } catch { /* closed */ }
        }, 25_000);
        req.on("close", () => {
          clearInterval(pushTimer);
          clearInterval(heartbeat);
          sseClients.delete(res);
        });
        return;
      }

      if (p === "/api/tle-pack") {
        securityHeaders(res);
        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": 'attachment; filename="skypass-tle-pack.txt"',
          "Cache-Control": "no-store",
        });
        return res.end(await liveTlePack());
      }

      if (serveStatic(req, res, p)) return;
      sendJson(req, res, 404, { error: "not found" });
    } catch (err) {
      try { sendJson(req, res, 500, { error: "internal error" }); } catch { /* socket gone */ }
    }
  });
}

/* Start when run directly (not when imported by tests). */
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  createServer().listen(PORT, HOST, () => {
    console.log(`[aerospace] listening on http://${HOST}:${PORT} — sectors: ${SECTORS.map((s) => s.id).join(",")}`);
  });
}
