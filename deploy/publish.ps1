<#
.SYNOPSIS
  Release build (task 5.4). Run from any folder on the developer PC.
  -Part All (default): builds the React app, publishes the API, and copies the React app into the API's wwwroot,
  so one folder serves everything (CLAUDE.md "Deployment shape").
  Split hosting (the app and the API on two addresses of one site, e.g. mostrar.sabareeza.com + apimostrar.sabareeza.com):
  -Part Api: the API alone (no wwwroot); -AppUrl is the app's address, written into web.config as Hosting__AppUrl.
  -Part Web: the React app alone, as static files with deploy\web.static.config as web.config; -ApiUrl is the API's address.
  Updating a live site (task F.50): add -Update. It wants a new, empty folder and committed work, and leaves web.config out, so
  the live settings are never overwritten. Every release gets release-files.txt, a fingerprint of each file; upload it too:
  System -> Info compares the live files with it.
  With -Update the tests run first, and the first failure stops it with no package made (task J.6): -Part Web = lint and the
  front-end tests, -Part Api = all back-end tests (about 8 minutes; needs the local SQL Server and PostgreSQL), -Part All = both.
  -SkipTests leaves them out. Only for an emergency: nothing then checks what you upload.

.EXAMPLE
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarRelease"

.EXAMPLE
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarRelease" -Plesk
  For the Whois.com Plesk hosting: no .exe (the hosting blocks them), runs on the hosting's .NET 10,
  and uses deploy\web.plesk.config as web.config.

.EXAMPLE
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarApi" -Plesk -Part Api -AppUrl https://mostrar.sabareeza.com
  .\deploy\publish.ps1 -Output "C:\Temp\MostrarWeb" -Part Web -ApiUrl https://apimostrar.sabareeza.com

.EXAMPLE
  .\deploy\publish.ps1 -Update -Output "C:\Temp\MostrarApi-1224" -Plesk -Part Api -AppUrl https://mostrar.sabareeza.com
  .\deploy\publish.ps1 -Update -Output "C:\Temp\MostrarWeb-1224" -Part Web -ApiUrl https://apimostrar.sabareeza.com

.EXAMPLE
  .\deploy\publish.ps1 -Update -SkipTests -Output "C:\Temp\MostrarWeb-1224" -Part Web -ApiUrl https://apimostrar.sabareeza.com
  Emergency only: the package is made without running the tests.
#>
param(
    [string]$Output = (Join-Path $PSScriptRoot '..\release'),
    [switch]$Plesk,
    [switch]$Update,
    [switch]$SkipTests,
    [ValidateSet('All', 'Api', 'Web')][string]$Part = 'All',
    [string]$AppUrl = '',
    [string]$ApiUrl = '')

$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
if ($Part -eq 'Api' -and $AppUrl -notmatch '^https?://[^/]+/?$') { throw '-Part Api needs -AppUrl, the app''s address, e.g. https://mostrar.sabareeza.com' }
if ($Part -eq 'Web' -and $ApiUrl -notmatch '^https?://[^/]+/?$') { throw '-Part Web needs -ApiUrl, the API''s address, e.g. https://apimostrar.sabareeza.com' }

