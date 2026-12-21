# Build the Windows installer on a Windows machine (run in PowerShell).
#   1. put the source zip (git archive) in your user profile as multicheview-src.zip
#   2. powershell -ExecutionPolicy Bypass -File build_windows.ps1
# Needs: Python 3.9+, internet. Inno Setup is installed with winget when it is missing.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$root = "C:\multicheview-build"
if (Test-Path $root) { Remove-Item $root -Recurse -Force }
New-Item -ItemType Directory $root | Out-Null
Expand-Archive "$env:USERPROFILE\multicheview-src.zip" $root -Force
Set-Location $root

Write-Host "== python env"
# The installer must be x64 even on a Windows-on-ARM machine, so build with an x64 Python (it runs emulated there).
$py = "$env:LOCALAPPDATA\Programs\Python\Python311-x64\python.exe"
if (-not (Test-Path $py)) {
  # on an x64 machine the normal Python is already x64; on ARM the x64 one is installed next to the ARM one (see build_app/install_py64.ps1)
  $py = (Get-Command python).Source
}
& $py -c "import platform; print('python machine:', platform.machine())"
& $py -m venv venv
& .\venv\Scripts\python -m pip install --quiet --upgrade pip
& .\venv\Scripts\python -m pip install --quiet -r requirements-build.txt

Write-Host "== stockfish"
$url = "https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip"
Invoke-WebRequest -UseBasicParsing $url -OutFile "$root\sf.zip"
Expand-Archive "$root\sf.zip" "$root\sf" -Force
$exe = Get-ChildItem "$root\sf" -Recurse -Filter "stockfish*.exe" | Select-Object -First 1
if (-not $exe) { throw "stockfish exe not found in the zip" }
Write-Host ("engine: " + $exe.FullName + " " + [math]::Round($exe.Length / 1MB, 1) + " MB")

Write-Host "== app"
& .\venv\Scripts\python build_app.py --engine $exe.FullName --icon assets\icon.ico
if (-not (Test-Path "$root\dist\MultiCheview\MultiCheview.exe")) { throw "build failed: MultiCheview.exe missing" }

Write-Host "== installer"
$candidates = @("C:\Program Files (x86)\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "C:\Program Files\Inno Setup 6\ISCC.exe")
$iscc = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) {
  winget install --id JRSoftware.InnoSetup -e --silent --accept-package-agreements --accept-source-agreements
  $iscc = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $iscc) { throw "Inno Setup not found" }
$ver = (& .\venv\Scripts\python -c "from version import __version__ as v; print(v)").Trim()
Write-Host "version $ver"
& $iscc "/DAppVersion=$ver" installer.iss
Get-ChildItem "$root\dist" -Filter "MultiCheview-Setup-*.exe" | ForEach-Object { Write-Host ("built " + $_.FullName + " " + [math]::Round($_.Length / 1MB, 1) + " MB") }
