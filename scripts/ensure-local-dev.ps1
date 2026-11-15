# Start (or refresh) local web + API dev servers for http://localhost:5173/
# Used by pnpm save, Start-VNDRLY-Dev.ps1, and TestFlight build scripts.

param(
  [switch]$OpenBrowser,
  [switch]$RefreshApi,
  [switch]$Recover,
  [switch]$Strict
)

$ErrorActionPreference = "Stop"

$Repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$NodeDir = Join-Path $Repo ".local\tools"
$env:Path = "$NodeDir;C:\Program Files\nodejs;$env:APPDATA\npm;" + $env:Path
Remove-Item Env:NODE_OPTIONS -ErrorAction SilentlyContinue
$env:VNDRLY_LOAD_ENV_LOCAL = "1"
$selection = & node (Join-Path $Repo 'scripts/local-preview-checkout.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Local checkout is older than the shipped release.' }
$Repo = ($selection | ConvertFrom-Json).root

function Test-PortListening {
  param([int]$Port)
  $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  return $null -ne $conn
}

function Wait-ForPort {
  param(
    [int]$Port,
    [string]$Label,
    [int]$TimeoutSeconds = 120
  )
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-PortListening -Port $Port) {
      return $true
    }
    Write-Host "  Waiting for $Label on :$Port..."
    Start-Sleep -Seconds 3
  }
  return $false
}

function Stop-PortListener {
  param([int]$Port)
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object {
      Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}

function Stop-OrphanVitePorts {
  # Vite falls back to 5174/5175 when strictPort was off — kill strays so
  # Edge/Chrome always use the canonical http://localhost:5173/ URL.
  foreach ($port in 5174, 5175, 5176) {
    Stop-PortListener -Port $port
  }
}

function Stop-DuplicateViteWatchers {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'run-vite-local\.mjs' } |
    ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
}

function Stop-LocalRunners {
  param([string]$ServicePattern = 'api|vite|expo')
  $processes = @(Get-CimInstance Win32_Process)
  $ids = @($processes | Where-Object {
    $_.Name -eq 'node.exe' -and $_.CommandLine -match "run-($ServicePattern)-local\.mjs"
  } | Select-Object -ExpandProperty ProcessId)
  do {
    $children = @($processes | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | Select-Object -ExpandProperty ProcessId)
    $ids += $children
  } while ($children.Count -gt 0)
  foreach ($serviceId in $ids) { Stop-Process -Id $serviceId -Force -ErrorAction SilentlyContinue }
}

function Assert-ServiceCheckout {
  param([int]$Port)
  $processes = @(Get-CimInstance Win32_Process)
  foreach ($listener in @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)) {
    $currentId = $listener.OwningProcess
    $matched = $false
    $visited = @()
    while ($currentId -and $currentId -notin $visited) {
      $visited += $currentId
      $process = $processes | Where-Object ProcessId -eq $currentId | Select-Object -First 1
      if (-not $process) { break }
      if ($process.CommandLine -like "*$Repo*" -and $process.CommandLine -match 'run-(api|vite|expo)-local\.mjs') { $matched = $true; break }
      $currentId = $process.ParentProcessId
    }
    if (-not $matched) { throw "Port $Port is served by another checkout. Run pnpm wake with recovery before treating it as current." }
  }
}

function Test-ViteApiProxy {
  try {
    $resp = Invoke-WebRequest -Uri "http://localhost:5173/api/healthz" -UseBasicParsing -TimeoutSec 5
    return $resp.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Wait-ForApiHealth {
  param([int]$TimeoutSeconds = 180)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-PortListening -Port 8080) {
      try {
        $resp = Invoke-WebRequest -Uri "http://localhost:8080/api/health" -UseBasicParsing -TimeoutSec 3
        if ($resp.StatusCode -eq 200) { return $true }
      } catch {
        # port up but not ready yet
      }
    }
    Write-Host "  Waiting for API on :8080..."
    Start-Sleep -Seconds 3
  }
  return $false
}

$apiScript = Join-Path $Repo "scripts/start-api-dev.ps1"
$viteScript = Join-Path $Repo "scripts/start-vite-dev.ps1"

if ($Recover) {
  Write-Host "Recovering local dev - stopping listeners on :8080 and :5173..."
  Stop-LocalRunners
  Stop-PortListener -Port 8080
  Stop-PortListener -Port 5173
  Stop-PortListener -Port 8081
  Stop-PortListener -Port 8099
  Stop-OrphanVitePorts
  Start-Sleep -Seconds 2
}

