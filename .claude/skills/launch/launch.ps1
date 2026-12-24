# Opens TB Gym for the owner on http://localhost:4200 with the demo data. See SKILL.md beside this file.
#
#   launch.ps1            opens it on the newest demo database, or refreshes what already runs with today's code
#   launch.ps1 -Fresh     first builds a new demo dated today, with the partner's exercises and meal plans
#   launch.ps1 -Status    what is running
#   launch.ps1 -Stop      closes it; the data stays
#
# It never opens the tbgym database (the owner's own accounts) and never drops a demo that was finished. While a chat has
# an unfinished database change in the folder it opens a copy of the demo, because that change may still be made anew. No
# Worker runs beside it, on purpose: it would send invoices for the backdated demo.
[CmdletBinding()]
param(
    [switch] $Fresh,
    [switch] $Status,
    [switch] $Stop,
    # Closes a TB Gym window this script did not open when it holds one of the two ports.
    [switch] $Replace,
    [string] $Database,
    [int] $ApiPort = 5134,
    [int] $WebPort = 4200,
    # A name of its own for a trial run beside the owner's app (with its own ports and database).
    [ValidatePattern('^[a-z0-9-]{1,30}$')] [string] $As = 'owner'
)
. (Join-Path $PSScriptRoot 'TbGymApp.ps1')

# An error is said once, in its own words, without PowerShell's three copies of it.
trap { Write-Output "$_"; exit 1 }

$folder = Join-Path $TbGymRoot "artifacts\launch\$As"
$null = New-Item -ItemType Directory -Force $folder
$state = Read-TbGymState $folder

function Show-App($Current) {
    $api = if (Test-TbGymAlive $Current.api) { 'up' } else { 'DOWN' }
    $web = if (Test-TbGymAlive $Current.web) { 'up' } else { 'DOWN' }
    Write-Output "App  http://localhost:$($Current.webPort)  (web $web, API $api on $($Current.apiPort)), database $($Current.database), opened $($Current.since)"
}

if ($Status) {
    if ($state) { Show-App $state } else { Write-Output 'The app was not opened with launch.ps1.' }
    if (-not ($state -and (Test-TbGymAlive $state.api) -and (Test-TbGymAlive $state.web))) {
        foreach ($port in $ApiPort, $WebPort) {
            $holder = Get-TbGymPortHolder $port
            if ($holder) { Write-Output "Port $port is held by $($holder.What)" }
        }
    }
    return
}

if ($Stop) {
    if ($state) { Stop-TbGymServer $state.api; Stop-TbGymServer $state.web; Remove-Item -LiteralPath (Join-Path $folder 'state.json') }
    Write-Output 'The app is closed. Its data stays.'
    return
}

if ($Database -eq 'tbgym') { throw 'tbgym holds your own accounts; the app opens on a demo database.' }

# The development database's own sign-in, read here and handed to the API alone.
$settings = @{ POSTGRES_USER = 'tbgym'; POSTGRES_PORT = '5433' }
foreach ($line in [IO.File]::ReadAllLines((Join-Path $TbGymRoot '.env'))) {
    if ($line.Trim() -match '^(POSTGRES_\w+)=(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
}
$connection = "Host=localhost;Port=$($settings.POSTGRES_PORT);Username=$($settings.POSTGRES_USER);Password=$($settings.POSTGRES_PASSWORD)"

function Invoke-DemoSql([string] $Sql, [string] $In = 'postgres') {
    # Sent on standard input: Windows PowerShell strips the quotes from a native command's arguments.
    $ErrorActionPreference = 'Continue'
    $lines = $Sql | & docker exec -i tb-gym-postgres-1 psql -U $settings.POSTGRES_USER -d $In -v ON_ERROR_STOP=1 -At 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) { throw "The demo database answered: $($lines -join ' ')" }
    $lines
}

foreach ($port in $ApiPort, $WebPort) {
    $holder = Get-TbGymPortHolder $port
    if (-not $holder -or ($state -and ((Test-TbGymAlive $state.api) -or (Test-TbGymAlive $state.web)))) { continue }
    if (-not $holder.IsTbGym) { throw "Port $port is held by $($holder.What). It is not TB Gym, so it stays: ask the owner to close it." }
    if (-not $Replace) { throw "Port $port is held by an older TB Gym window, $($holder.What). Run again with -Replace to close it." }
    Write-Step "Closing the older TB Gym window on port $port, $($holder.What)."
    $ErrorActionPreference = 'Continue'
    if ($holder.Container) { $null = & docker stop $holder.Container 2>&1 } else { $null = & taskkill /PID $holder.Id /T /F 2>&1 }
    $ErrorActionPreference = 'Stop'
    Start-Sleep -Seconds 1
}

