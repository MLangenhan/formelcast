<#
.SYNOPSIS
    Startet das Pitwall-Relay und öffnet das Dashboard im Browser.

.DESCRIPTION
    Beim ersten Start wird die Python-Umgebung (relay\.venv) automatisch angelegt.
    Nach einem "git pull" mit geänderten Abhängigkeiten wird automatisch neu installiert.
    Beenden mit Strg+C.

.EXAMPLE
    .\start-pitwall.ps1
    Live-Timing (Rennwochenende), Dashboard auf GitHub Pages.

.EXAMPLE
    .\start-pitwall.ps1 -Fake
    Synthetische Session zum Ausprobieren.

.EXAMPLE
    .\start-pitwall.ps1 -Replay 20261128-185618-live.jsonl -Speed 4 -Start 10m
    Aufzeichnung aus relay\recordings abspielen.

.EXAMPLE
    .\start-pitwall.ps1 -Local
    Dashboard zusätzlich lokal starten (npm run dev) und http://localhost:5173 öffnen.
#>
[CmdletBinding()]
param(
    [switch]$Fake,
    [string]$Replay = "",
    [double]$Speed = 1,
    [string]$Start = "",
    [switch]$Local,
    [switch]$NoBrowser,
    [string]$Url = "https://mlangenhan.github.io/formelcast/"
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$relayDir = Join-Path $root "relay"
$webDir = Join-Path $root "web"
$venvDir = Join-Path $relayDir ".venv"
$python = Join-Path $venvDir "Scripts\python.exe"
$marker = Join-Path $venvDir ".pitwall-installed"
$pyproject = Join-Path $relayDir "pyproject.toml"

function Write-Step([string]$text) {
    Write-Host "==> $text" -ForegroundColor Cyan
}

# --- 1. Python-Umgebung anlegen bzw. aktualisieren --------------------------
if (-not (Test-Path $python)) {
    Write-Step "Erster Start: lege Python-Umgebung an (relay\.venv)"
    if (Get-Command py -ErrorAction SilentlyContinue) {
        & py -3 -m venv $venvDir
    } elseif (Get-Command python -ErrorAction SilentlyContinue) {
        & python -m venv $venvDir
    } else {
        throw "Python wurde nicht gefunden. Bitte Python 3.13 von https://www.python.org installieren."
    }
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $python)) {
        throw "Die Python-Umgebung konnte nicht angelegt werden."
    }
}

$needsInstall = -not (Test-Path $marker)
if (-not $needsInstall) {
    $needsInstall = (Get-Item $pyproject).LastWriteTime -gt (Get-Item $marker).LastWriteTime
}
if ($needsInstall) {
    Write-Step "Installiere Relay-Abhängigkeiten"
    & $python -m pip install --disable-pip-version-check --quiet -e $relayDir
    if ($LASTEXITCODE -ne 0) { throw "pip install ist fehlgeschlagen." }
    Set-Content -Path $marker -Value (Get-Date -Format o)
}

# --- 2. Optional: Dashboard lokal starten ------------------------------------
if ($Local) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        throw "npm wurde nicht gefunden. Bitte Node.js 22 von https://nodejs.org installieren."
    }
    Write-Step "Starte lokales Dashboard in einem neuen Fenster (npm run dev)"
    $cmd = "Set-Location -LiteralPath '$webDir'; if (-not (Test-Path node_modules)) { npm install }; npm run dev"
    Start-Process powershell -ArgumentList "-NoExit", "-NoProfile", "-Command", $cmd | Out-Null
    $Url = "http://localhost:5173/"
}

# --- 3. Relay-Argumente -------------------------------------------------------
if ($Replay -ne "") {
    $relayArgs = @("replay", $Replay, "--speed", "$Speed")
    $label = "Replay $Replay"
} elseif ($Fake) {
    $relayArgs = @("fake", "--speed", "$Speed")
    $label = "synthetische Session"
} else {
    $relayArgs = @("live")
    $label = "Live-Timing"
}
if ($Start -ne "") {
    if ($relayArgs[0] -eq "live") { throw "-Start gibt es nur zusammen mit -Fake oder -Replay." }
    $relayArgs += @("--start", $Start)
}

# --- 4. Browser öffnen (das Dashboard verbindet sich von selbst, sobald das Relay läuft)
if (-not $NoBrowser) {
    Write-Step "Öffne $Url"
    Start-Process $Url
}

# --- 5. Relay im Vordergrund starten ------------------------------------------
Write-Step "Starte Relay ($label) auf ws://localhost:8765. Beenden mit Strg+C."
Push-Location $relayDir
try {
    & $python -m relay @relayArgs
} finally {
    Pop-Location
}