$commit = git -C $root rev-parse --short=7 HEAD
if ($LASTEXITCODE -ne 0) { throw 'git could not read the project version.' }
$uncommitted = git -C $root status --porcelain
if ($LASTEXITCODE -ne 0) { throw 'git could not check for uncommitted work.' }
if ($Update) {
    if ($uncommitted) { throw "There is uncommitted work. Commit it first, so the release is exactly one version:`n$($uncommitted -join "`n")" }
    if (Test-Path "$Output\*") { throw "$Output already has files in it. Choose a new folder name, so no old file is mixed in." }
}
if ($uncommitted) { $commit += '-changed' }
$runTests = $Update -and -not $SkipTests
function Write-SkipWarning {
    if ($Update -and $SkipTests) { Write-Warning "`n*** THE TESTS WERE SKIPPED (-SkipTests). Nothing has checked this package. ***`n*** Use it only in an emergency, and run the tests as soon as you can.     ***" }
}
Write-SkipWarning

# release-files.txt: "# commit", then the SHA-256 and path of every file. Left out: what differs on, or is not needed on, the server.
function Write-FileList([string]$Folder) {
    $base = (Resolve-Path $Folder).Path.TrimEnd('\')
    $lines = @("# $commit") + @(Get-ChildItem $base -Recurse -File |
        ForEach-Object { [pscustomobject]@{ File = $_.FullName; Path = $_.FullName.Substring($base.Length + 1).Replace('\', '/') } } |
        Where-Object { $_.Path -notmatch '^(web\.config|release-files\.txt|(App_Data|logs|deploy|wwwroot)/.*)$' } |
        Sort-Object Path |
        ForEach-Object { "$((Get-FileHash -LiteralPath $_.File -Algorithm SHA256).Hash)  $($_.Path)" })
    [IO.File]::WriteAllLines((Join-Path $base 'release-files.txt'), $lines)
    Write-Output "release-files.txt: $($lines.Count - 1) files, version $commit."
}

if ($Part -ne 'Api') {
    Push-Location (Join-Path $root 'frontend')
    try {
        npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
        if ($runTests) {
            npm run lint; if ($LASTEXITCODE -ne 0) { throw 'npm run lint failed. No package was made.' }
            npm test; if ($LASTEXITCODE -ne 0) { throw 'A front-end test failed. No package was made.' }
        }
        # VITE_API_URL is read at build time; empty = the app calls its own address (combined release). The tests expect it unset.
        $env:VITE_API_URL = $ApiUrl.TrimEnd('/')
        npm run build; if ($LASTEXITCODE -ne 0) { throw 'npm run build failed.' }
    }
    finally { Remove-Item Env:VITE_API_URL -ErrorAction SilentlyContinue; Pop-Location }

    # The screens' version (System -> Info). Only index.html changes, so the other files keep their names.
    $index = Join-Path $root 'frontend\dist\index.html'
    $html = [IO.File]::ReadAllText($index)
    $stamped = $html.Replace('name="app-version" content="development"', "name=`"app-version`" content=`"$commit`"")
    if ($stamped -eq $html) { throw 'index.html has no app-version line to fill in.' }
    [IO.File]::WriteAllText($index, $stamped)
}

if ($Part -eq 'Web') {
    New-Item -ItemType Directory -Force $Output | Out-Null
    Copy-Item (Join-Path $root 'frontend\dist\*') $Output -Recurse -Force
    if (-not $Update) { Copy-Item (Join-Path $root 'deploy\web.static.config') (Join-Path $Output 'web.config') -Force }
    Write-FileList $Output
    Write-Output "Front end ready in $Output (calls the API at $ApiUrl). Upload the whole folder to the app's site, index.html last."
    Write-SkipWarning
    return
}

if ($runTests) {
    # The quick ones first, so a failing unit test does not wait for the databases.
    foreach ($tests in 'Unit', 'Integration') {
        dotnet test (Join-Path $root "backend\tests\Mostrar.Tests.$tests") -c Release
        if ($LASTEXITCODE -ne 0) { throw "A back-end test failed ($tests). No package was made." }
    }
}

$runtime = if ($Plesk) { @('-r', 'win-x64', '--self-contained', 'false', '-p:UseAppHost=false') } else { @() }
# English only: no language folders (cs, de...), so every API file sits straight in the folder and one upload takes them all.
dotnet publish (Join-Path $root 'backend\src\Mostrar.Api') -c Release -o $Output @runtime -p:SatelliteResourceLanguages=en
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed.' }

$wwwroot = Join-Path $Output 'wwwroot'
if (Test-Path $wwwroot) { Remove-Item $wwwroot -Recurse -Force }
if ($Part -eq 'All') {
    Copy-Item (Join-Path $root 'frontend\dist') $wwwroot -Recurse
    Write-FileList $wwwroot # the browser checks these
}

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

Write-FileList $Output
if ($Update) { Remove-Item $webConfig }

Write-Output "Release ready in $Output. Copy the whole folder to the server (keep the server's App_Data and logs)."
Write-SkipWarning