$clock = [Diagnostics.Stopwatch]::StartNew()
Start-TbGymDocker
# A database server that is up is left alone: compose would restart it whenever demo-day.ps1 started it last.
$ErrorActionPreference = 'Continue'
$health = & docker inspect --format '{{.State.Health.Status}}' tb-gym-postgres-1 2>$null
$ErrorActionPreference = 'Stop'
if ("$health" -ne 'healthy') {
    Push-Location $TbGymRoot
    try { Invoke-TbGymNative -Quiet -Step 'The development database' -Command 'docker' -Arguments @('compose', 'up', '--detach', '--wait', 'postgres') }
    finally { Pop-Location }
}

# Has the server's code changed since this app's copy was built? Every file counts, a deleted one too: a build that still
# holds a migration somebody dropped would put it into the demo. Git knows the build folders to skip.
$apiFolder = Join-Path $folder 'api'
$built = Join-Path $apiFolder 'built-from.txt'
$sources = & git -C $TbGymRoot -c core.quotepath=off ls-files -co --exclude-standard -- src/backend Directory.Build.props Directory.Packages.props global.json
$now = [string[]] @($sources | Sort-Object -Unique | ForEach-Object { "$_|$([IO.File]::GetLastWriteTimeUtc((Join-Path $TbGymRoot $_)).Ticks)" })
$stale = -not (Test-Path $built) -or (Compare-Object ([IO.File]::ReadAllLines($built)) $now)
if ($stale) {
    # Beside the running one, which stays open until everything new is ready.
    Write-Step 'Building the API from the current code...'
    $next = Join-Path $folder 'api-next'
    try {
        Build-TbGymApi $next
        [IO.File]::WriteAllLines((Join-Path $next 'built-from.txt'), $now, [Text.UTF8Encoding]::new($false))
        $apiFolder = $next
    }
    catch {
        if (-not (Test-Path $built)) { throw }
        $stale = $false
        $why = ("$_" -split "`n" | Where-Object { $_ -match 'error' } | Select-Object -First 1)
        Write-Output "THE CODE IN THE FOLDER DOES NOT COMPILE right now, so this opens the version of $([IO.File]::GetLastWriteTime($built).ToString('d MMM HH:mm')). $why"
    }
}
$unfinished = @(& git -C $TbGymRoot status --porcelain -- src/backend/TB.Gym.Infrastructure/Persistence/Migrations | Where-Object { $_ })

