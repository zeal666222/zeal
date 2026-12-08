# Compatibility build for the admin portal served by the merged web workspace.
FROM node:22-bookworm-slim AS builder
WORKDIR /app

COPY package.json package-lock.json .npmrc ./
COPY apps ./apps
COPY packages ./packages
COPY tooling ./tooling

RUN npm ci --legacy-peer-deps
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_ADMIN_URL
ARG NEXT_PUBLIC_SITE_URL
RUN npm run build --workspace=web

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001
COPY --from=builder --chown=node:node /app /app
USER node
EXPOSE 3001
CMD ["npm", "run", "start", "--workspace=web", "--", "--hostname", "0.0.0.0"]
