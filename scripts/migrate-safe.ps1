<#
.SYNOPSIS
  Safe migration runner: validates schema, backs up target DB, and deploys Prisma migrations.
  Never uses prisma migrate reset.
#>
param(
  [string]$DatabaseUrl = $env:DATABASE_URL
)

if (-not $DatabaseUrl) {
  Write-Error "DATABASE_URL is not set. Refusing to run migration."
  exit 1
}

$env:DATABASE_URL = $DatabaseUrl

Write-Output "1. Validating Prisma schema..."
npx --workspace=@pharmacy-erp/api prisma validate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output "2. Taking pre-migration backup..."
& "$PSScriptRoot\backup-db.ps1" -DatabaseUrl $DatabaseUrl
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output "3. Deploying version-controlled migrations..."
npx --workspace=@pharmacy-erp/api prisma migrate deploy
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output "4. Regenerating Prisma Client..."
npm run prisma:generate
