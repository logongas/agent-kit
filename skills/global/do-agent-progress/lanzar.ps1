# Abre agent-progress en una ventana de terminal nueva.
# Uso: lanzar.ps1 [--herdr] <tareas.md> [argumentos de la app]
#   Sin --herdr: ventana nueva; si el agente está en herdr, vigila su panel.
#   --herdr:     panel de herdr debajo del agente, sin aviso (herdr ya lo da) y sin cambiar el foco.
#   Los argumentos restantes se pasan a la app tal cual (--refresco 2, por ejemplo).
# No cierra los que se hubieran abierto antes.
#
# El equivalente en bash para Linux es lanzar.sh, de esta misma carpeta. Este llama
# al lanzador de Windows de la app: agent-progress/bin/agent-progress.ps1.

$ErrorActionPreference = "Stop"

function error([string]$mensaje) {
    [Console]::Error.WriteLine($mensaje)
    exit 1
}

# Ejecuta un programa y dice si ha acabado bien. Con -silencio no enseña su salida.
# (Windows PowerShell 5.1 no pasa argumentos vacíos a los programas nativos: por eso
# se prueba con "-c", "pass" y no con "-c", "".)
function ejecuta([string]$programa, [string[]]$argumentos, [switch]$silencio) {
    $anterior = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        if ($silencio) { & $programa @argumentos *> $null }
        else { & $programa @argumentos 2>&1 | Out-Host }
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $anterior
    }
}

# Dice si el python de ese nombre arranca de verdad (así se evita el falso python3 de la
# Microsoft Store, que existe pero no ejecuta nada).
function arranca([string]$p) {
    if (-not (Get-Command $p -ErrorAction SilentlyContinue)) { return $false }
    return (ejecuta $p @("-c", "pass") -silencio)
}

if ($args.Count -gt 0 -and $args[0] -eq "--herdr") {
    $en_herdr = $true
    $resto = @()
    if ($args.Count -gt 1) { $resto = @($args[1..($args.Count - 1)]) }
} else {
    $en_herdr = $false
    $resto = @($args)
}
if ($resto.Count -lt 1 -or -not (Test-Path $resto[0] -PathType Leaf)) {
    error "Uso: lanzar.ps1 [--herdr] <tareas.md> [argumentos de la app] (no existe: $($resto[0]))"
}
$fichero = (Resolve-Path $resto[0]).Path
$extra = @()
if ($resto.Count -gt 1) { $extra = @($resto[1..($resto.Count - 1)]) }

# La app vive en este skill (la carpeta real, por si este script se llama por un enlace).
$skill = $PSScriptRoot
$destino = @((Get-Item $PSScriptRoot).Target)[0]
if ($destino) {
    if ([IO.Path]::IsPathRooted($destino)) { $skill = $destino }
    else { $skill = Join-Path (Split-Path -Parent $PSScriptRoot) $destino }
}
$app = Join-Path $skill "agent-progress\bin\agent-progress.ps1"
if (-not (Test-Path $app)) { error "No está la app de agent-progress: $app" }
$a_mano = "En una terminal: & `"$app`" `"$fichero`" $($extra -join ' ')".TrimEnd()

# Rich: la app lo necesita. Se usa el python del lanzador de la app (el venv si existe; si no, el
# primero de python3, python o py que arranque). Si no puede importar rich, se crea el venv.
$datos = if ($env:XDG_DATA_HOME) { Join-Path $env:XDG_DATA_HOME "agent-progress" }
         else { Join-Path $HOME ".local\share\agent-progress" }
