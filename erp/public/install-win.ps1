# WKLY DESK PC program - Windows one-line install (no SmartScreen prompt: the file is fetched by PowerShell, not a browser)
# Usage (PowerShell):  irm https://wkly-erp.pages.dev/install-win.ps1 | iex
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$url = 'https://hophgcpszenrvchvbkav.supabase.co/storage/v1/object/public/desktop-releases/latest/WKLY-Intranet-Setup.exe'
$file = Join-Path $env:TEMP 'WKLY-Intranet-Setup.exe'
Write-Host '1/3 Downloading (about 90MB)...'
Invoke-WebRequest -Uri $url -OutFile $file -UseBasicParsing
Unblock-File -Path $file
Write-Host '2/3 Installing...'
Start-Process -FilePath $file -ArgumentList '/S', '--force-run' -Wait
Remove-Item $file -ErrorAction SilentlyContinue
Write-Host '3/3 Done. WKLY Intranet is installed for this user and will open now.'
