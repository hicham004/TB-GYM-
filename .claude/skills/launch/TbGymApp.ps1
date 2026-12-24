# Shared by launch.ps1 (the owner's app) and scratch-app.ps1 (throwaway copies). Dot-source it; it runs nothing.
#
# Both build the API into artifacts/app-build and run it from a copy of their own (all git-ignored), so a running app
# never locks a folder that a chat wants to build, and both start their servers detached, so closing the chat does not
# stop them.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$TbGymRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$TbGymDotnet = Join-Path $TbGymRoot '.tools\dotnet\dotnet.exe'
if (-not (Test-Path $TbGymDotnet)) { $TbGymDotnet = (Get-Command dotnet).Source }
$TbGymNode = Join-Path $TbGymRoot '.tools\node\node.exe'
if (-not (Test-Path $TbGymNode)) { $TbGymNode = (Get-Command node).Source }

function Write-Step([string] $Text) { Write-Output "$(Get-Date -Format 'HH:mm:ss')  $Text" }

# What is worth reading of a program's output when it fails: the last lines, without repeats and routine log lines.
function Select-TbGymReason($Lines, [int] $Last = 15) {
    $Lines | Where-Object { "$_".Trim() -and $_ -notmatch '"LogLevel":"(Information|Debug)"' -and $_ -notmatch 'steps done$' } |
        Select-Object -Unique | Select-Object -Last $Last |
        ForEach-Object { if ($_.Length -gt 700) { $_.Substring(0, 700) + ' ...' } else { $_ } }
}

