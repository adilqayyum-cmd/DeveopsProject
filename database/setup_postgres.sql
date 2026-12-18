-- Local development bootstrap for the installed PostgreSQL server.
-- Run as the postgres superuser:
--   & "C:\Program Files\PostgreSQL\19\bin\psql.exe" -U postgres -h 127.0.0.1 -d postgres -f "C:\Users\dell\Desktop\Deveops project\database\setup_postgres.sql"
--
-- Safe to re-run:
--   * creates the warehouse role if missing, or resets its password if it already exists
--   * creates the warehouse database if missing
--   * makes warehouse the owner of the database and public schema
--
-- The password below must match POSTGRES_PASSWORD / DATABASE_URL in the project's .env file.

\set ON_ERROR_STOP on

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'warehouse') THEN
        ALTER ROLE warehouse WITH LOGIN PASSWORD 'warehouse_local_dev_2026';
        RAISE NOTICE 'Role "warehouse" already existed: password synchronized with .env.';
    ELSE
        CREATE ROLE warehouse LOGIN PASSWORD 'warehouse_local_dev_2026';
        RAISE NOTICE 'Role "warehouse" created.';
    END IF;
END
$$;

SELECT 'CREATE DATABASE warehouse OWNER warehouse'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'warehouse')\gexec

ALTER DATABASE warehouse OWNER TO warehouse;
GRANT ALL PRIVILEGES ON DATABASE warehouse TO warehouse;

\connect warehouse
ALTER SCHEMA public OWNER TO warehouse;
GRANT ALL ON SCHEMA public TO warehouse;

\echo 'PostgreSQL role and database are ready.'
