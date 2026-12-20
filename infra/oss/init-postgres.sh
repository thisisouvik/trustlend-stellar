#!/bin/sh
set -eu

psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 <<'SQL'
\getenv app_password POSTGRES_APP_PASSWORD
\getenv statement_timeout DB_STATEMENT_TIMEOUT_MS
CREATE ROLE trustlend_app LOGIN PASSWORD :'app_password';
ALTER ROLE trustlend_app IN DATABASE trustlend SET statement_timeout TO :'statement_timeout';
GRANT CONNECT ON DATABASE trustlend TO trustlend_app;
GRANT USAGE ON SCHEMA public TO trustlend_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO trustlend_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO trustlend_app;
SQL
