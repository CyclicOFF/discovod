FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080
ENV DB_PATH=/data/db/discovod.db
ENV UPLOADS_DIR=/data/uploads
ENV BACKUP_DIR=/data/backups

VOLUME ["/data/db", "/data/uploads", "/data/backups"]
EXPOSE 8080

CMD ["node", "dist/server.js"]
