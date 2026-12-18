# Stops the project-local PostgreSQL 19 cluster. The system service on 5432 is untouched.

$ErrorActionPreference = 'Stop'

$pgBin = 'C:\Program Files\PostgreSQL\19\bin'
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root '.pgdata'

if (-not (Test-Path (Join-Path $data 'PG_VERSION'))) {
    Write-Host 'No project-local PostgreSQL cluster found.'
    exit 0
}

& "$pgBin\pg_ctl.exe" -D $data stop
if ($LASTEXITCODE -ne 0) {
    throw 'Failed to stop PostgreSQL. Check whether it is running with pg_ctl status.'
}

Write-Host 'PostgreSQL stopped.'
