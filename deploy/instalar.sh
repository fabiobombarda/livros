#!/usr/bin/env bash
# Instalação na VPS (Ubuntu 24.04). Rodar como root, de dentro da pasta descompactada:  bash deploy/instalar.sh
set -euo pipefail
APP=/opt/livros/app; DATA=/opt/livros/data
echo "== Livros — Improbabilis Labs: instalação =="
command -v docker >/dev/null || { echo "Instalando Docker…"; apt-get update -y && apt-get install -y docker.io docker-compose-v2 || { curl -fsSL https://get.docker.com | sh; }; }
docker compose version >/dev/null 2>&1 || apt-get install -y docker-compose-v2 || apt-get install -y docker-compose-plugin
command -v git >/dev/null || apt-get install -y git
# IP público da VPS (o Caddy escuta só nele; Tailscale e outros IPs ficam de fora)
PUBLIC_IP=$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}')
echo "IP público: $PUBLIC_IP"
# portas 80/443 precisam estar livres nesse IP (ou em todos os IPs)
CONFLITO=$(ss -ltnpH | awk '{print $4, $6}' | grep -E "^(0\.0\.0\.0|\*|\[::\]|${PUBLIC_IP//./\\.}):(80|443) " | grep -v caddy || true)
if [ -n "$CONFLITO" ]; then
  echo; echo "ATENÇÃO: as portas 80/443 do IP público já estão em uso:"; echo "$CONFLITO"
  echo "Não mexi em nada. Mande esta mensagem ao Claude para ajustar."; exit 1
fi
read -rp "E-mail para o certificado HTTPS (Let's Encrypt): " ACME
mkdir -p "$APP" "$DATA"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$SRC" != "$APP" ]; then cp -a "$SRC/." "$APP/"; fi
cd "$APP"
[ -d .git ] || { git init -q && git add -A && git -c user.name="Fábio" -c user.email="fabio@improbabilis.com.br" commit -qm "Instalação inicial"; }
printf "ACME_EMAIL=%s\nLIVROS_DATA=%s\nPUBLIC_IP=%s\n" "$ACME" "$DATA" "$PUBLIC_IP" > deploy/.env
cd deploy && docker compose --env-file .env up -d --build
if command -v ufw >/dev/null && ufw status | grep -q active; then ufw allow 80/tcp; ufw allow 443/tcp; ufw allow 443/udp; fi
echo; echo "Pronto. Acompanhe a primeira inicialização (instala e compila, ~2 a 4 min):"
echo "  docker logs -f livros"
echo "Depois abra https://livros.improbabilis.com.br e crie a conta do administrador."
