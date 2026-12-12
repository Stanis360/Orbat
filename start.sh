#!/bin/sh
cd "$(dirname "$0")"
if [ ! -d node_modules/@anthropic-ai/sdk ] || [ ! -d node_modules/imapflow ] || [ ! -d node_modules/mailparser ] || [ ! -d node_modules/nodemailer ]; then
  npm install --omit=dev --no-audit --no-fund || echo "Hinweis: Zusatzpakete nicht installiert - Server laeuft trotzdem."
fi
exec node server.js