# Windows PowerShell 5.1 turns a native command's stderr into error records; the exit code decides instead.
function Invoke-TbGymNative {
    param([string] $Step, [string] $Command, [string[]] $Arguments, [switch] $Quiet)
    $ErrorActionPreference = 'Continue'
    $lines = & $Command @Arguments 2>&1 | ForEach-Object {
        if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { "$_" }
    }
    $code = $LASTEXITCODE
    if ($code -ne 0) { throw "$Step failed (exit $code):`n$((Select-TbGymReason $lines) -join "`n")" }
    if (-not $Quiet) { $lines }
}

function Test-TbGymDocker {
    $ErrorActionPreference = 'Continue'
    $version = & docker info --format '{{.ServerVersion}}' 2>$null
    return ($LASTEXITCODE -eq 0 -and "$version".Trim().Length -gt 0)
}

function Start-TbGymDocker {
    if (Test-TbGymDocker) { return }
    $desktop = @("$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe", "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe") |
        Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $desktop) { throw 'Docker Desktop is not running and was not found; start it and try again.' }
    Write-Step 'Docker Desktop is not running: starting it (about a minute)...'
    Start-Process -FilePath $desktop
    $deadline = [DateTime]::UtcNow.AddMinutes(4)
    while ([DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Seconds 3
        if (Test-TbGymDocker) { return }
    }
    throw 'Docker Desktop did not answer within four minutes; open it and look at what it says.'
}

# One at a time on this laptop, whichever chat asks: one build, one demo being made.
function Invoke-TbGymExclusive([string] $Lock, [scriptblock] $Work) {
    $mutex = New-Object System.Threading.Mutex($false, "Global\TbGymApp$Lock")
    try { $null = $mutex.WaitOne([TimeSpan]::FromMinutes(40)) } catch [System.Threading.AbandonedMutexException] { }
    try { & $Work } finally { $mutex.ReleaseMutex(); $mutex.Dispose() }
}

# The build's own configuration name keeps its intermediate files apart from Debug and Release. Always the same output
# folder: with a new one the compiler sees new references and compiles every project again.
function Build-TbGymApi([string] $Folder) {
    Invoke-TbGymExclusive 'Build' {
        $build = Join-Path $TbGymRoot 'artifacts\app-build'
        Push-Location $TbGymRoot
        try {
            Invoke-TbGymNative -Quiet -Step 'The API build' -Command $TbGymDotnet -Arguments @(
                'build', 'src/backend/TB.Gym.Api/TB.Gym.Api.csproj', '-c', 'ScratchApp', '-p:Optimize=true', '-o', $build, '--nologo', '-v', 'quiet')
        }
        finally { Pop-Location }
        $ErrorActionPreference = 'Continue'
        $said = & robocopy $build $Folder /MIR /NFL /NDL /NJH /NJS /NP /R:5 /W:1
        # Below 8 robocopy means it worked.
        if ($LASTEXITCODE -ge 8) { throw "Copying the build to $Folder failed (robocopy $LASTEXITCODE): $said" }
    }
}

# Puts the build waiting in api-next in the place of the one the app ran from. Stop the app first.
function Switch-TbGymBuild([string] $Folder) {
    $current = Join-Path $Folder 'api'
    foreach ($attempt in 1..30) {
        if (-not (Test-Path -LiteralPath $current)) { break }
        try { Remove-Item -LiteralPath $current -Recurse -Force -ErrorAction Stop } catch { Start-Sleep -Milliseconds 300 }
    }
    if (Test-Path -LiteralPath $current) { throw "Something still holds $current; close it and try again." }
    Move-Item -LiteralPath (Join-Path $Folder 'api-next') -Destination $current
}

# Runs one of the API's own commands (demo-workspace, house-library) against a database and returns what it says,
# without the log lines around it.
function Invoke-TbGymApiCommand {
    param([string] $Step, [string] $Folder, [string] $ConnectionString, [string[]] $Arguments)
    $previous = @{}
    $values = @{ ASPNETCORE_ENVIRONMENT = 'Development'; DOTNET_ENVIRONMENT = 'Development'; ConnectionStrings__Database = $ConnectionString }
    foreach ($key in $values.Keys) {
        $previous[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, $values[$key])
    }
    Push-Location $Folder
    try {
        Invoke-TbGymNative -Step $Step -Command $TbGymDotnet -Arguments (@('TB.Gym.Api.dll') + $Arguments) |
            Where-Object { $_ -notmatch '^\{"Timestamp"' -and $_ -notmatch 'steps done$' }
    }
    finally {
        Pop-Location
        foreach ($key in $previous.Keys) { [Environment]::SetEnvironmentVariable($key, $previous[$key]) }
    }
}

# Starts a program outside this chat's process tree (through Windows itself), with its output in a log file.
# Started the usual way it would hold the chat's output pipe open and die with the chat.
function Start-TbGymDetached {
    param([string] $Program, [string] $Arguments, [string] $WorkingDirectory, [string] $Log, [hashtable] $Environment)
    $block = @{}
    foreach ($entry in [Environment]::GetEnvironmentVariables().GetEnumerator()) { $block[$entry.Key] = $entry.Value }
    foreach ($key in $Environment.Keys) { $block[$key] = $Environment[$key] }
    $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{
        ShowWindow = [uint16] 0
        EnvironmentVariables = [string[]] @($block.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" })
    }
    $created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = "cmd.exe /d /c `"`"$Program`" $Arguments > `"$Log`" 2>&1`""
        CurrentDirectory = $WorkingDirectory
        ProcessStartupInformation = $startup
    }
    if ($created.ReturnValue -ne 0) { throw "Windows did not start $Program (code $($created.ReturnValue))." }
    $process = Get-Process -Id $created.ProcessId
    return [pscustomobject]@{ Id = [int] $created.ProcessId; Started = "$($process.StartTime.ToFileTimeUtc())" }
}

# A process id is reused by Windows, so the start time has to match as well.
function Test-TbGymAlive($Server) {
    if (-not $Server) { return $false }
    $process = Get-Process -Id $Server.Id -ErrorAction SilentlyContinue
    if (-not $process) { return $false }
    # Windows does not tell the start time of its own processes; one of those is not ours.
    $started = try { $process.StartTime } catch { $null }
    return ($null -ne $started -and "$($started.ToFileTimeUtc())" -eq "$($Server.Started)")
}

function Stop-TbGymServer($Server) {
    if (-not (Test-TbGymAlive $Server)) { return }
    $ErrorActionPreference = 'Continue'
    $null = & taskkill /PID $Server.Id /T /F 2>&1
}

# Who listens on a port, and whether that is surely TB Gym: any Angular project answers on 4200, and so may any container.
function Get-TbGymPortHolder([int] $Port) {
    $connection = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $connection) { return $null }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($connection.OwningProcess)" -ErrorAction SilentlyContinue
    # Some Windows programs leave their own name out of it.
    $line = "$($process.Name): $($process.CommandLine)"
    $ErrorActionPreference = 'Continue'
    $container = "$(& docker ps --filter "publish=$Port" --format '{{.Names}}' 2>$null)"
    $ErrorActionPreference = 'Stop'
    $ours = $false
    if ($container) { $ours = $container -like 'tb-gym-*' }
    elseif ($line -match 'TB\.Gym\.Api' -or $line.IndexOf((Join-Path $TbGymRoot 'src\web'), [StringComparison]::OrdinalIgnoreCase) -ge 0) { $ours = $true }
    return [pscustomobject]@{
        Id = [int] $connection.OwningProcess
        Container = $container
        IsTbGym = $ours
        What = $(if ($container) { "the container $container" } else { "process $($connection.OwningProcess), $line" })
    }
}

# Asked of Windows for every address: the Angular dev server listens on the IPv6 one alone.
function Get-TbGymFreePort([int] $From, [int[]] $Taken) {
    $used = @([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port }) + $Taken
    foreach ($port in $From..($From + 60)) { if ($used -notcontains $port) { return $port } }
    throw "No free port from $From up."
}

function Get-TbGymLogTail([string] $Log, [int] $Lines = 15) {
    if (-not (Test-Path $Log)) { return '(no log)' }
    $stream = [IO.File]::Open($Log, 'Open', 'Read', 'ReadWrite')
    try { $text = (New-Object IO.StreamReader($stream)).ReadToEnd() } finally { $stream.Dispose() }
    return (($text -split "`r?`n") | Where-Object { $_ } | Select-Object -Last $Lines) -join "`n"
}

function Wait-TbGymUrl {
    param([string] $Url, $Server, [string] $Name, [string] $Log, [int] $Seconds = 240)
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    while ([DateTime]::UtcNow -lt $deadline) {
        try {
            $answer = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 10
            if ($answer.StatusCode -lt 400) { return }
        }
        catch { }
        if (-not (Test-TbGymAlive $Server)) { throw "$Name stopped before it answered. Its last lines:`n$((Select-TbGymReason ((Get-TbGymLogTail $Log 200) -split "`n")) -join "`n")" }
        Start-Sleep -Milliseconds 700
    }
    throw "$Name did not answer at $Url within $Seconds seconds. Its last lines:`n$((Select-TbGymReason ((Get-TbGymLogTail $Log 200) -split "`n")) -join "`n")"
}

function Start-TbGymApi {
    param([string] $Folder, [string] $ApiFolder, [int] $Port, [int] $WebPort, [string] $ConnectionString)
    Start-TbGymDetached -Program $TbGymDotnet -Arguments 'TB.Gym.Api.dll' -WorkingDirectory $ApiFolder -Log (Join-Path $Folder 'api.log') -Environment @{
        ASPNETCORE_ENVIRONMENT = 'Development'
        DOTNET_ENVIRONMENT = 'Development'
        ASPNETCORE_URLS = "http://localhost:$Port"
        ConnectionStrings__Database = $ConnectionString
        Database__ApplyMigrationsOnStartup = 'true'
        Seed__Enabled = 'false'
        # The links the API writes must carry the exact address the browser uses, or a sign-in is lost on the way.
        Application__PublicBaseUrl = "http://localhost:$WebPort"
        Media__StorageRoot = (Join-Path $Folder 'media')
    }
}

function Start-TbGymWeb {
    param([string] $Folder, [int] $Port, [int] $ApiPort, [switch] $UseCache)
    $web = Join-Path $TbGymRoot 'src\web'
    $proxy = Join-Path $Folder 'proxy.json'
    [IO.File]::WriteAllText($proxy,
        [IO.File]::ReadAllText((Join-Path $web 'proxy.conf.json')).Replace('localhost:5134', "localhost:$ApiPort"),
        [Text.UTF8Encoding]::new($false))
    Start-TbGymDetached -Program $TbGymNode -WorkingDirectory $web -Log (Join-Path $Folder 'web.log') `
        -Arguments "`"$(Join-Path $web 'node_modules\@angular\cli\bin\ng.js')`" serve --port $Port --proxy-config `"$proxy`"" `
        -Environment @{
            NG_CLI_ANALYTICS = 'false'
            # CI keeps the Angular disk cache out of it: two dev servers starting on one shared cache break each other.
            # Only the owner's app uses the cache, because it starts several times faster with it.
            CI = $(if ($UseCache) { '' } else { 'true' })
        }
}

function Save-TbGymState([string] $Folder, $State) {
    [IO.File]::WriteAllText((Join-Path $Folder 'state.json'), ($State | ConvertTo-Json -Depth 4), [Text.UTF8Encoding]::new($false))
}

function Read-TbGymState([string] $Folder) {
    $file = Join-Path $Folder 'state.json'
    if (-not (Test-Path $file)) { return $null }
    return ([IO.File]::ReadAllText($file) | ConvertFrom-Json)
}
