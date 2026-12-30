# shellcheck shell=bash
# Lo que hace agent-cloud.sh. Se carga con `source`, nunca se ejecuta. El prompt nunca se evalúa:
# va a gh por la entrada estándar (y su primera línea, como valor de --title).
# Salidas: 1 fallo (ac_fallar), 2 uso incorrecto (ac_uso). La salida estándar es solo la URL del
# issue: todo lo demás va por la de errores.

# shellcheck source-path=SCRIPTDIR
# shellcheck source=slug.sh
source "$(dirname "${BASH_SOURCE[0]}")/slug.sh"

# Rellenadas por ac_comprobar_proyecto y ac_comprobar_rama.
AC_RAIZ=""           # raíz del repositorio (o del worktree)
AC_REPO=""           # propietario/nombre en GitHub
AC_RAMA_DEFECTO=""   # rama por defecto en GitHub
AC_RAMA=""           # rama actual
AC_SHA=""            # commit de esa rama en origin
AC_ISSUE=""          # número del issue de la rama; vacío en la rama principal

# Mientras se crea un trabajo nuevo, lo que ya está hecho y cómo seguir o deshacerlo. Se escribe al
# salir, también con Ctrl+C, si no se ha llegado al final.
AC_QUEDA=""
trap '[[ -z $AC_QUEDA ]] || printf "agent-cloud.sh: %s\n" "$AC_QUEDA" >&2' EXIT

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
    local url compartido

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
    compartido=$(ac_gh_api "repos/$AC_REPO/contents/.github/workflows/agent-cloud.yml" \
        '.content | gsub("\n"; "") | @base64d | test("(^|\n)  workflow_call:")') || {
        (($? == 4)) &&
            ac_fallar "el proyecto no tiene .github/workflows/agent-cloud.yml en su rama por defecto ($AC_RAMA_DEFECTO): instálalo con 'agent-kit-install.sh --con-agent-cloud', commitéalo y súbelo a esa rama"
        exit 1
    }
    # El propio agent-kit tiene ahí el workflow compartido, que no arranca con un issue.
    [[ $compartido == false ]] ||
        ac_fallar "el .github/workflows/agent-cloud.yml de $AC_REPO es el que llaman los demás proyectos y no arranca con sus issues"
}

