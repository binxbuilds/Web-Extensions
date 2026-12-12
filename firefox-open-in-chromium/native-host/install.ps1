<#
  Installs the "Open in Chromium Browser" native helper for Firefox.

  It builds oic-host.exe from the src folder with the C# compiler that comes with Windows, writes the
  manifest Firefox reads, and registers it for the current Windows user only (HKCU). No other software
  is needed. Nothing outside your user profile and this folder is changed.

  Install:    powershell -ExecutionPolicy Bypass -File .\install.ps1
  Uninstall:  powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall

  Re-run after moving this folder, after changing the extension ID, or after updating the helper.
#>
[CmdletBinding()]
param(
  [switch]$Uninstall,
  [string]$ExtensionId = '{0a570109-a67d-42c4-bf3d-4def5d6aa764}'
)

$ErrorActionPreference = 'Stop'
$hostName  = 'open_in_chromium_host'
$regPath   = "SOFTWARE\Mozilla\NativeMessagingHosts\$hostName"
$scriptDir = $PSScriptRoot
$srcDir    = Join-Path $scriptDir 'src'
$exe       = Join-Path $scriptDir 'oic-host.exe'
$manifest  = Join-Path $scriptDir "$hostName.json"

if ($Uninstall) {
  [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKey($regPath, $false)
  Remove-Item -LiteralPath $exe, $manifest -ErrorAction SilentlyContinue
  Write-Host 'Native helper removed.' -ForegroundColor Yellow
  return
}

# 1) Build the helper. csc.exe ships with Windows (.NET Framework 4).
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) {
  throw 'The C# compiler (csc.exe) was not found. It comes with Windows (.NET Framework 4.x).'
}
$sources = @(Get-ChildItem -LiteralPath $srcDir -Filter *.cs | ForEach-Object { $_.FullName })
if ($sources.Count -eq 0) { throw "No source files were found in $srcDir." }

$buildOutput = & $csc /nologo /target:winexe /optimize+ /platform:anycpu "/out:$exe" `
  /r:System.Management.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll @sources 2>&1
if ($LASTEXITCODE -ne 0) {
  $buildOutput | ForEach-Object { Write-Host $_ }
  throw 'Building the helper failed. The messages above say why.'
}
Write-Host "Built $exe" -ForegroundColor Green

# 2) The manifest Firefox reads: it names the helper program and the only extension allowed to use it.
$manifestObj = [ordered]@{
  name               = $hostName
  description        = 'Opens the current page in a Chromium-based browser'
  path               = $exe
  type               = 'stdio'
  allowed_extensions = @($ExtensionId)
}
$json = $manifestObj | ConvertTo-Json -Depth 4
[IO.File]::WriteAllText($manifest, $json, (New-Object Text.UTF8Encoding($false)))

# 3) Tell Firefox where the manifest is (per-user registry key, default value).
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($regPath)
$key.SetValue('', $manifest)
$key.Close()

# 4) Show which browsers were detected on this PC.
Write-Host ''
Start-Process -FilePath $exe -ArgumentList '--check' -Wait -NoNewWindow
Write-Host ''
Write-Host "Registered '$hostName' for $ExtensionId" -ForegroundColor Green
Write-Host "Manifest: $manifest"
