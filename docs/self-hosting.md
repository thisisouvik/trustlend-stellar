# Self-host TrustLend with Docker Compose

The stack runs on one Linux host with Docker Engine and Compose v2. It uses
PostgreSQL 16 through PgBouncer in transaction mode, Valkey 8 for rate limits
and analytics caching, and a private MinIO bucket for KYC documents. A worker
runs scheduled tasks directly through BullMQ. Prometheus scrapes the authenticated
app metrics endpoint and Grafana provisions Prometheus as its default data
source. Mailpit captures development email.

## First run

From the repository root, create the local environment file once. It is
Git-ignored. Use a shell with OpenSSL to generate the secrets.

```sh
test ! -e .env && (
  umask 077
  cp .env.oss.example .env
  for name in POSTGRES_ADMIN_PASSWORD POSTGRES_APP_PASSWORD VALKEY_PASSWORD \
    MINIO_ROOT_PASSWORD S3_SECRET_ACCESS_KEY SESSION_SECRET CRON_SECRET \
    METRICS_BEARER_TOKEN GRAFANA_ADMIN_PASSWORD
  do
    secret=$(openssl rand -hex 32) || exit 1
    sed -i "s/^${name}=.*$/${name}=${secret}/" .env
  done
)
```

Set `NEXT_PUBLIC_SITE_URL` to your public HTTPS origin for a VPS, or leave the
localhost default. Then launch the production build and wait for health checks.

```sh
docker compose up -d --build --wait
```

Compose applies Drizzle migrations directly to PostgreSQL and provisions the
private KYC bucket before starting the app. The app uses its own limited
database role and object storage credentials. Its readiness check verifies the
migration, the cache connection and access to the bucket. The first build
compiles MinIO's patched community release from source inside Docker.

Open the app at `http://localhost:3000`, Grafana at `http://localhost:3001` with
user `admin` and `GRAFANA_ADMIN_PASSWORD`, and Mailpit at
`http://localhost:8025`. The database, pooler, cache, MinIO and Prometheus
remain on the Compose network. Check the service status and logs after startup.

