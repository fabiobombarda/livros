#!/usr/bin/env bash
# Aplica uma nova versão enviada como pacote .zip:  bash deploy/atualizar.sh /caminho/livros-nova.zip
set -euo pipefail
APP=/opt/livros/app; ZIP="$1"; TMP=$(mktemp -d)
unzip -q "$ZIP" -d "$TMP"; SRC=$(find "$TMP" -maxdepth 2 -name package.json -printf '%h\n' | head -1)
docker exec livros node -e "import('/app/server/backup.js').then(m=>console.log(m.backupNow('antes-de-atualizar')))" || true
rsync -a --delete --exclude .git --exclude node_modules --exclude web/dist --exclude data --exclude deploy/.env "$SRC/" "$APP/"
cd "$APP" && git add -A && git commit -qm "Atualização $(date +%F)" || true
docker restart livros && echo "Atualizado. Veja: docker logs -f livros"
