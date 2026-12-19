# Self-host TrustLend with Docker Compose

The stack runs on one Linux host with Docker Engine and Compose v2. It uses
PostgreSQL 16 through PgBouncer in transaction mode, Valkey 8 for rate limits
and analytics caching, and a private MinIO bucket for KYC documents. A worker
calls the existing scheduled endpoints. Prometheus scrapes the authenticated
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

## Development

Run Next.js with file sync while using the same infrastructure.

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build --watch
```

Set the Stellar testnet contract IDs and sign-in credentials from
[.env.example](../.env.example) when testing wallet flows. Variables beginning
with `NEXT_PUBLIC_` that are listed in Compose are compiled into the browser
bundle, so rebuild the app image after changing them. Mailpit accepts local
SMTP on port 1025 inside the Compose network. The app submits its existing
email templates to Mailpit's send API. Set `MAILPIT_URL=` and supply the Resend
settings if you need delivery outside the local inbox. [Mailpit send API](https://mailpit.axllent.org/docs/api-v1/)

The worker runs payment reminders, default management and reputation scoring
at the UTC times in `vercel.json`. Set `ENABLE_ONCHAIN_KEEPERS=true` after
configuring the price oracle and liquidation signer and contract IDs. This
schedules those jobs every five minutes. Run one worker per deployment and
use a single scheduler for those endpoints.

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
