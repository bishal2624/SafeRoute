param(
  [ValidateSet("start", "stop", "status")]
  [string]$Action = "start"
)

$pgBin = "C:\Program Files\PostgreSQL\18\bin"
$pgData = Join-Path (Split-Path -Parent $PSScriptRoot) ".pgdata"

if (-not (Test-Path "$pgBin\pg_ctl.exe")) {
  Write-Error "PostgreSQL 18 binaries not found at $pgBin. Use docker compose up -d or provide DATABASE_URL."
  exit 1
}

if (-not (Test-Path $pgData)) {
  Write-Error "Local data cluster $pgData not found. Initialize with initdb or use docker compose up -d."
  exit 1
}

switch ($Action) {
  "start" {
    & "$pgBin\pg_ctl.exe" -D $pgData -l "$pgData\postgres.log" -o "-p 55432" start
  }
  "stop" {
    & "$pgBin\pg_ctl.exe" -D $pgData stop
  }
  "status" {
    & "$pgBin\pg_ctl.exe" -D $pgData status
  }
}
