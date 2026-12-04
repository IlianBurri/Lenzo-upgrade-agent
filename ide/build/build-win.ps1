# Baut Lenzo IDE für Windows x64 aus Code-OSS. Aufruf aus dem Repo: powershell -File ide/build/build-win.ps1
# Voraussetzungen (einmalig): Visual Studio mit C++ und Spectre-Bibliotheken, Python 3, Git, Windows SDK (signtool).
# Ablage ausserhalb des Repos: C:\code\lenzo-ide-build\{tools,vscode,VSCode-win32-x64}
param([string]$Root = "C:\code\lenzo-ide-build", [string]$Tag = "1.147.0", [string]$Node = "24.22.1")
$ErrorActionPreference = "Stop"
$repo = Resolve-Path "$PSScriptRoot\..\.."
$nodeDir = "$Root\tools\node-v$Node-win-x64"
$vscode = "$Root\vscode"
$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" | Sort-Object FullName | Select-Object -Last 1
if (-not (Test-Path $nodeDir)) { throw "Node $Node fehlt in $nodeDir (nodejs.org, win-x64 zip, Prüfsumme gegen SHASUMS256.txt)" }
if (-not $signtool) { throw "signtool.exe fehlt: Windows SDK installieren" }
$env:PATH = "$nodeDir;$($signtool.DirectoryName);$env:PATH"
$env:COREPACK_ENABLE_DOWNLOAD_PROMPT = "0"
$env:NODE_OPTIONS = "--max-old-space-size=8192"
function Invoke-Step([string]$what, [scriptblock]$run) { Write-Host "== $what"; & $run; if ($LASTEXITCODE) { throw "$what fehlgeschlagen ($LASTEXITCODE)" } }

if (-not (Test-Path $vscode)) { Invoke-Step "Code-OSS $Tag holen" { git clone --depth 1 --branch $Tag https://github.com/microsoft/vscode.git $vscode } }
Invoke-Step "Lenzo-Branding" { node "$repo\ide\build\prepare.mjs" brand $vscode }
Invoke-Step "Lenzo-Erweiterung bauen" { Push-Location "$repo\ide\extension"; npm run build; Pop-Location }
Push-Location $vscode
try {
  Invoke-Step "Pakete" { corepack pnpm install --frozen-lockfile }
  Invoke-Step "Build" { corepack pnpm run gulp vscode-win32-x64-min }
  Invoke-Step "Erweiterung einbauen" { node "$repo\ide\build\prepare.mjs" bundle "$Root\VSCode-win32-x64\resources\app" }
  Invoke-Step "Updater" { corepack pnpm run gulp vscode-win32-x64-inno-updater }
  Invoke-Step "Installer" { corepack pnpm run gulp vscode-win32-x64-user-setup }
} finally { Pop-Location }
Get-ChildItem "$vscode\.build\win32-x64" -Recurse -Filter *.exe | Select-Object FullName, Length