$venv = Join-Path $datos "venv"
$python_venv = Join-Path $venv "Scripts\python.exe"
$python_sistema = $null
foreach ($p in "python3", "python", "py") {
    if (arranca $p) { $python_sistema = $p; break }
}
$python = if (Test-Path $python_venv) { $python_venv } else { $python_sistema }
if (-not $python) {
    error "Falta python (se ha probado python3, python y py). Instálalo y vuelve a lanzar esto. $a_mano"
}
if (-not (ejecuta $python @("-c", "import rich") -silencio)) {
    "Preparando Rich para agent-progress (solo la primera vez): $venv"
    # Para crear el venv no se usa el python del propio venv, que se borra al recrearlo.
    $base = if ($python_sistema) { $python_sistema } else { $python }
    $requisitos = Join-Path $skill "agent-progress\requirements.txt"
    $listo = (ejecuta $base @("-m", "venv", "--clear", $venv) -silencio) -and
        (ejecuta $python_venv @("-m", "pip", "install", "--quiet", "--disable-pip-version-check", "-r", $requisitos))
    if (-not $listo) {
        Remove-Item -Recurse -Force $venv -ErrorAction SilentlyContinue
        error "No he podido preparar Rich para agent-progress: falta red (para instalar rich) o falta el módulo venv. $a_mano"
    }
}

if ($en_herdr) {
    if (-not (Get-Command herdr -ErrorAction SilentlyContinue) -or -not $env:HERDR_PANE_ID) {
        error "Este agente no está en herdr. $a_mano"
    }
    $carpeta = Split-Path -Parent $fichero
    $bruto = herdr pane split $env:HERDR_PANE_ID --direction down --ratio 0.7 --cwd $carpeta --no-focus
    if ($LASTEXITCODE -ne 0) { error "No se pudo dividir el panel de herdr: $bruto" }
    $panel = ($bruto | ConvertFrom-Json).result.pane.pane_id
    herdr pane rename $panel agent-progress | Out-Null
    $cita = (@($app, $fichero) + $extra | ForEach-Object { "`"$_`"" }) -join " "
    herdr pane run $panel ("powershell -NoProfile -ExecutionPolicy Bypass -File " + $cita) | Out-Null
    herdr pane wait-output $panel --match 'q para salir' --timeout 10000 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        herdr pane read $panel
        error "agent-progress no ha arrancado en el panel $panel"
    }
    "agent-progress abierto en el panel $panel de herdr: $fichero"
    exit 0
}

# La ventana nueva hereda este entorno (en Windows es un proceso hijo), pero el
# panel se le pasa en la orden igual que en Linux: así no depende del entorno.
$orden = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$app`"")
$vigila = ""
if ($env:HERDR_PANE_ID) {
    $orden += @("--panel", $env:HERDR_PANE_ID)
    $vigila = ", vigilando a $env:HERDR_PANE_ID"
}
$orden += "`"$fichero`""
$orden += $extra

function procesos {
    @(Get-CimInstance Win32_Process |
        Where-Object { $_.CommandLine -like "*progreso.py*" } |
        Select-Object -ExpandProperty ProcessId | Sort-Object)
}
$antes = @(procesos)
# Con Windows Terminal como terminal por defecto (lo normal en Windows 11), lanzar
# powershell a pelo no abre una ventana: la sesión se queda escondida, enganchada
# a la ventana de WT que ya estuviera abierta y sin pestaña a la vista. wt -w new
# abre una ventana nueva de verdad, separada, que es lo que se le pide.
if (Get-Command wt.exe -ErrorAction SilentlyContinue) {
    Start-Process wt.exe -ArgumentList (@("-w", "new", "new-tab", "--title", "agent-progress", "powershell") + $orden) | Out-Null
} else {
    Start-Process powershell -ArgumentList $orden | Out-Null
}

# Ha arrancado si aparece un proceso nuevo y sigue vivo un momento después.
$nuevo = $null
foreach ($i in 1..10) {
    Start-Sleep -Milliseconds 500
    $nuevo = @(Compare-Object $antes @(procesos) |
        Where-Object SideIndicator -eq "=>" |
        Select-Object -First 1 -ExpandProperty InputObject)
    if ($nuevo) { break }
}
Start-Sleep -Seconds 1
if (-not $nuevo -or -not (Get-Process -Id $nuevo -ErrorAction SilentlyContinue)) {
    error "agent-progress no ha arrancado en la ventana nueva. $a_mano"
}
"agent-progress abierto en una ventana nueva${vigila}: $fichero"
