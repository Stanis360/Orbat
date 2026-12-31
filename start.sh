#!/bin/sh
cd "$(dirname "$0")"
if [ ! -d node_modules/nodemailer ]; then
  npm install --omit=dev --no-audit --no-fund || echo "Hinweis: Zusatzpakete nicht installiert - Server laeuft trotzdem."
fi
exec node server.js