# Solo se lanza desde la rama principal (hará falta un issue y su rama) o desde la rama de un issue.
ac_comprobar_rama() {
    local ref principal="" config="$AC_RAIZ/agents.config.json"

    ref=$(git symbolic-ref --quiet HEAD) ||
        ac_fallar "no estás en ninguna rama (HEAD suelta). Cambia con 'git switch <rama>' a la principal o a la de un issue"
    AC_RAMA=${ref#refs/heads/}

    if [[ -f $config ]]; then
        principal=$(sed -n 's/.*"ramaPrincipalDesarrollo"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$config") ||
            ac_fallar "no se puede leer $config"
        principal=${principal%%$'\n'*}
    fi
    principal=${principal:-$AC_RAMA_DEFECTO}
    if [[ $AC_RAMA == "$principal" ]]; then
        AC_ISSUE=""
    elif [[ $AC_RAMA =~ ^issue_([1-9][0-9]*)_. ]]; then
        AC_ISSUE=${BASH_REMATCH[1]}
    else
        ac_fallar "$AC_RAMA no es la rama principal ni la de un issue. Lánzalo desde $principal, que crea el issue y su rama, o desde una rama issue_<número>_<título>"
    fi
}

# Todo commiteado y subido: el agente solo ve lo que hay en GitHub.
ac_comprobar_subido() {
    local ref=refs/heads/$AC_RAMA remoto="" sha nombre salida cambios q
    printf -v q '%q' "$AC_RAMA"

    cambios=$(git status --porcelain --untracked-files=normal) ||
        ac_fallar "no se pueden mirar los cambios sin commitear"
    [[ -z $cambios ]] ||
        ac_fallar "hay cambios sin commitear, y el agente no los vería. Commitéalos y súbelos antes:"$'\n'"$(head -n 10 <<<"$cambios")"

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
    AC_SHA=$remoto
}

# ac_titulo PROMPT -- la primera línea con texto, recortada a 80 caracteres. Si aplica un plan, el nombre
# de su carpeta: de este título salen el de la rama y el del commit final.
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
    if [[ $titulo =~ ^/do-plan-aplicar[[:space:]].*/[0-9]{8}-[0-9]{6}-[0-9]+-([^/]+)/[^/]+\.md ]]; then
        titulo=${BASH_REMATCH[1]//-/ }
        titulo=${titulo^}
    fi
    if ((${#titulo} > 80)); then
        titulo="${titulo:0:79}…"
    fi
    printf '%s' "$titulo"
}

# ac_quitar_peticion CUERPO -- escribe el texto del issue sin su petición, si la tiene. Es la de las
# últimas marcas con el mismo identificador, aunque alguien haya escrito algo detrás.
ac_quitar_peticion() {
    local LC_ALL=C
    local lineas i j k id resto=""
    mapfile -t lineas <<<"$1"

    for ((i = ${#lineas[@]} - 1; i > 0; i--)); do
        [[ ${lineas[i]%$'\r'} =~ ^'<!-- agent-cloud:fin '([0-9a-f]{16})' -->'$ ]] || continue
        id=${BASH_REMATCH[1]}
        for ((j = i - 1; j >= 0; j--)); do
            [[ ${lineas[j]%$'\r'} == "<!-- agent-cloud:inicio $id -->" ]] || continue
            for ((k = 0; k < ${#lineas[@]}; k++)); do
                ((k >= j && k <= i)) || resto+=${lineas[k]}$'\n'
            done
            printf '%s' "$resto"
            return 0
        done
    done
    printf '%s' "$1"
}

# ac_cuerpo CUERPO AGENTE MODELO PROMPT -- escribe el texto del issue con la petición al final, en lugar
# de la que tuviera. Los campos son los del formulario (plantilla/.github/ISSUE_TEMPLATE/agent-cloud.yml)
# y van entre dos comentarios HTML con un mismo identificador, que no está en ningún otro sitio del
# texto: así lib/leer-peticion.sh sabe cuáles son las marcas buenas, digan lo que digan el prompt y el
# resto del issue.
ac_cuerpo() {
    local cuerpo id
    cuerpo=$(ac_quitar_peticion "$1")
    while [[ $cuerpo == *[$'\r\n'] ]]; do
        cuerpo=${cuerpo%?}
    done
    while :; do
        printf -v id '%04x%04x%04x%04x' "$RANDOM" "$RANDOM" "$RANDOM" "$RANDOM"
        [[ $cuerpo$4 == *"$id"* ]] || break
    done
    printf '%s' "${cuerpo:+$cuerpo$'\n\n'}"
    printf '<!-- agent-cloud:inicio %s -->\n\n' "$id"
    printf '### Rama\n\n%s\n\n### Agente\n\n%s\n\n### Modelo\n\n%s\n\n### Prompt\n\n%s\n\n' \
        "$AC_RAMA" "$2" "${3:-_No response_}" "$4"
    printf '<!-- agent-cloud:fin %s -->\n' "$id"
}

# ac_lanzar AGENTE MODELO PROMPT -- pone la petición en el issue y, al final, la etiqueta, que es lo que
# arranca el trabajo.
ac_lanzar() {
    local ruta datos estado es_pr etiquetado autor url cuerpo salida permiso

    [[ -n $AC_ISSUE ]] || ac_crear_trabajo "$3"
    ruta="repos/$AC_REPO/issues/$AC_ISSUE"

    datos=$(ac_gh_api "$ruta" '[.state, .pull_request != null,
        any(.labels[]; .name | ascii_downcase == "agent-cloud"), .user.login, .html_url] | map(tostring) | join(" ")') || {
        (($? == 4)) && ac_fallar "el issue #$AC_ISSUE de la rama $AC_RAMA no existe en $AC_REPO"
        exit 1
    }
    read -r estado es_pr etiquetado autor url <<<"$datos"
    [[ $es_pr == false ]] || ac_fallar "el #$AC_ISSUE de la rama $AC_RAMA es un pull request, no un issue"
    [[ $estado == open ]] ||
        ac_fallar "el issue #$AC_ISSUE está cerrado: $url. Reábrelo o lánzalo desde la rama principal"
    # Lo mismo que lib/comprobar-permiso.sh: el autor puede cambiar el texto del issue, y con él la petición.
    permiso=$(ac_gh_api "repos/$AC_REPO/collaborators/$autor/permission" .permission) || {
        (($? == 4)) || exit 1
    }
    [[ $permiso == write || $permiso == admin ]] ||
        ac_fallar "el autor del issue #$AC_ISSUE ($autor) no tiene permiso de escritura en $AC_REPO, y GitHub rechazaría la petición: $url. Lánzalo desde la rama principal, que crea otro issue"

    cuerpo=$(gh api "$ruta" --jq '.body // ""') || ac_fallar "gh no ha podido leer el issue #$AC_ISSUE"
    ac_cuerpo "$cuerpo" "$@" | gh api --method PATCH "$ruta" --silent -F body=@- ||
        ac_fallar "gh no ha podido poner la petición en $url: no se ha lanzado nada"

    # Solo arranca al ponerla, así que si ya la tenía hay que quitarla.
    if [[ $etiquetado == true ]]; then
        ac_aviso "el issue ya se había lanzado antes: si aquel trabajo no ha acabado, este espera a que acabe"
        salida=$(gh api --method DELETE "$ruta/labels/agent-cloud" --silent 2>&1) ||
            [[ $salida == *"HTTP 404"* ]] ||
            ac_fallar "gh no ha podido quitar la etiqueta agent-cloud de $url, y sin eso no se lanza: $salida"
    fi
    gh api --method POST "$ruta/labels" --silent -f 'labels[]=agent-cloud' ||
        ac_fallar "gh no ha podido poner la etiqueta agent-cloud. La petición ya está en $url: ponle la etiqueta para lanzarla"

    AC_QUEDA=""
    printf '%s\n' "$url"
}

# ac_crear_trabajo PROMPT -- crea el issue, sin etiqueta, y su rama en origin, desde la principal. No
# cambia de rama ni crea nada en local. Deja en AC_ISSUE y AC_RAMA los nuevos.
ac_crear_trabajo() {
    local titulo principal=$AC_RAMA salida url

    titulo=$(ac_titulo "$1")
    # shellcheck disable=SC2016 # Las comillas invertidas son de Markdown.
    salida=$(printf 'Trabajo pedido con `agent-cloud.sh` desde `%s`.\n' "$principal" |
        gh issue create --repo "$AC_REPO" --title="$titulo" --body-file -) ||
        ac_fallar "gh no ha podido crear el issue"
    url=$(grep -o 'https://[^[:space:]]*/issues/[0-9]*' <<<"$salida" | tail -n 1) ||
        ac_fallar "gh no ha devuelto la URL del issue: mira los issues de $AC_REPO antes de repetir"
    AC_ISSUE=${url##*/}
    AC_RAMA=issue_${AC_ISSUE}_$(ac_slug "$titulo")
    AC_QUEDA="ha quedado creado el issue $url, sin lanzar. Ciérralo con 'gh issue close $AC_ISSUE --repo $AC_REPO' antes de repetir la orden"

    # El valor vacío de --force-with-lease exige que la rama no exista.
    git push --quiet --force-with-lease="refs/heads/$AC_RAMA:" origin "$AC_SHA:refs/heads/$AC_RAMA" >&2 ||
        ac_fallar "no se ha podido crear en origin la rama $AC_RAMA"
    AC_QUEDA="han quedado creados el issue $url y la rama $AC_RAMA en origin, sin lanzar.
  Para seguir: 'git fetch origin', 'git switch $AC_RAMA' y repite la orden allí.
  Para borrarlos: 'gh issue close $AC_ISSUE --repo $AC_REPO' y 'git push origin --delete $AC_RAMA'"
}
