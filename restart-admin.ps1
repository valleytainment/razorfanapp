#Requires -RunAsAdministrator
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host "`n  Elite Fan Control — Admin Restart`n"

Write-Host "[1/5] Stopping old processes..."
taskkill /F /IM electron.exe 2>$null | Out-Null
Get-NetTCPConnection -LocalPort 8765 -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2

Write-Host "[2/5] Installing NBFC config..."
$configSrc = Join-Path $root "configs\Razer Blade Stealth 2017.xml"
$configDst = "C:\Program Files (x86)\NoteBook FanControl\Configs\Razer Blade Stealth 2017.xml"
Copy-Item $configSrc $configDst -Force

Write-Host "[3/5] Building UI..."
Set-Location (Join-Path $root "frontend")
if (-not (Test-Path node_modules)) { npm install --silent 2>$null }
npm run build --silent 2>$null
Set-Location $root

Write-Host "[4/5] Starting backend..."
Set-Location (Join-Path $root "server")
if (-not (Test-Path node_modules)) { npm install --silent 2>$null }
Start-Process cmd -ArgumentList "/k", "npm start" -WindowStyle Normal -WorkingDirectory (Join-Path $root "server")
Set-Location $root
Start-Sleep -Seconds 6

Write-Host "[5/5] Launching Electron..."
if (-not (Test-Path node_modules)) { npm install --silent 2>$null }
Start-Process cmd -ArgumentList "/k", "npm run electron" -WindowStyle Normal -WorkingDirectory $root

Write-Host "`n  Verifying dual fans..."
Start-Sleep -Seconds 4
try {
  $s = Invoke-RestMethod "http://127.0.0.1:8765/api/status" -TimeoutSec 10
  Write-Host "  write_source: $($s.hardware.write_source)"
  Write-Host "  fans: $($s.fans.Count)"
  foreach ($f in $s.fans) { Write-Host "    $($f.id) — $($f.name) rpm=$($f.rpm) duty=$($f.duty)" }
  Invoke-RestMethod -Method POST -Uri "http://127.0.0.1:8765/api/global-duty" -ContentType "application/json" -Body '{"duty":100}' | Out-Null
  Start-Sleep -Seconds 2
  $ec = "C:\Program Files (x86)\NoteBook FanControl\ec-probe.exe"
  $r196 = (& $ec read 196 2>&1) -join " "
  $r198 = (& $ec read 198 2>&1) -join " "
  Write-Host "  EC reg196=$r196  reg198=$r198"
} catch {
  Write-Host "  API check failed: $_"
}

Write-Host "`n  Ready — http://127.0.0.1:8765`n"
Start-Sleep -Seconds 3
