# agent-progress — barras de progreso de las tareas de un plan, en la terminal.
#
# El equivalente en bash de esta misma carpeta es agent-progress.
#
# No hace falta instalarlo: la app es la carpeta padre de la de este script (la del skill
# do-agent-progress del kit). Si hay un entorno en ~/.local/share/agent-progress/venv (lo crea
# lanzar.ps1 con Rich; en Windows, el python de un venv está en venv\Scripts) se usa su Python;
# si no, el primero de python3, python o py que arranque.
#
#   agent-progress [--refresco SEGUNDOS] [--panel <panel de herdr del agente>] <plan>/tareas.md

function error([string]$mensaje) {
    [Console]::Error.WriteLine("agent-progress: $mensaje")
    pausa_si_fallo
    exit 1
}

# Si algo falla, que la ventana no se cierre sola: así el error se puede leer.
# (En herdr el panel se queda abierto igualmente, así que ahí no molesta.)
function pausa_si_fallo {
    if (-not [Console]::IsInputRedirected) {
        [Console]::Error.WriteLine("Pulsa Intro para cerrar.")
        [Console]::ReadLine() | Out-Null
    }
}

# Dice si el python de ese nombre arranca de verdad (así se evita el falso python3 de la
# Microsoft Store, que existe pero no ejecuta nada).
function arranca([string]$p) {
    if (-not (Get-Command $p -ErrorAction SilentlyContinue)) { return $false }
    try {
        & $p -c "pass" *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

$app = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$datos = if ($env:XDG_DATA_HOME) { Join-Path $env:XDG_DATA_HOME "agent-progress" }
         else { Join-Path $HOME ".local\share\agent-progress" }
$python = Join-Path $datos "venv\Scripts\python.exe"

if (-not (Test-Path $python)) {
    $python = $null
    foreach ($p in "python3", "python", "py") {
        if (arranca $p) { $python = $p; break }
    }
    if (-not $python) { error "falta python (se ha probado python3, python y py)." }
}
if (-not (Test-Path (Join-Path $app "progreso.py"))) {
    error "no está la app ($(Join-Path $app 'progreso.py'))."
}

& $python -B (Join-Path $app "progreso.py") @args
$codigo = $LASTEXITCODE
if ($codigo -ne 0) { pausa_si_fallo }
exit $codigo
