# Lanzador de agent-kit-install.py: busca un python que arranque y le pasa los argumentos.
# Uso: agent-kit-install.ps1 [opciones del instalador]
# El equivalente en bash para Linux es agent-kit-install.sh, de esta misma carpeta.

$ErrorActionPreference = "Stop"

function error([string]$mensaje) {
    [Console]::Error.WriteLine($mensaje)
    exit 1
}

# Dice si el python de ese nombre arranca de verdad (así se evita el falso python3 de la
# Microsoft Store, que existe pero no ejecuta nada). Windows PowerShell 5.1 no pasa
# argumentos vacíos a los programas nativos: por eso se prueba con "-c", "pass".
function arranca([string]$p) {
    if (-not (Get-Command $p -ErrorAction SilentlyContinue)) { return $false }
    $anterior = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $p -c "pass" *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $anterior
    }
}

$python = $null
foreach ($p in "python3", "python", "py") {
    if (arranca $p) { $python = $p; break }
}
if (-not $python) { error "Falta python 3.8 o posterior (se ha probado python3, python y py)" }

# El instalador está junto al fichero real de este script (por si se llama por un enlace).
$carpeta = $PSScriptRoot
$destino = @((Get-Item $PSCommandPath).Target)[0]
if ($destino) {
    if (-not [IO.Path]::IsPathRooted($destino)) { $destino = Join-Path $PSScriptRoot $destino }
    $carpeta = Split-Path -Parent $destino
}
$instalador = Join-Path $carpeta "agent-kit-install.py"

# Windows PowerShell 5.1 se come los argumentos vacíos (--grupos ""): se pasan como "" literal.
# PowerShell 7.3+ ya los pasa bien (existe $PSNativeCommandArgumentPassing).
$argumentos = @($args)
if (-not (Test-Path variable:PSNativeCommandArgumentPassing)) {
    $argumentos = @($args | ForEach-Object { if ($_ -eq "") { '""' } else { $_ } })
}

$ErrorActionPreference = "Continue"
& $python $instalador @argumentos
exit $LASTEXITCODE
