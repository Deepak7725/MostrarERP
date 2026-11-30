<#
.SYNOPSIS
  Mostrar ERP restore (task 5.4): puts back the database and App_Data from one folder made by backup.ps1.

.DESCRIPTION
  Everything entered after that backup is lost. Stop the app first (IIS: stop the site's application pool),
  start it again afterwards. The database is replaced under the same name; App_Data is made an exact copy of
  the backup's App_Data (files added after the backup are removed). A backup made before task 5.6 (files in
  year\month folders) also restores: the app moves those files into readable folders on its next start.

.EXAMPLE
  .\restore.ps1 -Provider SqlServer -Database MostrarErp -AppData "C:\Mostrar\App_Data" -From "D:\MostrarBackups\2026-11-29_0200"
#>
param(
    [Parameter(Mandatory)][ValidateSet('SqlServer', 'PostgreSql')][string]$Provider,
    [Parameter(Mandatory)][string]$Database,
    [Parameter(Mandatory)][string]$AppData,
    [Parameter(Mandatory)][string]$From,
    [string]$Server = 'localhost',
    [string]$SqlServiceAccount = 'NT Service\MSSQLSERVER',
    [string]$AppLogin = 'IIS AppPool\Mostrar',
    [string]$PgUser = 'postgres',
    [int]$PgPort = 5432,
    [string]$PgBin = 'C:\Program Files\PostgreSQL\18\bin',
    [switch]$Yes
)

$ErrorActionPreference = 'Stop'

function Invoke-Native([string]$exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "$([IO.Path]::GetFileName($exe)) failed (exit code $LASTEXITCODE)." }
}

$dump = Join-Path $From ($(if ($Provider -eq 'SqlServer') { 'database.bak' } else { 'database.dump' }))
if (-not (Test-Path $dump)) { throw "No $([IO.Path]::GetFileName($dump)) in $From." }
if (-not (Test-Path (Join-Path $From 'App_Data\setup.json'))) { throw "No App_Data\setup.json in $From." }

if (-not $Yes) {
    $answer = Read-Host "This replaces database '$Database' and $AppData with the backup from $From. Type YES to go on"
    if ($answer -ne 'YES') { Write-Output 'Stopped, nothing changed.'; exit 1 }
}

if ($Provider -eq 'SqlServer') {
    # SQL Server's own service reads the file (backup.ps1 already gave it the right on the backup folder).
    & icacls $From /grant "${SqlServiceAccount}:(OI)(CI)RX" /Q | Out-Null
    # Close other connections (the app should already be stopped), then replace the database.
    Invoke-Native 'sqlcmd' @('-S', $Server, '-E', '-C', '-b', '-Q',
        "IF DB_ID(N'$Database') IS NOT NULL ALTER DATABASE [$Database] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; RESTORE DATABASE [$Database] FROM DISK = N'$dump' WITH REPLACE, CHECKSUM; ALTER DATABASE [$Database] SET MULTI_USER;")
    # A restored database belongs to whoever restored it: hand it back to the app's own login (when it exists here).
    Invoke-Native 'sqlcmd' @('-S', $Server, '-E', '-C', '-b', '-Q',
        "IF SUSER_ID(N'$AppLogin') IS NOT NULL ALTER AUTHORIZATION ON DATABASE::[$Database] TO [$AppLogin];")
}
else {
    $common = @('-h', $Server, '-p', $PgPort, '-U', $PgUser, '-w')
    Invoke-Native (Join-Path $PgBin 'dropdb.exe') ($common + @('--if-exists', '--force', $Database))
    Invoke-Native (Join-Path $PgBin 'createdb.exe') ($common + @($Database))
    Invoke-Native (Join-Path $PgBin 'pg_restore.exe') ($common + @('--no-owner', '-d', $Database, $dump))
}

& robocopy (Join-Path $From 'App_Data') $AppData /MIR /R:2 /W:5 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Copying App_Data back failed (robocopy exit code $LASTEXITCODE)." }

Write-Output "Restore finished. Start the app again and sign in to check."
