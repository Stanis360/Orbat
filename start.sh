#!/bin/sh
cd "$(dirname "$0")"
[ -d node_modules/@anthropic-ai/sdk ] || npm install --omit=dev --no-audit --no-fund || echo "Hinweis: KI-Paket nicht installiert - Server laeuft trotzdem."
exec node server.js
