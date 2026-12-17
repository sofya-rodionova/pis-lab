[CmdletBinding()]
param(
    [string]$Database = 'pis_vnz',
    [string]$User = 'pis_app',
    [string]$PgHost = '127.0.0.1',
    [ValidateRange(1, 65535)][int]$PgPort = 5432,
    [string]$PsqlPath
)

$ErrorActionPreference = 'Stop'
if (-not $PsqlPath) {
    $psql = Get-Command psql.exe -ErrorAction SilentlyContinue
    if ($psql) {
        $PsqlPath = $psql.Source
    } else {
        $installRoot = Join-Path $env:ProgramFiles 'PostgreSQL'
        if (Test-Path -LiteralPath $installRoot) {
            $PsqlPath = Get-ChildItem -LiteralPath $installRoot -Directory |
                Where-Object { $_.Name -match '^\d+(?:\.\d+)?$' } |
                Sort-Object { [version]($_.Name + '.0') } -Descending |
                ForEach-Object { Join-Path $_.FullName 'bin\psql.exe' } |
                Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
                Select-Object -First 1
        }
    }
}
if (-not $PsqlPath -or -not (Test-Path -LiteralPath $PsqlPath -PathType Leaf)) {
    throw 'psql.exe not found. Pass its full path with -PsqlPath.'
}

$migration = Join-Path $PSScriptRoot '..\migrations\apply.sql'
& $PsqlPath -X --set=ON_ERROR_STOP=1 --single-transaction "--host=$PgHost" "--port=$PgPort" "--username=$User" "--dbname=$Database" "--file=$migration"
if ($LASTEXITCODE -ne 0) {
    throw "Migration failed (psql exit code $LASTEXITCODE)."
}
Write-Host "Migrations applied to $Database."
