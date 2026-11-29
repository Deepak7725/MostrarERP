<#
.SYNOPSIS
  Release build (task 5.4): builds the React app, publishes the API, and copies the React app into the API's wwwroot,
  so one folder serves everything (CLAUDE.md "Deployment shape"). Run from any folder on the developer PC.

.EXAMPLE
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarRelease"
#>
param([string]$Output = (Join-Path $PSScriptRoot '..\release'))

$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')

Push-Location (Join-Path $root 'frontend')
try {
    npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
    npm run build; if ($LASTEXITCODE -ne 0) { throw 'npm run build failed.' }
}
finally { Pop-Location }

dotnet publish (Join-Path $root 'backend\src\Mostrar.Api') -c Release -o $Output
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed.' }

$wwwroot = Join-Path $Output 'wwwroot'
if (Test-Path $wwwroot) { Remove-Item $wwwroot -Recurse -Force }
Copy-Item (Join-Path $root 'frontend\dist') $wwwroot -Recurse

# The backup and restore scripts travel with the app, so the server has them.
New-Item -ItemType Directory -Force (Join-Path $Output 'deploy') | Out-Null
Copy-Item (Join-Path $root 'deploy\backup.ps1'), (Join-Path $root 'deploy\restore.ps1') (Join-Path $Output 'deploy')

Write-Output "Release ready in $Output. Copy the whole folder to the server (keep the server's App_Data and logs)."
