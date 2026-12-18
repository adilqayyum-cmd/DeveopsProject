# Starts the project-local PostgreSQL 19 cluster on 127.0.0.1:5433.
# Data lives in <project>/.pgdata (git-ignored). The system PostgreSQL service on 5432 is untouched.

$ErrorActionPreference = 'Stop'

$pgBin = 'C:\Program Files\PostgreSQL\19\bin'
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root '.pgdata'
$log = Join-Path $data 'server.log'

if (-not (Test-Path (Join-Path $data 'PG_VERSION'))) {
    throw "Local cluster not found at $data. Run database/init_postgres.ps1 first."
}

& "$pgBin\pg_isready.exe" -h 127.0.0.1 -p 5433 *> $null
if ($LASTEXITCODE -eq 0) {
    Write-Host 'PostgreSQL is already running on 127.0.0.1:5433.'
    exit 0
}

& "$pgBin\pg_ctl.exe" -D $data -o "-p 5433 -c listen_addresses=127.0.0.1" -l $log start
if ($LASTEXITCODE -ne 0) {
    throw "Failed to start PostgreSQL. See $log"
}

Write-Host 'PostgreSQL started on 127.0.0.1:5433 (database: warehouse, user: warehouse).'
