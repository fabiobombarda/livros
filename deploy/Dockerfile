# Imagem do servidor Livros. O código fica na VPS (pasta montada em /app), não dentro da imagem:
# assim a manutenção altera o código, registra no git e reinicia sem reconstruir nada.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git tar ca-certificates tzdata && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production DATA_DIR=/data APP_DIR=/app TZ=America/Sao_Paulo PORT=3000
WORKDIR /app
EXPOSE 3000
CMD ["sh", "/app/deploy/entrypoint.sh"]
