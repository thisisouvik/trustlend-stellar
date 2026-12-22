# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS node-base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM node-base AS dependencies
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm HUSKY=0 npm ci

FROM dependencies AS development
RUN chown node:node /app
COPY --chown=node:node . .
USER node
CMD ["npm", "run", "dev:lan"]

FROM dependencies AS builder
COPY . .
ARG NEXT_PUBLIC_ADMIN_ADDRESS
ARG NEXT_PUBLIC_AUTO_COMPOUND_VAULT_CONTRACT_ID
ARG NEXT_PUBLIC_BORROWER_LOYALTY_CONTRACT_ID
ARG NEXT_PUBLIC_DEFAULT_CONTRACT_ID
ARG NEXT_PUBLIC_ESCROW_CONTRACT_ID
ARG NEXT_PUBLIC_EVM_RPC_URL
ARG NEXT_PUBLIC_GOVERNANCE_CONTRACT_ID
ARG NEXT_PUBLIC_LENDING_CONTRACT_ID
ARG NEXT_PUBLIC_LIQUIDATION_AUCTION_CONTRACT_ID
ARG NEXT_PUBLIC_MULTISIG_ADMIN_CONTRACT_ID
ARG NEXT_PUBLIC_ONCHAIN_LOAN_LIFECYCLE
ARG NEXT_PUBLIC_PLATFORM_STELLAR_ADDRESS
ARG NEXT_PUBLIC_POOLED_LENDING_CONTRACT_ID
ARG NEXT_PUBLIC_REFERRAL_REWARDS_CONTRACT_ID
ARG NEXT_PUBLIC_REPUTATION_CONTRACT_ID
ARG NEXT_PUBLIC_SEP24_ANCHOR_HOME_DOMAIN
ARG NEXT_PUBLIC_SEP24_ASSET_CODE
ARG NEXT_PUBLIC_SEP24_ASSET_ISSUER
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SIWS_DOMAIN
ARG NEXT_PUBLIC_SOLANA_RPC_URL
ARG NEXT_PUBLIC_SOROBAN_RPC_URL
ARG NEXT_PUBLIC_STELLAR_FRIENDBOT_URL
ARG NEXT_PUBLIC_STELLAR_HORIZON_URL
ARG NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE
ARG NEXT_PUBLIC_TLEND_TOKEN_CONTRACT_ID
ARG NEXT_PUBLIC_TREASURY_CONTRACT_ID
ARG NEXT_PUBLIC_USDC_CONTRACT_ID
ARG NEXT_PUBLIC_USDC_LENDING_POOL_CONTRACT_ID
ARG NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
ARG NEXT_PUBLIC_WALLETCONNECT_RELAY_URL
ARG NEXT_PUBLIC_ZK_CREDIT_VERIFIER_CONTRACT_ID
RUN NEXT_OUTPUT=standalone npm run build

FROM dependencies AS migrator
COPY drizzle.config.ts tsconfig.json ./
COPY lib/db/schema.ts ./lib/db/schema.ts
COPY drizzle ./drizzle
USER node
CMD ["npm", "run", "db:migrate"]

FROM dependencies AS worker
COPY tsconfig.json ./
COPY lib ./lib
COPY scripts ./scripts
COPY types ./types
USER node
CMD ["./node_modules/.bin/tsx", "scripts/worker.ts"]

# The patched MinIO community release is distributed as source.
FROM golang:1.25-bookworm AS minio-build
ENV CGO_ENABLED=0
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    go install github.com/minio/minio@RELEASE.2025-10-15T17-29-55Z

FROM minio-build AS minio-client-build
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    go install github.com/minio/mc@RELEASE.2025-08-13T08-35-41Z

FROM alpine:3.23 AS minio
COPY --from=minio-build /go/bin/minio /usr/local/bin/minio
RUN mkdir /data && chown nobody:nobody /data
USER nobody
ENTRYPOINT ["minio"]
CMD ["server", "/data", "--console-address", ":9001"]

FROM alpine:3.23 AS minio-init
COPY --from=minio-client-build /go/bin/mc /usr/local/bin/mc
COPY infra/oss/init-minio.sh /init-minio.sh
ENV HOME=/tmp
USER nobody
CMD ["/bin/sh", "/init-minio.sh"]

FROM node-base AS runtime
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
