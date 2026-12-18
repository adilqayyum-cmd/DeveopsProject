# One-time setup for the project-local PostgreSQL 19 cluster on 127.0.0.1:5433.
# Safe to run when the cluster already exists: it does nothing in that case.
# The system PostgreSQL service on 5432 is untouched. No postgres superuser password is needed.

$ErrorActionPreference = 'Stop'

$pgBin = 'C:\Program Files\PostgreSQL\19\bin'
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root '.pgdata'
$pwfile = Join-Path $root '.pgpw.tmp'
$log = Join-Path $data 'server.log'
$appPassword = 'warehouse_local_dev_2026'

if (Test-Path (Join-Path $data 'PG_VERSION')) {
    Write-Host "Local cluster already initialized at $data."
} else {
    [System.IO.File]::WriteAllText($pwfile, $appPassword)
    try {
        & "$pgBin\initdb.exe" -D $data -U warehouse --pwfile=$pwfile --auth-host=scram-sha-256 --auth-local=trust --encoding=UTF8 --locale=C
        if ($LASTEXITCODE -ne 0) { throw "initdb failed with exit code $LASTEXITCODE" }
    } finally {
        Remove-Item $pwfile -Force -ErrorAction SilentlyContinue
    }
    Write-Host 'Local cluster initialized.'
}

& "$pgBin\pg_isready.exe" -h 127.0.0.1 -p 5433 *> $null
if ($LASTEXITCODE -ne 0) {
    & "$pgBin\pg_ctl.exe" -D $data -o "-p 5433 -c listen_addresses=127.0.0.1" -l $log start
    if ($LASTEXITCODE -ne 0) { throw "Failed to start PostgreSQL. See $log" }
}

$env:PGPASSWORD = $appPassword
try {
    $exists = & "$pgBin\psql.exe" -h 127.0.0.1 -p 5433 -U warehouse -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'warehouse'"
    if ($exists -notmatch '1') {
        & "$pgBin\createdb.exe" -h 127.0.0.1 -p 5433 -U warehouse -O warehouse warehouse
        if ($LASTEXITCODE -ne 0) { throw "createdb failed with exit code $LASTEXITCODE" }
        Write-Host 'Database "warehouse" created.'
    } else {
        Write-Host 'Database "warehouse" already exists.'
    }
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

Write-Host 'PostgreSQL is ready on 127.0.0.1:5433 (database: warehouse, user: warehouse).'