if ($Fresh) {
    if (-not $Database) { $Database = "tbgym_demo_$(Get-Date -Format 'yyyyMMdd')" }
    if ($Database -notmatch '^tbgym_demo_\w+$') { throw 'A fresh demo is named tbgym_demo_<something>.' }
    if ($unfinished) { throw 'A chat has an unfinished database change in the folder; a demo built with it breaks when that change is made anew. Open the app without -Fresh, or build the demo once that row is committed.' }
    # One fresh demo at a time: a second chat waits here for the first one's to be complete.
    Invoke-TbGymExclusive 'FreshDemo' {
        if (Invoke-DemoSql "select 1 from pg_database where datname = '$Database';") { throw "$Database exists already; open it without -Fresh, or give another name with -Database." }
        Write-Step "Building the demo data for $Database (ten minutes or more)..."
        # Under a name of its own until it is complete, so a build cut short is never opened: the next one starts over.
        $building = 'tbgym_demo_building'
        $null = Invoke-DemoSql "drop database if exists $building with (force);"
        $null = Invoke-DemoSql "create database $building;"
        # Each write would wait for the disk otherwise.
        $null = Invoke-DemoSql "alter database $building set synchronous_commit = off;"
        $summary = Invoke-TbGymApiCommand -Step 'The demo build' -Folder $apiFolder -ConnectionString "$connection;Database=$building" -Arguments @('demo-workspace')
        [IO.File]::WriteAllLines((Join-Path $folder 'demo-summary.txt'), [string[]] @($summary), [Text.UTF8Encoding]::new($false))
        # What the trainer partner sent, kept outside the repo; a laptop without these files simply skips them.
        $sheet = Join-Path $TbGymRoot 'artifacts\exercise-review\tbgym-library-all.csv'
        if (Test-Path $sheet) {
            Write-Step "Loading the partner's exercises..."
            $house = "$(Invoke-DemoSql 'select "Slug" from tenancy."Tenants" where "IsHouse";' $building)".Trim()
            $null = Invoke-TbGymApiCommand -Step "The partner's exercises" -Folder $apiFolder -ConnectionString "$connection;Database=$building" -Arguments @('house-library', $house, $sheet)
        }
        # The nine plans of 16 Dec, then the four EZ plans of 24 Dec, which share 25 foods with them.
        foreach ($plans in 'meal-plans', 'ez-plan') {
            $meals = Join-Path $TbGymRoot "artifacts\$plans\load-into-demo.ps1"
            if (-not (Test-Path $meals)) { continue }
            Write-Step "Loading the partner's meal plans ($plans)..."
            Invoke-TbGymNative -Quiet -Step "The partner's meal plans ($plans)" -Command 'powershell.exe' -Arguments @(
                '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $meals, '-Database', $building, '-ApiFolder', $apiFolder)
        }
        $null = Invoke-DemoSql "alter database $building reset synchronous_commit;"
        $null = Invoke-DemoSql "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$building';"
        $null = Invoke-DemoSql "alter database $building rename to $Database;"
    }
}

$databases = Invoke-DemoSql @"
select datname || '|' || to_char((pg_stat_file('base/' || oid || '/PG_VERSION')).modification, 'YYYY-MM-DD')
from pg_database where datname ~ '^tbgym_demo(_[0-9]{8})?$' or datname = '$Database'
order by (pg_stat_file('base/' || oid || '/PG_VERSION')).modification desc;
"@
$chosen = if ($Database) { $databases | Where-Object { $_ -like "$Database|*" } } else { $databases | Select-Object -First 1 }
if (-not $chosen) { throw "There is no demo database$(if ($Database) { " called $Database" }) yet: run again with -Fresh." }
$Database, $day = "$chosen" -split '\|'

$opens = $Database
if ($unfinished) { $opens = 'tbgym_demo_preview' + $(if ($As -ne 'owner') { "_$($As.Replace('-', '_'))" }) }
$api = if ($state) { $state.api } else { $null }
$web = if ($state) { $state.web } else { $null }
if ($stale -or -not (Test-TbGymAlive $api) -or $state.database -ne $opens -or $state.demo -ne $Database) {
    Stop-TbGymServer $api
    if ($stale) { Switch-TbGymBuild $folder; $apiFolder = Join-Path $folder 'api' }
    if ($opens -ne $Database) {
        $null = Invoke-DemoSql "drop database if exists $opens with (force);"
        $null = Invoke-DemoSql "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$Database';"
        $null = Invoke-DemoSql "create database $opens template $Database;"
    }
    Write-Step 'Starting the API...'
    $api = Start-TbGymApi -Folder $folder -ApiFolder $apiFolder -Port $ApiPort -WebPort $WebPort -ConnectionString "$connection;Database=$opens"
}
# The dev server follows code changes by itself, but reads these files only when it starts.
$webSettings = 'angular.json', 'package-lock.json', 'proxy.conf.json', 'tsconfig.json' |
    ForEach-Object { (Get-Item (Join-Path $TbGymRoot "src\web\$_")).LastWriteTimeUtc } | Sort-Object -Descending | Select-Object -First 1
if ((Test-TbGymAlive $web) -and [DateTime]::FromFileTimeUtc([long] $web.Started) -lt $webSettings) { Stop-TbGymServer $web }
if (-not (Test-TbGymAlive $web)) {
    Write-Step 'Starting the web app...'
    $web = Start-TbGymWeb -Folder $folder -Port $WebPort -ApiPort $ApiPort -UseCache:($As -eq 'owner')
}
$state = [pscustomobject]@{ api = $api; web = $web; apiPort = $ApiPort; webPort = $WebPort; database = $opens; demo = $Database; since = (Get-Date -Format 'yyyy-MM-dd HH:mm') }
Save-TbGymState $folder $state
Wait-TbGymUrl -Url "http://localhost:$ApiPort/health/live" -Server $api -Name 'The API' -Log (Join-Path $folder 'api.log')
Wait-TbGymUrl -Url "http://localhost:$WebPort/api/auth/csrf" -Server $web -Name 'The web app' -Log (Join-Path $folder 'web.log') -Seconds 300
Wait-TbGymUrl -Url "http://localhost:$WebPort/" -Server $web -Name 'The web app' -Log (Join-Path $folder 'web.log')

$age = ([DateTime]::Today - [DateTime] $day).Days
Write-Step "Ready in $([int] $clock.Elapsed.TotalSeconds) s."
Show-App $state
Write-Output "Demo data: $Database, built $day ($age days ago$(if ($age -gt 3) { '; its "today" has moved on, -Fresh builds a new one' }))."
if ($opens -ne $Database) { Write-Output "This is a COPY of $Database, because a chat has an unfinished database change in the folder. What you enter here is gone once the code changes." }
Write-Output 'Sign in with AtlasDemo-2026! as'
Write-Output '  lea@atlas.example             a coach'
Write-Output '  karim@atlas.example           the gym owner'
Write-Output '  maya.fakhoury@mail.example    a client'
Write-Output '  nadim@tbgym.example           the owner of TB Gym''s own space; joelle@tbgym.example coaches there'
Write-Output '  mira.sleiman@mail.example     a TB Gym trainee on Max; sami.chidiac@ is on Pro, wael.saab@ on Free'