The app uses the bundled Valkey service by default. Set `REDIS_URL` in `.env`
to use an external Redis or Valkey endpoint across multiple app instances.
See [shared storage](rate-limiting.md#shared-storage) for provider precedence,
required commands and outage behavior.

```sh
docker compose ps -a
docker compose logs migrate minio-init app worker
curl --fail http://localhost:3000/healthz
```

The `migrate` and `minio-init` jobs should exit successfully. In Grafana
Explore, query `up{job="trustlend"}` and expect a value of 1 after the first scrape.

## Database connections

Compose uses `DATABASE_DRIVER=pg`. The app shares one TCP pool between
`getDb()` and `getPooledDb()`. For a hosted Neon deployment, `DATABASE_DRIVER=neon`
uses HTTP for ordinary queries and opens a WebSocket pool for transactions.
Leave the driver unset or set it to `auto` to select Neon for `*.neon.tech`
and TCP for other hosts. An explicit driver applies to both database URLs.

Set `READ_DATABASE_URL` to a read-only replica for platform analytics and the
open loan listings on the marketplace. These reads can lag behind writes.
Profiles, funding history, writes and transactions stay on `DATABASE_URL`.
With a blank or identical replica URL, `getReadDb()` reuses the primary.

Each application process has its own pools. A separate TCP replica adds a
second pool, so include both in your connection budget. The following
settings apply to TCP and WebSocket pools. Use positive integers.

| Setting | Default | Purpose |
| --- | ---: | --- |
| `DB_POOL_MAX` | 10 | Maximum clients per pool |
| `DB_IDLE_TIMEOUT_MS` | 30000 | Time before retiring an idle client |
| `DB_CONNECT_TIMEOUT_MS` | 5000 | Time allowed to acquire a connection |
| `DB_STATEMENT_TIMEOUT_MS` | 15000 | Time allowed for a PostgreSQL statement |

Direct connections send `statement_timeout` at startup. The app recognizes
transaction poolers by ports 6432 and 6543 or hostnames containing a
`pgbouncer` or `pooler` segment. Add `?pgbouncer=true` to a custom pooler URL
or `&pgbouncer=true` after existing parameters. Use `pgbouncer=false` to
override detection for a direct connection.

[PgBouncer restricts startup parameters](https://www.pgbouncer.org/config.html#ignore_startup_parameters).
For pooled connections the client waits one extra second for the server to
cancel a slow statement. A client timeout alone does not cancel work on the
server. Configure the server limit on the application role.

Compose sets the role timeout when initializing a new database. For an existing
volume, an external pooler, or a later timeout change, run the following as a
database administrator on the direct connection. Substitute the app role,
database name and desired value in milliseconds. Recycle the pooler's backend
connections so new sessions pick up the change.

```sql
ALTER ROLE trustlend_app IN DATABASE trustlend SET statement_timeout TO '15000ms';
```

## Development

Run Next.js with file sync while using the same infrastructure.

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build --watch
```

Set the Stellar testnet contract IDs and sign-in credentials from
[.env.example](../.env.example) when testing wallet flows. Variables beginning
with `NEXT_PUBLIC_` that are listed in Compose are compiled into the browser
bundle, so rebuild the app image after changing them. Mailpit accepts local
SMTP on port 1025 inside the Compose network. Compose uses Nodemailer with
`EMAIL_PROVIDER=smtp` and `SMTP_URL=smtp://mailpit:1025`. Trigger a notification
and check the local inbox at http://localhost:8025. For a relay, configure
`SMTP_FROM_EMAIL` and an SMTP URL with percent-encoded credentials and TLS.
Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL` for Resend.
Outside Compose, leaving the provider unset preserves Mailpit HTTP when
`MAILPIT_URL` is set and otherwise selects Resend.

Run `npm run worker` with DATABASE_URL and REDIS_URL (or VALKEY_HOST and
VALKEY_PASSWORD). Compose supplies these. The worker polls prices every 5s
using the existing dry-run publisher, checks defaults every minute, checks
payments every 5 minutes and updates reputation hourly. Liquidation checks
run every 30s when ENABLE_ONCHAIN_KEEPERS=true. Keep this flag consistent
across replicas. Use only one scheduler system per deployment. The HTTP cron
routes remain independent manual triggers and do not share worker leases.

Run `npm run webhooks:listener` with the same Redis configuration to enqueue
deliveries. Without Redis the listener retains direct delivery. Failed jobs
retry with exponential backoff up to four total attempts. Inspect dead-letter
events in worker logs and the most recent 2000 failed jobs in the BullMQ
trustlend-keepers queue. Delivery is at least once. Restrict access to Valkey
because queued payloads can include borrower information.

## Deploy on a single VM

An OCI Always Free Ampere instance is an Arm64 option where capacity is
available. Oracle currently lists up to 2 OCPUs and 12 GB RAM for eligible A1
usage. Use a standard Linux image with Docker Engine and Compose already
available, clone the repository, and run the same Compose command after
setting the environment. [OCI Always Free compute](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

An existing Linux VM is another Compose target. Fly Machines use a different
deployment workflow. Moving the stack there requires separate Machine
definitions and durable volumes, so check compute, volume and networking
costs before planning a Fly deployment. [Fly pricing](https://fly.io/pricing/)

On a public host, forward HTTPS to `127.0.0.1:3000` from a reverse proxy.
Configure the proxy to overwrite `X-Real-IP` with the actual client IP, and
keep the application port bound to loopback. This Caddyfile entry configures
the proxy on the host.

```caddyfile
trustlend.example.com {
  @internal path /healthz /api/metrics /api/cron/*
  respond @internal 404
  reverse_proxy 127.0.0.1:3000 {
    header_up X-Real-IP {remote_host}
  }
}
```

Access Grafana and Mailpit through an SSH tunnel when administering the VM
remotely. Back up PostgreSQL and the private KYC bucket to separate storage.
When moving an existing deployment off Vercel Blob, copy its private objects
to MinIO using the original keys so the saved profile references continue to
resolve. For an existing Compose deployment, preserve the named volumes
during upgrades. PostgreSQL reads its initial credentials and creates the app
role when the data directory is initialized, so rotate live database
credentials in PostgreSQL as well as in `.env`.

For a deployment targeting 1,000 or more registered users, measure peak
traffic before choosing a VM size. Start with the bundled 20-connection
PgBouncer pool, then use database saturation, memory use, and request latency
from a representative load test to tune resources. The number of registered
accounts alone does not describe concurrent load. The stack uses one host
and its local volumes.

## Monitoring

Open Grafana at http://localhost:3001 and select the TrustLend folder.
Compose provisions API, DB, Cache, Worker and RPC dashboards. Prometheus
scrapes every 30 seconds. Rate panels need at least two samples. DB graphs
show the application's TCP and WebSocket pools, excluding stateless Neon
HTTP requests. Cache graphs measure platform analytics requests.

The Worker dashboard reads cron metrics from the app by default. With the
separate BullMQ worker from #544, set `infra/oss/worker-targets.json` to
`[{"targets":["worker:8090"]}]` and recreate Prometheus. Both targets use
METRICS_BEARER_TOKEN. Keep the metrics ports internal.

Next.js server spans provide API latency and status. The Node tracer propagates
W3C context. Set OTEL_EXPORTER_OTLP_TRACES_ENDPOINT to a trusted OTLP/HTTP
receiver URL ending in /v1/traces to export traces. Leave it blank to disable
export. Apply access controls and URL redaction at the receiver. The RPC
dashboard separates Stellar contract calls from synthetic health probes.
Compose probes configured Stellar, EVM and Solana URLs every 30 seconds.
Set RPC_PROBES_ENABLED=false to disable these background requests.

Alertmanager groups alerts locally without outbound delivery. To enable
notifications, mount infra/oss/alertmanager.external.example.yml in place of
alertmanager.yml, remove unused receiver blocks, set the channel or chat ID
and mount matching read-only secret files under /run/secrets. Keep credentials
out of Git. Validate the running stack with:

```sh
docker compose exec prometheus promtool check config /etc/prometheus/prometheus.yml
docker compose exec alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
docker compose logs grafana prometheus alertmanager
```
