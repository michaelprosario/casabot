# Build the Angular UI and copy it into backend/static/app for the Python backend to serve at /app/.
#   $env:SKIP_INSTALL = "1"   skip `npm ci`
#   $env:UI_PROJECT = "..."   Angular project name (default: frontend)
$ErrorActionPreference = "Stop"

$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$Frontend = Join-Path $Root "frontend"
$Target = Join-Path $Root "backend/static/app"
$Project = if ($env:UI_PROJECT) { $env:UI_PROJECT } else { "frontend" }

Push-Location $Frontend
try {
  if ($env:SKIP_INSTALL -ne "1") {
    Write-Host "▶ Installing frontend dependencies"
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
  }
  Write-Host "▶ Building Angular (production, base-href /app/)"
  npx ng build --configuration production --base-href /app/
  if ($LASTEXITCODE -ne 0) { throw "ng build failed" }
} finally {
  Pop-Location
}

$Dist = Join-Path $Frontend "dist/$Project/browser"
if (-not (Test-Path (Join-Path $Dist "index.html"))) { throw "Build output not found at $Dist" }

Write-Host "▶ Copying $Dist → $Target"
if (Test-Path $Target) { Remove-Item -Recurse -Force $Target }
New-Item -ItemType Directory -Force -Path $Target | Out-Null
Copy-Item -Recurse -Path (Join-Path $Dist "*") -Destination $Target

Write-Host "✔ UI ready. Start the backend and open http://localhost:2024/app/"