if (-not (Test-Path "$Repo/artifacts/api-server/dist/index.mjs")) {
  Write-Host "Building API (first run)..."
  Set-Location $Repo
  npm exec --yes pnpm@9.15.9 -- --filter @workspace/api-server run build
}

$apiUp = if ($Recover) { $false } else { Test-PortListening -Port 8080 }
$viteUp = if ($Recover) { $false } else { Test-PortListening -Port 5173 }
$viteStarted = $false

if ($RefreshApi -and $apiUp) {
  Write-Host "Restarting local API on :8080..."
  Stop-LocalRunners -ServicePattern 'api'
  Stop-PortListener -Port 8080
  Start-Sleep -Seconds 2
  $apiUp = $false
}

if (-not $apiUp) {
  Write-Host "Starting local API on :8080..."
  $apiLogDir = Join-Path $Repo '.local'
  New-Item -ItemType Directory -Path $apiLogDir -Force | Out-Null
  Start-Process powershell -WindowStyle Hidden -ArgumentList @(
    "-ExecutionPolicy", "Bypass", "-File", ('"' + $apiScript + '"')
  ) -RedirectStandardOutput (Join-Path $apiLogDir 'api-startup.out.log') -RedirectStandardError (Join-Path $apiLogDir 'api-startup.err.log')
  if (-not (Wait-ForApiHealth -TimeoutSeconds 180)) {
    Write-Host "API did not become healthy on :8080 within 3 minutes." -ForegroundColor $(if ($Strict) { "Red" } else { "Yellow" })
    if ($Strict) { exit 1 }
  }
} else {
  Write-Host "Local API already running on :8080"
}

if ($viteUp -and -not (Test-ViteApiProxy)) {
  Write-Host "Vite is up but /api proxy is not wired - restarting web on :5173..."
  Stop-PortListener -Port 5173
  Start-Sleep -Seconds 2
  $viteUp = $false
}

if (-not $viteUp) {
  Write-Host "Starting local web on :5173..."
  Start-Process powershell -WindowStyle Hidden -ArgumentList @(
    "-NoExit", "-ExecutionPolicy", "Bypass", "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'VNDRLY Web (5173)'; & '$viteScript'"
  )
  if (-not (Wait-ForPort -Port 5173 -Label "web" -TimeoutSeconds 60)) {
    Write-Host "Web did not start on :5173 within 1 minute." -ForegroundColor $(if ($Strict) { "Red" } else { "Yellow" })
    if ($Strict) { exit 1 }
  }
  if (-not (Test-ViteApiProxy)) {
    Write-Host "Web started but /api proxy check failed (http://localhost:5173/api/healthz)." -ForegroundColor Yellow
    Write-Host "  Start web via pnpm wake - not raw vite without VITE_API_PROXY_TARGET."
  }
  $viteStarted = $true
} else {
  Write-Host "Local web already running on :5173 (api proxy ok)"
}

Stop-OrphanVitePorts

if (-not (Test-PortListening -Port 8081)) {
  Write-Host 'Starting iOS web preview on :8081...'
  $logDir = Join-Path $Repo '.local'
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
  Start-Process node -WindowStyle Hidden -ArgumentList @((Join-Path $Repo 'scripts/run-expo-local.mjs')) -WorkingDirectory $Repo `
    -RedirectStandardOutput (Join-Path $logDir 'expo-startup.out.log') -RedirectStandardError (Join-Path $logDir 'expo-startup.err.log')
  if (-not (Wait-ForPort -Port 8081 -Label 'iOS preview' -TimeoutSeconds 60)) { throw 'iOS preview failed to start.' }
}
foreach ($port in @(5173, 8080, 8081)) { Assert-ServiceCheckout -Port $port }
foreach ($url in @('http://localhost:5173/', 'http://localhost:5173/api/healthz', 'http://localhost:8080/api/healthz', 'http://localhost:8081/', 'http://localhost:8099/api/healthz')) {
  $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 45
  if ($response.StatusCode -ne 200) { throw "Unhealthy local preview: $url" }
}

Write-Host ""
Write-Host "Local dev ready: web :5173, API :8080, iOS preview :8081, proxy :8099. Checkout: $Repo"

if ($OpenBrowser -or $viteStarted) {
  Start-Process 'http://localhost:5173/'
}
