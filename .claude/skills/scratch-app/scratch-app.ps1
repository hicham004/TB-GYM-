# A throwaway copy of TB Gym with the demo data, for tests and live passes. See SKILL.md beside this file.
#
#   scratch-app.ps1 -Start -Name u1          the working tree's code on ports of its own; prints the address
#   scratch-app.ps1 -Start -Name u1 -NoWeb   the API alone, for a server row's checks
#   scratch-app.ps1 -Restart -Name u1        after a backend change: builds the API again, same data
#   scratch-app.ps1 -Stop -Name u1           stops it and removes its data
#   scratch-app.ps1 -List                    what is running
#   scratch-app.ps1 -StopAll                 stops every copy and removes the throwaway database server
#
# Its data lives in a PostgreSQL container of its own, in memory. The owner's databases (tbgym, tbgym_demo) and
# ports (5134, 4200) are on another server and are never touched. The first start of a day builds the demo (a few
# minutes); a later one copies it in a second. A copy older than a day is removed by the next start.
#
# -Start hands the work to a process of its own and waits for it, up to -WaitSeconds. When a chat's own time limit
# ends the waiting first, the work goes on; the same line again waits for the rest.
[CmdletBinding()]
param(
    [ValidatePattern('^[a-z0-9][a-z0-9_-]{0,30}$')] [string] $Name,
    [switch] $Start,
    [switch] $Restart,
    [switch] $Stop,
    [switch] $StopAll,
    [switch] $List,
    [switch] $NoWeb,
    # Builds the demo data again even when today's exists.
    [switch] $RebuildDemo,
    [int] $WaitSeconds = 570,
    # The process -Start hands the work to; not for calling by hand.
    [switch] $Work
)
. (Join-Path $PSScriptRoot '..\launch\TbGymApp.ps1')

# An error is said once, in its own words, without PowerShell's three copies of it.
trap { Write-Output "$_"; exit 1 }

$container = 'tbgym-scratch-postgres'
$home_ = Join-Path $TbGymRoot 'artifacts\scratch-app'
$null = New-Item -ItemType Directory -Force $home_

