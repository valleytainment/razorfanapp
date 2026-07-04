# Install NoteBook FanControl (nbfc-revive) for real EC fan control on Razer Blade Stealth
# Run as Administrator

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$nbfcExe = "C:\Program Files (x86)\NoteBook FanControl\nbfc.exe"
$configSrc = Join-Path $PSScriptRoot "configs\Razer Blade Stealth 2017.xml"
$configDst = "C:\Program Files (x86)\NoteBook FanControl\Configs\Razer Blade Stealth 2017.xml"

Write-Host ""
Write-Host "  NBFC Setup — Razer Blade Stealth Real Fan Control"
Write-Host ""

if (-not (Test-Path $nbfcExe)) {
    $installer = Join-Path $env:TEMP "NoteBookFanControl.setup.exe"
    Write-Host "[1/4] Downloading NBFC..."
    curl.exe -L -o $installer "https://github.com/UraniumDonut/nbfc-revive/releases/download/1.7.1/NoteBookFanControl.setup.exe"
    if (-not (Test-Path $installer)) { throw "Download failed" }

    Write-Host "[2/4] Installing NBFC (silent)..."
    Start-Process -FilePath $installer -ArgumentList "/S" -Wait
} else {
    Write-Host "[1/4] NBFC already installed"
}

if (-not (Test-Path $nbfcExe)) { throw "NBFC install failed — install manually from nbfc-revive GitHub" }

Write-Host "[3/4] Installing Razer Blade Stealth config..."
Copy-Item $configSrc $configDst -Force

Write-Host "[4/4] Applying config and starting service..."
& $nbfcExe config -a "Razer Blade Stealth 2017"
& $nbfcExe start

Write-Host ""
Write-Host "  Done! NBFC is controlling your fans at the EC level."
Write-Host "  Restart Elite Fan Control with start-admin.bat"
Write-Host ""
