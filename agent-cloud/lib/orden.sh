# shellcheck shell=bash
# Lo que hace agent-cloud.sh. Se carga con `source`, nunca se ejecuta. El prompt nunca se evalúa:
# va a gh por la entrada estándar (y su primera línea, como valor de --title).
# Salidas: 1 fallo (ac_fallar), 2 uso incorrecto (ac_uso). La salida estándar es solo la URL del
# issue: todo lo demás va por la de errores.

# Rellenadas por ac_comprobar_proyecto y ac_comprobar_rama.
AC_RAIZ=""           # raíz del repositorio (o del worktree)
AC_REPO=""           # propietario/nombre en GitHub
AC_RAMA_DEFECTO=""   # rama por defecto en GitHub
AC_RAMA=""           # rama actual

ac_aviso() { printf 'agent-cloud.sh: aviso: %s\n' "$*" >&2; }
ac_fallar() {
    printf 'agent-cloud.sh: error: %s\n' "$*" >&2
    exit 1
}
ac_uso() {
    printf 'agent-cloud.sh: error: %s\nVer agent-cloud.sh --help\n' "$*" >&2
    exit 2
}

# Cierto si el texto no tiene más que blancos.
ac_en_blanco() { [[ $1 != *[![:space:]]* ]]; }

# ac_comprobar_peticion AGENTE MODELO PROMPT -- los mismos límites que lib/leer-peticion.sh, para no
# crear un issue que la ejecución va a rechazar.
ac_comprobar_peticion() {
    local agente=$1 modelo=$2 prompt=$3 recortado
    local LC_ALL=C

    [[ $agente == claude || $agente == opencode ]] ||
        ac_uso "el agente tiene que ser claude u opencode"

    recortado=${prompt//[$'\r\n\t ']/}
    if ac_en_blanco "$prompt" || [[ $recortado == "_Noresponse_" ]]; then
        ac_uso "falta el prompt"
    fi

    if [[ -z $modelo ]]; then
        [[ $agente == claude ]] || ac_uso "con opencode hay que decir el modelo: --model proveedor/modelo"
    elif [[ $agente == claude ]]; then
        [[ $modelo =~ ^[A-Za-z0-9][]A-Za-z0-9._:@[-]{0,99}$ ]] ||
            ac_uso "el modelo no es válido para claude: un nombre como sonnet u opus"
    else
        [[ ${#modelo} -le 100 && $modelo =~ ^[A-Za-z0-9][A-Za-z0-9._:-]*(/[A-Za-z0-9@][A-Za-z0-9._:@-]*)+$ ]] ||
            ac_uso "el modelo no es válido para opencode: tiene que ser proveedor/modelo"
    fi
}

# ac_slug_github URL -- escribe propietario/nombre si la URL es de github.com; si no, falla.
ac_slug_github() {
    local url=${1%/}
    local re='^((https?|git)://([^/@]+@)?github\.com(:[0-9]+)?/|ssh://([^/@]+@)?(ssh\.)?github\.com(:[0-9]+)?/|([^/@:]+@)?github\.com:/?)([A-Za-z0-9._-]+/[A-Za-z0-9._-]+)$'
    [[ ${url%.git} =~ $re ]] || return 1
    printf '%s' "${BASH_REMATCH[9]}"
}

# ac_gh_api RUTA JQ -- escribe la respuesta. Devuelve 4 si no existe (404); otro fallo de gh acaba aquí.
ac_gh_api() {
    local salida
    if ! salida=$(gh api "$1" --jq "$2" 2>&1); then
        [[ $salida == *"HTTP 404"* ]] && return 4
        ac_fallar "gh no ha podido consultar GitHub (¿has hecho 'gh auth login'?): $salida"
    fi
    printf '%s' "${salida//$'\r'/}"
}

ac_comprobar_proyecto() {
    local url

    command -v git >/dev/null 2>&1 || ac_fallar "no se encuentra git"
    command -v gh >/dev/null 2>&1 ||
        ac_fallar "no se encuentra gh, la orden de GitHub: instálala (https://cli.github.com) y lanza 'gh auth login'"

    AC_RAIZ=$(git rev-parse --show-toplevel 2>/dev/null) ||
        ac_fallar "esta carpeta no es de un repositorio de git"

    url=$(git remote get-url origin 2>/dev/null) ||
        ac_fallar "el repositorio no tiene 'origin': agent-cloud trabaja en GitHub"
    # La URL con los "insteadOf" aplicados y, si no, la escrita en la configuración.
    AC_REPO=$(ac_slug_github "$url") ||
        AC_REPO=$(ac_slug_github "$(git config --get remote.origin.url)") ||
        ac_fallar "'origin' no es de GitHub: agent-cloud solo funciona con github.com"

    AC_RAMA_DEFECTO=$(ac_gh_api "repos/$AC_REPO" .default_branch) || {
        (($? == 4)) && ac_fallar "GitHub no encuentra el repositorio $AC_REPO (mira 'gh auth status')"
        exit 1
    }
    # Sin "ref", GitHub lo busca en la rama por defecto, que es la que usan los issues.
    ac_gh_api "repos/$AC_REPO/contents/.github/workflows/agent-cloud.yml" .name >/dev/null || {
        (($? == 4)) &&
            ac_fallar "el proyecto no tiene .github/workflows/agent-cloud.yml en su rama por defecto ($AC_RAMA_DEFECTO): instálalo con 'agent-kit-install.sh --con-agent-cloud', commitéalo y súbelo a esa rama"
        exit 1
    }
}

ac_comprobar_rama() {
    local ref remoto="" sha nombre salida cambios q

    ref=$(git symbolic-ref --quiet HEAD) ||
        ac_fallar "no estás en ninguna rama (HEAD suelta). Cambia a una con 'git switch <rama>' o crea una aquí con 'git switch -c <rama>' y súbela con 'git push -u origin <rama>'"
    AC_RAMA=${ref#refs/heads/}
    printf -v q '%q' "$AC_RAMA"

    salida=$(git ls-remote origin "$ref") || ac_fallar "no se puede consultar origin"
    while IFS=$'\t' read -r sha nombre; do
        [[ $nombre == "$ref" ]] && remoto=$sha
    done <<<"$salida"
    [[ -n $remoto ]] ||
        ac_fallar "la rama $AC_RAMA no está en origin. Súbela con: git push -u origin $q"

    # Que origin vaya por delante no importa; que aquí haya commits que allí no están, sí.
    if ! git cat-file -e "$remoto^{commit}" 2>/dev/null; then
        git fetch --quiet --no-tags origin "$ref" ||
            ac_fallar "no se puede traer la rama $AC_RAMA de origin"
    fi
    git merge-base --is-ancestor HEAD "$remoto" 2>/dev/null ||
        ac_fallar "la rama $AC_RAMA tiene commits sin subir. Súbelos con: git push origin $q (si origin también ha avanzado, antes: git pull --rebase origin $q)"

    cambios=$(git status --porcelain) || ac_fallar "no se pueden mirar los cambios sin commitear"
    [[ -z $cambios ]] ||
        ac_aviso "hay cambios sin commitear: el agente no los verá"
}

# En la rama principal de desarrollo o en la rama por defecto se pide confirmación.
ac_confirmar_rama() {
    local principal="" config="$AC_RAIZ/agents.config.json" respuesta=""

    if [[ -f $config ]]; then
        principal=$(sed -n 's/.*"ramaPrincipalDesarrollo"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$config") ||
            ac_fallar "no se puede leer $config"
        principal=${principal%%$'\n'*}
    fi
    principal=${principal:-develop}

    [[ $AC_RAMA == "$principal" || $AC_RAMA == "$AC_RAMA_DEFECTO" ]] || return 0
    [[ -t 0 && -t 2 ]] ||
        ac_fallar "$AC_RAMA es la rama principal y sin terminal no se puede pedir confirmación. Lánzalo en una terminal o desde otra rama"
    printf 'El agente va a subir sus commits directamente a %s, la rama principal. ¿Seguir? [s/N] ' "$AC_RAMA" >&2
    read -r respuesta || respuesta=""
    case $respuesta in
        s | S | si | Si | SI | sí | Sí | SÍ) ;;
        *) ac_fallar "cancelado: no se ha creado el issue" ;;
    esac
}

# ac_titulo PROMPT -- la primera línea con texto, recortada a 80 caracteres.
ac_titulo() {
    local linea titulo=""
    local LC_ALL=C.UTF-8
    while IFS= read -r linea || [[ -n $linea ]]; do
        linea=${linea//[[:cntrl:]]/ }
        linea=${linea#"${linea%%[![:space:]]*}"}
        linea=${linea%"${linea##*[![:space:]]}"}
        if [[ -n $linea ]]; then
            titulo=$linea
            break
        fi
    done <<<"$1"
    if ((${#titulo} > 80)); then
        titulo="${titulo:0:79}…"
    fi
    printf '%s' "$titulo"
}

# ac_crear_issue AGENTE MODELO PROMPT -- el texto es el que deja el formulario
# (plantilla/.github/ISSUE_TEMPLATE/agent-cloud.yml); lo lee lib/leer-peticion.sh.
ac_crear_issue() {
    local titulo salida url
    titulo=$(ac_titulo "$3")

    salida=$(printf '### Rama\n\n%s\n\n### Agente\n\n%s\n\n### Modelo\n\n%s\n\n### Prompt\n\n%s\n' \
        "$AC_RAMA" "$1" "${2:-_No response_}" "$3" |
        gh issue create --repo "$AC_REPO" --title="$titulo" --label agent-cloud --body-file -) ||
        ac_fallar "gh no ha podido crear el issue. Si falta la etiqueta: gh label create agent-cloud --repo $AC_REPO"

    url=$(grep -o 'https://[^[:space:]]*/issues/[0-9]*' <<<"$salida" | tail -n 1) ||
        ac_fallar "gh no ha devuelto la URL del issue: mira los issues de $AC_REPO antes de repetir"
    printf '%s\n' "$url"
}
