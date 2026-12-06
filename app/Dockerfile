FROM node:22-bookworm-slim AS dependencies
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim AS web
WORKDIR /workspace
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /workspace/.next/standalone ./
COPY --from=build --chown=node:node /workspace/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node","server.js"]

FROM dependencies AS jobs
COPY --chown=node:node package.json tsconfig.json ./
COPY --chown=node:node src/lib ./src/lib
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node migrations ./migrations
ENV NODE_ENV=production
USER node
CMD ["npm","run","worker"]
