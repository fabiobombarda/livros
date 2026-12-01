#!/bin/sh
# Inicia o servidor: instala dependências e compila a interface só quando necessário.
set -e
cd /app
git config --global --add safe.directory /app 2>/dev/null || true
git config --global user.name "Livros (servidor)" 2>/dev/null || true
git config --global user.email "servidor@livros.local" 2>/dev/null || true
LOCKHASH=$(sha256sum package-lock.json | cut -d' ' -f1)
if [ ! -f node_modules/.lockhash ] || [ "$(cat node_modules/.lockhash)" != "$LOCKHASH" ]; then
  echo "[livros] instalando dependências…"
  NODE_ENV=development npm ci --no-audit --no-fund
  echo "$LOCKHASH" > node_modules/.lockhash
fi
SRCHASH=$(find web/src web/index.html web/vite.config.js scripts/copy-vendor.mjs -type f -exec sha256sum {} + | sort | sha256sum | cut -d' ' -f1)
if [ ! -f web/dist/index.html ] || [ ! -f web/dist/.srchash ] || [ "$(cat web/dist/.srchash)" != "$SRCHASH" ]; then
  echo "[livros] compilando a interface…"
  npm run build --silent
  echo "$SRCHASH" > web/dist/.srchash
fi
exec node --disable-warning=ExperimentalWarning server/index.js
