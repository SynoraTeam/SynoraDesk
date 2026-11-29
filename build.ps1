<#
.SYNOPSIS
    Quick build script for SynoraDesk (Production, Dev, or Both).
.PARAMETER Target
    Build target: 'prod', 'dev', or 'all'. If omitted, shows an interactive menu.
.PARAMETER BuildFrontend
    Force rebuilding frontend (npm --prefix frontend run build) before Wails build.
.PARAMETER WithMsi
    Also build the WiX v7 MSI installer when building Production or All.
.EXAMPLE
    .\build.ps1
    .\build.ps1 -Target prod -WithMsi
    .\build.ps1 -Target dev -BuildFrontend
    .\build.ps1 -Target all -BuildFrontend -WithMsi
#>
param(
    [ValidateSet('prod', 'dev', 'all', '')]
    [string]$Target = '',
    [switch]$BuildFrontend,
    [switch]$WithMsi
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location $ProjectRoot

function Get-AppVersion {
    $versionFile = Join-Path $ProjectRoot 'version.go'
    if (Test-Path $versionFile) {
        $match = Select-String -Path $versionFile -Pattern 'AppVersion\s*=\s*"([^"]+)"' | Select-Object -First 1
        if ($match) {
            return $match.Matches[0].Groups[1].Value
        }
    }
    return '1.06A'
}

function Invoke-Checked {
    param([string]$Label, [scriptblock]$Action)
    Write-Host "`n[*] $Label..." -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed with exit code $LASTEXITCODE."
    }
}

$AppVersion = Get-AppVersion
$Interactive = [string]::IsNullOrWhiteSpace($Target)

if ($Interactive) {
    Write-Host '==========================================' -ForegroundColor Cyan
    Write-Host "  SynoraDesk v$AppVersion - Quick Build" -ForegroundColor Cyan
    Write-Host '==========================================' -ForegroundColor Cyan
    Write-Host '  [1] Production (.exe)'
    Write-Host '  [2] Dev (-debug + DevTools)'
    Write-Host '  [3] Ca 2 (Production + Dev)'
    Write-Host ''
    $choice = (Read-Host 'Chon che do build (1/2/3)').Trim()
    switch ($choice) {
        '1' { $Target = 'prod' }
        '2' { $Target = 'dev' }
        '3' { $Target = 'all' }
        default {
            Write-Error "Lua chon khong hop le: '$choice'. Chi chap nhan 1, 2 hoac 3."
            exit 1
        }
    }

    if (-not $BuildFrontend) {
        $feChoice = (Read-Host 'Build lai frontend (npm run build)? [y/N]').Trim().ToLower()
        if ($feChoice -eq 'y' -or $feChoice -eq 'yes') {
            $BuildFrontend = $true
        }
    }

    if (($Target -eq 'prod' -or $Target -eq 'all') -and -not $WithMsi) {
        $msiChoice = (Read-Host 'Dong goi them WiX .msi installer? [y/N]').Trim().ToLower()
        if ($msiChoice -eq 'y' -or $msiChoice -eq 'yes') {
            $WithMsi = $true
        }
    }
}

# Ensure frontend/dist exists or rebuild when requested
$distIndex = Join-Path $ProjectRoot 'frontend\dist\index.html'
if ($BuildFrontend -or -not (Test-Path $distIndex)) {
    Invoke-Checked 'Building frontend (tsc && vite build)' {
        npm --prefix frontend run build
    }
}

$binDir = Join-Path $ProjectRoot 'build\bin'

if ($Target -eq 'prod' -or $Target -eq 'all') {
    Invoke-Checked "Building Production (pterodesk.exe)" {
        wails build -clean -s -skipbindings -platform windows/amd64
    }
    $prodExe = Join-Path $binDir 'pterodesk.exe'
    $portableExe = Join-Path $binDir "SynoraDesk-v$AppVersion-Windows-x64.exe"
    Copy-Item $prodExe $portableExe -Force
    Write-Host "[+] Production portable: $portableExe" -ForegroundColor Green

    if ($WithMsi) {
        Invoke-Checked 'Building WiX v7 MSI Installer' {
            powershell -ExecutionPolicy Bypass -File (Join-Path $ProjectRoot 'installer\wix\build-msi.ps1')
        }
    }
}

if ($Target -eq 'dev' -or $Target -eq 'all') {
    $devName = "SynoraDesk-v$AppVersion-Dev.exe"
    Invoke-Checked "Building Dev ($devName)" {
        wails build -s -skipbindings -debug -o $devName
    }
    Write-Host "[+] Dev binary: $(Join-Path $binDir $devName)" -ForegroundColor Green
}

Write-Host "`n==========================================" -ForegroundColor Green
Write-Host ' [DONE] Build hoan tat!' -ForegroundColor Green
Write-Host '==========================================' -ForegroundColor Green
Get-ChildItem $binDir -File | Select-Object Name, @{Name='SizeMB';Expression={[math]::Round($_.Length / 1MB, 2)}}, LastWriteTime | Format-Table -AutoSize
