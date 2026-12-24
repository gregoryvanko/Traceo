# Image de production de Traceo (serveur Express + front servi tel quel).
# Aucune configuration ni aucun secret dans l'image : tout passe par les variables
# d'environnement du container (voir .env.prod.example). Le fichier .env n'est jamais copié
# (exclu par .dockerignore).

FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Dépendances de production seulement, installées à partir du lockfile.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Code de l'application : seulement ce qui sert à l'exécution.
COPY server ./server
COPY public ./public

# Le serveur ne tourne pas en root.
USER node

EXPOSE 3000

# Sonde de santé : GET /api/health (public, 200 si serveur et base OK, 503 sinon).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
