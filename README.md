# Aerospace Command — aerospace.creativegrace.tech

![OSS Club · Winter ’27](./oss-club-light.svg)

Live site: <https://aerospace.creativegrace.tech>

Aerospace Mission Control & Engineering Console. Live ADS-B radar, SGP4
orbital mechanics, METAR weather, and Flight Deck dispatch calculators — built
and operated by Daniel Ayobamidele Grace.

## Core views

- **Overview** — mission-control summary of live traffic and satellites,
  with a downloadable TLE pack.
- **Radar** — live ADS-B radar scope over a world map.
- **Flight Deck** — dispatch calculators and flight-workbench tools.
- **Fleet** — fleet manifest view.

## Backend API

Served by the Node HTTP/SSE server in `server/`:

- `GET /api/telemetry` — telemetry snapshot per sector.
- `GET /api/stream` — Server-Sent Events stream of live telemetry updates.
- `GET /api/tle-pack` — downloadable TLE pack for orbit propagation.

## Stack

- **React 19** + **TypeScript** + **Vite 6** — front end
- **satellite.js** — SGP4 orbit propagation in the browser
- **Node HTTP/SSE server** (`server/`) — telemetry API and live stream
- **Deployment** — Caddy reverse proxy + systemd unit (`deploy/Caddyfile.snippet`,
  `deploy/aerospace-cg.service`, `deploy/deploy.sh`)

## Commands

```bash
npm run dev        # Vite dev server
npm run build      # client build + server bundle (scripts/build-server.mjs)
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm start          # node dist/server/index.js
```
