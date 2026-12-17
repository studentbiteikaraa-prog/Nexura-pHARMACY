<#
.SYNOPSIS
  Creates a timestamped PostgreSQL backup using pg_dump before running migrations.
#>
param(
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$BackupDir = "backups"
)

if (-not $DatabaseUrl) {
  Write-Error "DATABASE_URL is not set. Provide -DatabaseUrl or set `$env:DATABASE_URL."
  exit 1
}

$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $pgDump) {
  $pg16 = "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe"
  if (Test-Path $pg16) { $pgDump = $pg16 }
}

if (-not $pgDump) {
  Write-Error "pg_dump not found in PATH or C:\Program Files\PostgreSQL\16\bin\pg_dump.exe"
  exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $BackupDir "pharmacy_erp_$timestamp.dump"

Write-Output "Backing up target database to $outFile ..."
& $pgDump --format=custom --no-owner --no-acl --file="$outFile" "$DatabaseUrl"
if ($LASTEXITCODE -ne 0) {
  Write-Error "pg_dump failed with exit code $LASTEXITCODE. Aborting."
  exit $LASTEXITCODE
}

Write-Output "Backup completed: $outFile"