function Invoke-ScratchSql([string] $Sql) {
    Invoke-TbGymNative -Step 'The scratch database' -Command 'docker' -Arguments @(
        'exec', $container, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', $Sql)
}

function Get-ScratchServer {
    $ErrorActionPreference = 'Continue'
    $running = & docker inspect --format '{{.State.Running}}' $container 2>$null
    if ("$running" -ne 'true') { return $null }
    $port = ("$(& docker port $container 5432/tcp 2>$null | Select-Object -First 1)" -split ':')[-1]
    $password = & docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' $container 2>$null |
        Where-Object { $_ -like 'POSTGRES_PASSWORD=*' } | ForEach-Object { $_.Substring(18) }
    return "Host=127.0.0.1;Port=$port;Username=postgres;Password=$password"
}

function Start-ScratchServer {
    $server = Get-ScratchServer
    if ($server) { return $server }
    $ErrorActionPreference = 'Continue'
    $null = & docker rm --force $container 2>&1
    $ErrorActionPreference = 'Stop'
    # The test suite's image and settings (scripts/TestPostgres.ps1): in memory, on this machine only.
    Invoke-TbGymNative -Quiet -Step 'The scratch database server' -Command 'docker' -Arguments @(
        'run', '--detach', '--name', $container, '--publish', '127.0.0.1::5432',
        '--env', 'POSTGRES_USER=postgres', '--env', "POSTGRES_PASSWORD=$([guid]::NewGuid().ToString('N'))",
        '--tmpfs', '/var/lib/postgresql:rw,size=3g', 'postgres:18.4-alpine',
        '-c', 'fsync=off', '-c', 'full_page_writes=off', '-c', 'synchronous_commit=off', '-c', 'max_connections=300')
    $ErrorActionPreference = 'Continue'
    foreach ($attempt in 1..60) {
        Start-Sleep -Seconds 1
        # Asked over TCP: while the image prepares itself it answers on its socket alone.
        $null = & docker exec $container pg_isready --quiet --host 127.0.0.1 --username postgres 2>&1
        if ($LASTEXITCODE -eq 0) { return (Get-ScratchServer) }
    }
    throw 'The scratch database server did not answer within a minute.'
}

# The database changes a demo was built with, one line each. The Designer files only repeat them.
function Get-MigrationMarks {
    Get-ChildItem (Join-Path $TbGymRoot 'src\backend\TB.Gym.Infrastructure\Persistence\Migrations\2*.cs') | Where-Object { $_.Name -notlike '*.Designer.cs' } |
        ForEach-Object { "$($_.Name) $((Get-FileHash -LiteralPath $_.FullName -Algorithm SHA1).Hash)" }
}

# Today's demo, built once and copied from then on. A change to the demo's own code makes a new one, and so does a
# migration it holds that was made anew since; a migration added since is applied to the copy when it starts.
function Get-DemoTemplate([string] $Server, [string] $ApiFolder) {
    $sources = Get-ChildItem (Join-Path $TbGymRoot 'src\backend\TB.Gym.Infrastructure\Initialization\Demo*.cs') | Sort-Object Name
    $sha = [Security.Cryptography.SHA1]::Create()
    $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(
        (($sources | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n")))).Replace('-', '').Substring(0, 6).ToLowerInvariant()
    $template = "demo_$(Get-Date -Format 'yyyyMMdd')_$hash"
    $existing = @(Invoke-ScratchSql "select datname from pg_database where datname like 'demo\_%'")
    $marksFile = Join-Path $home_ 'demo-migrations.txt'
    $marks = @(Get-MigrationMarks)
    $gone = @(if (Test-Path $marksFile) { [IO.File]::ReadAllLines($marksFile) | Where-Object { $marks -notcontains $_ } })
    if ($existing -contains $template -and -not $RebuildDemo -and -not $gone) { return $template }
    if ($gone -and $existing -contains $template) { Write-Step "A migration in today's demo was made anew: $($gone[0].Split(' ')[0])." | Out-Host }
    foreach ($old in $existing) { $null = Invoke-ScratchSql "drop database if exists $old with (force)" }
    $null = Invoke-ScratchSql 'drop database if exists demo_building with (force)'
    Write-Step 'Building the demo data for today, once (a few minutes)...' | Out-Host
    $summary = Invoke-TbGymApiCommand -Step 'The demo build' -Folder $ApiFolder -ConnectionString "$Server;Database=demo_building" -Arguments @('demo-workspace')
    [IO.File]::WriteAllLines((Join-Path $home_ 'demo-summary.txt'), [string[]] @($summary), [Text.UTF8Encoding]::new($false))
    [IO.File]::WriteAllLines($marksFile, [string[]] $marks, [Text.UTF8Encoding]::new($false))
    # The name says it is complete, so a build cut short is never copied.
    $null = Invoke-ScratchSql "alter database demo_building rename to $template"
    return $template
}

# Where the links the API writes should lead: the web app, or the API itself in a copy without one.
function Get-FrontPort($Of) { if ($Of.webPort) { return $Of.webPort }; return $Of.apiPort }

function Get-DatabaseName([string] $Copy) { return 'copy_' + $Copy.Replace('-', '_') }

# The copies live in memory, so a restart of Docker takes them while the servers beside it go on running.
function Test-CopyData($Of) { return [bool] ((Get-ScratchServer) -and (Invoke-ScratchSql "select 1 from pg_database where datname = '$($Of.database)'")) }

function Stop-Copy([string] $Copy) {
    $folder = Join-Path $home_ $Copy
    $state = Read-TbGymState $folder
    if ($state) { foreach ($part in $state.starter, $state.api, $state.web) { Stop-TbGymServer $part } }
    if ((Test-TbGymDocker) -and (Get-ScratchServer)) { $null = Invoke-ScratchSql "drop database if exists $(Get-DatabaseName $Copy) with (force)" }
    foreach ($attempt in 1..10) {
        if (-not (Test-Path -LiteralPath $folder)) { return }
        try { Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction Stop; return } catch { Start-Sleep -Milliseconds 500 }
    }
    Write-Warning "Its folder is still held by something: $folder"
}

function Get-Copies { Get-ChildItem $home_ -Directory -ErrorAction SilentlyContinue | Where-Object { Test-Path (Join-Path $_.FullName 'state.json') } }

function Show-Copy([string] $Copy) {
    $state = Read-TbGymState (Join-Path $home_ $Copy)
    if ($state.phase -ne 'ready') { Write-Output "$Copy  $($state.phase)  since $($state.since)"; return }
    $api = if (Test-TbGymAlive $state.api) { 'up' } else { 'DOWN' }
    $web = if (-not $state.web) { 'no web app' } elseif (Test-TbGymAlive $state.web) { "app http://localhost:$($state.webPort) (up)" } else { "app http://localhost:$($state.webPort) (DOWN)" }
    $data = if (Test-CopyData $state) { "database $($state.database)" } else { 'ITS DATA IS GONE (Docker restarted), use -Start' }
    Write-Output "$Copy  $web  api http://localhost:$($state.apiPort) ($api)  $data  since $($state.since)"
}

if ($List) {
    $copies = @(Get-Copies)
    if ($copies.Count -eq 0) { Write-Output 'No copy is running.' } else { $copies | ForEach-Object { Show-Copy $_.Name } }
    return
}

if ($StopAll) {
    Get-Copies | ForEach-Object { Stop-Copy $_.Name; Write-Output "Stopped $($_.Name)." }
    if (Test-TbGymDocker) { $ErrorActionPreference = 'Continue'; $null = & docker rm --force $container 2>&1 }
    Write-Output 'Every copy and the throwaway database server are gone.'
    return
}

if (-not $Name) { throw 'Give the copy a name, for example -Start -Name u1 (the plan row, or what you test).' }
$folder = Join-Path $home_ $Name

if ($Stop) {
    if (-not (Test-Path -LiteralPath $folder)) { Write-Output "No copy is called $Name."; return }
    Stop-Copy $Name
    Write-Output "Stopped $Name and removed its data."
    return
}

$state = Read-TbGymState $folder
if ($Restart) {
    if (-not $state) { throw "No copy is called $Name; use -Start." }
    if ($state.phase -ne 'ready') { throw "$Name is not up ($($state.phase)); use -Start." }
    $server = Get-ScratchServer
    if (-not $server) { throw 'The scratch database server is gone (Docker restarted?); use -Stop, then -Start.' }
    Write-Step 'Building the API...'
    # Into a folder beside the running one, so code that does not compile leaves the copy as it was.
    Build-TbGymApi (Join-Path $folder 'api-next')
    Stop-TbGymServer $state.api
    Switch-TbGymBuild $folder
    $state.api = Start-TbGymApi -Folder $folder -ApiFolder (Join-Path $folder 'api') -Port $state.apiPort -WebPort (Get-FrontPort $state) `
        -ConnectionString "$server;Database=$($state.database)"
    Save-TbGymState $folder $state
    Wait-TbGymUrl -Url "http://localhost:$($state.apiPort)/health/live" -Server $state.api -Name 'The API' -Log (Join-Path $folder 'api.log')
    Write-Step 'The API runs the new code; the data is as it was.'
    Show-Copy $Name
    return
}

if (-not $Start -and -not $Work) { throw 'Say -Start, -Restart, -Stop, -List or -StopAll.' }
$log = Join-Path $folder 'start.log'

if ($Start) {
    if ($state -and $state.phase -eq 'ready' -and (Test-TbGymAlive $state.api) -and ($NoWeb -or (Test-TbGymAlive $state.web)) -and (Test-CopyData $state)) {
        Write-Output 'Already running:'
        Show-Copy $Name
        return
    }
    if (-not ($state -and (Test-TbGymAlive $state.starter))) {
        Stop-Copy $Name
        $null = New-Item -ItemType Directory -Force $folder
        $switches = "$(if ($NoWeb) { ' -NoWeb' })$(if ($RebuildDemo) { ' -RebuildDemo' })"
        $starter = Start-TbGymDetached -Program (Get-Command powershell.exe).Source -WorkingDirectory $TbGymRoot -Log $log -Environment @{} `
            -Arguments "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Work -Name $Name$switches"
        $state = [pscustomobject]@{ name = $Name; phase = 'starting'; starter = $starter; since = (Get-Date -Format 'yyyy-MM-dd HH:mm') }
        Save-TbGymState $folder $state
    }
    $starter = $state.starter
    $shown = 0
    $deadline = [DateTime]::UtcNow.AddSeconds($WaitSeconds)
    do {
        $running = Test-TbGymAlive $starter
        $lines = @((Get-TbGymLogTail $log 400) -split "`n" | Where-Object { $_ -and $_ -ne '(no log)' })
        $lines | Select-Object -Skip $shown | ForEach-Object { Write-Output $_ }
        $shown = $lines.Count
        if ($running) { Start-Sleep -Seconds 2 }
    } while ($running -and [DateTime]::UtcNow -lt $deadline)
    if ($running) { Write-Output "NOT READY YET. The work goes on by itself; run the same line again to wait for the rest."; return }
    $state = Read-TbGymState $folder
    if ($state.phase -ne 'ready') { throw "$Name did not start; the reason is above." }
    Show-Copy $Name
    Write-Output "Every demo account signs in with AtlasDemo-2026! (who shows what: $(Join-Path $home_ 'demo-summary.txt'))."
    Write-Output "SQL: docker exec $container psql -U postgres -d $($state.database) -c `"...`""
    Write-Output "When done: scratch-app.ps1 -Stop -Name $Name"
    return
}

# From here on: the work itself, in the process -Start made.
$clock = [Diagnostics.Stopwatch]::StartNew()
$apiFolder = Join-Path $folder 'api'
try {
    Start-TbGymDocker
    $server = Invoke-TbGymExclusive 'Server' { Start-ScratchServer }
    Get-Copies | Where-Object { $_.CreationTime -lt (Get-Date).AddDays(-1) -and $_.Name -ne $Name } |
        ForEach-Object { Stop-Copy $_.Name; Write-Step "Removed $($_.Name), a copy left from an earlier day." }
    foreach ($attempt in 1..20) { if ($state) { break }; Start-Sleep -Milliseconds 250; $state = Read-TbGymState $folder }
    # Chosen and written down in one go, so two copies starting together do not pick the same ports.
    $state = Invoke-TbGymExclusive 'Ports' {
        $taken = @(Get-Copies | Where-Object { $_.Name -ne $Name } | ForEach-Object { $other = Read-TbGymState $_.FullName; $other.apiPort; $other.webPort } | Where-Object { $_ })
        $webPort = $null
        if (-not $NoWeb) { $webPort = Get-TbGymFreePort 4501 $taken }
        $mine = [pscustomobject]@{
            name = $Name; phase = 'starting'; starter = $state.starter; since = $state.since; api = $null; web = $null
            apiPort = (Get-TbGymFreePort 5501 $taken); webPort = $webPort; database = (Get-DatabaseName $Name)
        }
        Save-TbGymState $folder $mine
        $mine
    }
    if (-not $NoWeb) {
        $state.web = Start-TbGymWeb -Folder $folder -Port $state.webPort -ApiPort $state.apiPort
        Save-TbGymState $folder $state
    }
    Write-Step 'Building the API...'
    Build-TbGymApi $apiFolder
    Invoke-TbGymExclusive 'Demo' {
        $template = Get-DemoTemplate -Server $server -ApiFolder $apiFolder
        $null = Invoke-ScratchSql "create database $($state.database) template $template"
    }
    Write-Step 'Starting it...'
    $state.api = Start-TbGymApi -Folder $folder -ApiFolder $apiFolder -Port $state.apiPort -WebPort (Get-FrontPort $state) -ConnectionString "$server;Database=$($state.database)"
    Save-TbGymState $folder $state
    Wait-TbGymUrl -Url "http://localhost:$($state.apiPort)/health/live" -Server $state.api -Name 'The API' -Log (Join-Path $folder 'api.log')
    if ($state.web) {
        # Through the web app's own proxy, so a pass here is a pass for the whole chain.
        Wait-TbGymUrl -Url "http://localhost:$($state.webPort)/api/auth/csrf" -Server $state.web -Name 'The web app' -Log (Join-Path $folder 'web.log') -Seconds 300
        Wait-TbGymUrl -Url "http://localhost:$($state.webPort)/" -Server $state.web -Name 'The web app' -Log (Join-Path $folder 'web.log')
    }
    $state.phase = 'ready'
    Save-TbGymState $folder $state
    Write-Step "Ready in $([int] $clock.Elapsed.TotalSeconds) s."
}
catch {
    Write-Output "$_"
    Stop-TbGymServer $state.web
    Stop-TbGymServer $state.api
    $state.phase = 'failed'
    Save-TbGymState $folder $state
    exit 1
}
