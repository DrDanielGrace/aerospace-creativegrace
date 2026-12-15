#!/usr/bin/env bash
# Deploy aerospace.creativegrace.tech to the Contabo VPS.
# Usage: ./deploy/deploy.sh [ssh-host]   (defaults to cg-vps)
set -euo pipefail

REMOTE="${1:-cg-vps}"
DEST="/opt/aerospace-creativegrace"

echo "== building locally =="
npm run build

echo "== syncing to ${REMOTE}:${DEST} =="
ssh "${REMOTE}" "mkdir -p ${DEST}"
rsync -az --delete \
  --exclude node_modules --exclude .git --exclude src --exclude tests \
  dist package.json package-lock.json "${REMOTE}:${DEST}/"

echo "== installing deps + restarting =="
ssh "${REMOTE}" "cd ${DEST} && npm ci --omit=dev && chown -R aerospace:aerospace ${DEST} && systemctl restart aerospace-cg && systemctl status aerospace-cg --no-pager | head -8"

echo "== done — https://aerospace.creativegrace.tech =="
