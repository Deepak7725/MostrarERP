<#
.SYNOPSIS
  Mostrar ERP backup (task 5.4): the database plus the App_Data folder (saved setup, encryption keys, uploaded files).
  Without the App_Data keys the saved setup cannot be read, so both always travel together.
  App_Data\files holds every upload in readable folders (products, library, site-designs, installations, attachments)
  and the saved copy of every printed document (documents\...), task 5.6; all of it is copied with its sub-folders.

.DESCRIPTION
  Makes <BackupRoot>\<yyyy-MM-dd_HHmm>\ with database.bak (SQL Server) or database.dump (PostgreSQL) and App_Data\.
  Removes backups older than KeepDays. When CopyTo is set, mirrors BackupRoot there (a USB or network drive,
  or a OneDrive folder). Writes backup.log in BackupRoot. Exit code 1 when anything fails.

  Run on the server itself, as the Windows account that runs the app (it must be able to sign in to SQL Server
  with Windows login). PostgreSQL reads the password from %APPDATA%\postgresql\pgpass.conf (see the guide).

.EXAMPLE
  .\backup.ps1 -Provider SqlServer -Database MostrarErp -AppData "C:\Mostrar\App_Data" -BackupRoot "D:\MostrarBackups" -CopyTo "E:\MostrarBackups"
#>
param(
    [Parameter(Mandatory)][ValidateSet('SqlServer', 'PostgreSql')][string]$Provider,
    [Parameter(Mandatory)][string]$Database,
    [Parameter(Mandatory)][string]$AppData,
    [Parameter(Mandatory)][string]$BackupRoot,
    [string]$Server = 'localhost',
    [string]$SqlServiceAccount = 'NT Service\MSSQLSERVER',
    [string]$PgUser = 'postgres',
    [int]$PgPort = 5432,
    [string]$PgBin = 'C:\Program Files\PostgreSQL\18\bin',
    [int]$KeepDays = 30,
    [string]$CopyTo = ''
)

$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $BackupRoot | Out-Null
$log = Join-Path $BackupRoot 'backup.log'
function Write-Log([string]$text) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $text" | Tee-Object -FilePath $log -Append }

function Invoke-Native([string]$exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "$([IO.Path]::GetFileName($exe)) failed (exit code $LASTEXITCODE)." }
}

try {
    if (-not (Test-Path (Join-Path $AppData 'setup.json'))) { throw "No setup.json in $AppData. Is this the app's App_Data folder?" }

    $target = Join-Path $BackupRoot (Get-Date -Format 'yyyy-MM-dd_HHmm')
    New-Item -ItemType Directory -Force $target | Out-Null
    Write-Log "Backup of $Provider database '$Database' to $target"

    if ($Provider -eq 'SqlServer') {
        # SQL Server's own service writes the file, so it needs the right to write in the backup folder.
        & icacls $BackupRoot /grant "${SqlServiceAccount}:(OI)(CI)M" /Q | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not let $SqlServiceAccount write to $BackupRoot (run once as an administrator)." }
        $bak = Join-Path $target 'database.bak'
        Invoke-Native 'sqlcmd' @('-S', $Server, '-E', '-C', '-b', '-Q', "BACKUP DATABASE [$Database] TO DISK = N'$bak' WITH COPY_ONLY, INIT, CHECKSUM")
    }
    else {
        Invoke-Native (Join-Path $PgBin 'pg_dump.exe') @('-h', $Server, '-p', $PgPort, '-U', $PgUser, '-w', '-F', 'c', '-f', (Join-Path $target 'database.dump'), $Database)
    }

    # robocopy: exit codes below 8 mean success.
    & robocopy $AppData (Join-Path $target 'App_Data') /E /R:2 /W:5 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying App_Data failed (robocopy exit code $LASTEXITCODE)." }

    Get-ChildItem $BackupRoot -Directory | Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}_\d{4}$' -and $_.CreationTime -lt (Get-Date).AddDays(-$KeepDays) } |
        ForEach-Object { Write-Log "Removing old backup $($_.Name)"; Remove-Item $_.FullName -Recurse -Force }

    if ($CopyTo) {
        & robocopy $BackupRoot $CopyTo /MIR /R:2 /W:5 /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Copying to $CopyTo failed (robocopy exit code $LASTEXITCODE)." }
        Write-Log "Copied to $CopyTo"
    }

    Write-Log 'Backup finished OK'
    exit 0
}
catch {
    Write-Log "BACKUP FAILED: $($_.Exception.Message)"
    exit 1
}
