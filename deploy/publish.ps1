<#
.SYNOPSIS
  Release build (task 5.4). Run from any folder on the developer PC.
  -Part All (default): builds the React app, publishes the API, and copies the React app into the API's wwwroot,
  so one folder serves everything (CLAUDE.md "Deployment shape").
  Split hosting (the app and the API on two addresses of one site, e.g. mostrar.sabareeza.com + mostrarapi.sabareeza.com):
  -Part Api: the API alone (no wwwroot); -AppUrl is the app's address, written into web.config as Hosting__AppUrl.
  -Part Web: the React app alone, as static files with deploy\web.static.config as web.config; -ApiUrl is the API's address.

.EXAMPLE
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarRelease"

.EXAMPLE
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarRelease" -Plesk
  For the Whois.com Plesk hosting: no .exe (the hosting blocks them), runs on the hosting's .NET 10,
  and uses deploy\web.plesk.config as web.config.

.EXAMPLE
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarApi" -Plesk -Part Api -AppUrl https://mostrar.sabareeza.com
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarWeb" -Part Web -ApiUrl https://mostrarapi.sabareeza.com
#>
param(
    [string]$Output = (Join-Path $PSScriptRoot '..\release'),
    [switch]$Plesk,
    [ValidateSet('All', 'Api', 'Web')][string]$Part = 'All',
    [string]$AppUrl = '',
    [string]$ApiUrl = '')

$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
if ($Part -eq 'Api' -and $AppUrl -notmatch '^https?://[^/]+/?$') { throw '-Part Api needs -AppUrl, the app''s address, e.g. https://mostrar.sabareeza.com' }
if ($Part -eq 'Web' -and $ApiUrl -notmatch '^https?://[^/]+/?$') { throw '-Part Web needs -ApiUrl, the API''s address, e.g. https://mostrarapi.sabareeza.com' }

if ($Part -ne 'Api') {
    Push-Location (Join-Path $root 'frontend')
    # VITE_API_URL is read at build time; empty = the app calls its own address (combined release).
    $env:VITE_API_URL = $ApiUrl.TrimEnd('/')
    try {
        npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
        npm run build; if ($LASTEXITCODE -ne 0) { throw 'npm run build failed.' }
    }
    finally { Remove-Item Env:VITE_API_URL -ErrorAction SilentlyContinue; Pop-Location }
}

if ($Part -eq 'Web') {
    New-Item -ItemType Directory -Force $Output | Out-Null
    Copy-Item (Join-Path $root 'frontend\dist\*') $Output -Recurse -Force
    Copy-Item (Join-Path $root 'deploy\web.static.config') (Join-Path $Output 'web.config') -Force
    Write-Output "Front end ready in $Output (calls the API at $ApiUrl). Upload the whole folder to the app's site."
    return
}

$runtime = if ($Plesk) { @('-r', 'win-x64', '--self-contained', 'false', '-p:UseAppHost=false') } else { @() }
dotnet publish (Join-Path $root 'backend\src\Mostrar.Api') -c Release -o $Output @runtime
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed.' }

$wwwroot = Join-Path $Output 'wwwroot'
if (Test-Path $wwwroot) { Remove-Item $wwwroot -Recurse -Force }
if ($Part -eq 'All') { Copy-Item (Join-Path $root 'frontend\dist') $wwwroot -Recurse }

$webConfig = Join-Path $Output 'web.config'
if ($Plesk) { Copy-Item (Join-Path $root 'deploy\web.plesk.config') $webConfig -Force }

if ($Part -eq 'Api') {
    # The app's address (CORS and the customer's 3D view link) as an environment variable of the site.
    [xml]$xml = Get-Content $webConfig -Raw
    $core = $xml.SelectSingleNode('//aspNetCore')
    $vars = $core.SelectSingleNode('environmentVariables')
    if (-not $vars) { $vars = $core.AppendChild($xml.CreateElement('environmentVariables')) }
    $var = $xml.CreateElement('environmentVariable')
    $var.SetAttribute('name', 'Hosting__AppUrl')
    $var.SetAttribute('value', $AppUrl.TrimEnd('/'))
    [void]$vars.AppendChild($var)
    $xml.Save($webConfig)
}

# The backup and restore scripts travel with the app, so the server has them.
New-Item -ItemType Directory -Force (Join-Path $Output 'deploy') | Out-Null
Copy-Item (Join-Path $root 'deploy\backup.ps1'), (Join-Path $root 'deploy\restore.ps1') (Join-Path $Output 'deploy')

Write-Output "Release ready in $Output. Copy the whole folder to the server (keep the server's App_Data and logs)."
