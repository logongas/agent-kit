#!/usr/bin/env bash
# agent-kit-install.sh — instala el agent-kit con enlaces simbólicos.
#
# El kit tiene dos tipos de elementos, repartidos en grupos (global, java,
# angular…) con el mismo nombre en las dos carpetas:
#   - skills/<grupo>/<skill>/SKILL.md  → se enlaza la carpeta en .claude/skills
#   - agents/<grupo>/<agente>.md        → se enlaza el fichero en .claude/agents
#     (AGENTS.md no es un agente: es la documentación de la carpeta)
#   - <grupo>/<nombre>.instalar.sh (opcional) → lo que hay que instalar en el
#     ordenador para que funcione el skill o agente <nombre> (ver requisitos())
# Un grupo puede estar solo en una de las dos carpetas; si está en las dos,
# se pregunta una sola vez y se instalan sus skills y sus agentes.
#
# 1. Siempre: enlaza el grupo global en ~/.claude/skills y ~/.claude/agents
#    (y quita los enlaces del kit que ya no existen).
# 2. En la carpeta desde la que se lanza (si no es $HOME ni el propio kit,
#    donde avisa de que solo instala los globales): pregunta si instala
#    los de proyecto y, si sí, qué grupos (java, angular…) enlazar en
#    ./.claude/skills y ./.claude/agents.
# 3. Si el proyecto no tiene agents.config.json (configuración que leen los skills),
#    pregunta sus valores y lo crea.
# 4. Si hay agents.config.json, crea las carpetas de la wiki (con un index.md
#    inicial) y de los planes que digan si no existen.
# Además, siempre: baja el Engine de la Software Factory (la última release de GitHub, si no
# la tiene ya) y enlaza su lanzador en ~/.local/bin (ver instalar_software_factory()), y lo
# mismo con la app de human-markdown (ver instalar_human_markdown()). La de agent-progress se
# copia desde el propio kit (ver instalar_agent_progress()).
#
# Solo toca enlaces que apuntan al kit: una carpeta o fichero real o un enlace
# a otro sitio con el mismo nombre se respeta y se avisa.

set -euo pipefail

KIT="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"
TIPOS=(skills agents)   # carpeta del kit = carpeta dentro de .claude
MARCA_INI="# >>> agent-kit (lo gestiona agent-kit-install.sh, no editar) >>>"
MARCA_FIN="# <<< agent-kit <<<"

uso() {
    cat <<EOF
Uso: agent-kit-install.sh [opciones]

Sin opciones pregunta qué grupos instalar en el proyecto de la carpeta actual.

  --grupos java,angular
                     Grupos a dejar instalados en el proyecto, sin preguntar
                     (--grupos "" quita todos). Disponibles: $(grupos_disponibles | tr '\n' ' ')
  --no-config        No crear agents.config.json si no existe
  --solo-global      Solo actualizar ~/.claude/skills y ~/.claude/agents (y la Software Factory,
                     human-markdown y agent-progress)
  --sin-factory      No instalar ni actualizar la Software Factory
  --sin-human-markdown
                     No instalar ni actualizar la app de human-markdown
  --sin-agent-progress
                     No instalar ni actualizar la app de agent-progress
  -h, --help         Esta ayuda
EOF
}

info() { printf '%s\n' "$*"; }
aviso() { printf '⚠ %s\n' "$*" >&2; }

# Grupos de skills/ y de agents/, sin repetir y sin global
grupos_disponibles() {
    local t d
    for t in "${TIPOS[@]}"; do
        for d in "$KIT/$t"/*/; do
            [ -d "$d" ] && basename "$d"
        done
    done | grep -vx global | sort -u
    return 0
}

existe_grupo() {
    local t
    for t in "${TIPOS[@]}"; do [ -d "$KIT/$t/$1" ] && return 0; done
    return 1
}

# Elementos del tipo $1 (skills o agents) del grupo $2, uno por línea
elementos() {
    local e
    case "$1" in
        skills)
            for e in "$KIT/skills/$2"/*/; do
                [ -f "$e/SKILL.md" ] && printf '%s\n' "${e%/}"
            done ;;
        agents)
            for e in "$KIT/agents/$2"/*.md; do
                [ -f "$e" ] && [ "$(basename "$e")" != AGENTS.md ] && printf '%s\n' "$e"
            done ;;
    esac
    return 0
}

# "3 skills, 2 agentes" del grupo $1 (sin la parte que no tenga)
resumen_grupo() {
    local ns na r=""
    ns="$(elementos skills "$1" | wc -l)"
    na="$(elementos agents "$1" | wc -l)"
    [ "$ns" -gt 0 ] && r="$ns skills"
    [ "$na" -gt 0 ] && r="${r:+$r, }$na agentes"
    printf '%s' "${r:-vacío}"
}

# Enlaza el skill o agente $1 dentro de la carpeta $2. Devuelve 1 si no lo pudo enlazar.
enlazar() {
    local origen="$1" dest actual
    dest="$2/$(basename "$1")"
    if [ -L "$dest" ]; then
        actual="$(readlink "$dest")"
        [ "$actual" = "$origen" ] && return 0
        case "$actual" in
            "$KIT"/*) ln -sfn "$origen" "$dest"; info "  ~ $(basename "$origen") (ahora desde ${origen#"$KIT"/})" ;;
            *) aviso "$dest es un enlace a $actual: no lo toco"; return 1 ;;
        esac
    elif [ -e "$dest" ]; then
        aviso "$dest existe y no es un enlace (¿una copia antigua?): no lo toco. Bórralo a mano si quieres usar el del kit"
        return 1
    else
        ln -s "$origen" "$dest"
        info "  + $(basename "$origen")"
    fi
}

# Quita de la carpeta $1 los enlaces a $3 (una carpeta del kit) que no estén en la lista $2.
limpiar() {
    local dir="$1" queridos="$2" base="$3" l destino
    [ -d "$dir" ] || return 0
    for l in "$dir"/*; do
        [ -L "$l" ] || continue
        destino="$(readlink "$l")"
        case "$destino" in "$base"/*) ;; *) continue ;; esac
        if ! grep -Fxq -- "$destino" <<<"$queridos"; then
            rm "$l"
            info "  - $(basename "$l")"
        fi
    done
}

# Si el skill o agente $1 necesita algo instalado en el ordenador, lo dice un
# script al lado con su nombre y .instalar.sh (skills/global/playwright-cli.instalar.sh,
# agents/<grupo>/<agente>.instalar.sh). Se lanza cada vez: tiene que comprobar
# si ya está y no hacer nada en ese caso. Si falla, se avisa y se sigue.
# Varios pueden compartir el mismo script con enlaces a él: se lanza una sola vez.
REQUISITOS_LANZADOS=""
requisitos() {
    local req="${1%.md}.instalar.sh" real
    [ -f "$req" ] || return 0
    real="$(readlink -f "$req")"
    grep -Fxq -- "$real" <<<"$REQUISITOS_LANZADOS" && return 0
    REQUISITOS_LANZADOS+="$real"$'\n'
    bash "$real" || aviso "Falló ${req#"$KIT"/}: $(basename "${1%.md}") puede no funcionar hasta que lo instales a mano"
}

# Deja en la carpeta $2 los enlaces a los elementos del tipo $1 de los grupos $3
# (uno por línea) y quita los demás enlaces del kit de ese tipo.
instalar() {
    local tipo="$1" dest="$2" grupos="$3" g e n queridos="" nombres=""
    while IFS= read -r g; do
        [ -n "$g" ] || continue
        while IFS= read -r e; do
            [ -n "$e" ] || continue
            n="$(basename "$e")"
            if grep -Fxq -- "$n" <<<"$nombres"; then aviso "'$n' está en dos grupos de $tipo: se queda el primero"; continue; fi
            [ "$g" != global ] && [ -e "$KIT/$tipo/global/$n" ] && aviso "'$n' es también global: sobra uno de los dos"
            mkdir -p "$dest"
            enlazar "$e" "$dest" || continue
            queridos+="$e"$'\n'; nombres+="$n"$'\n'
            requisitos "$e"
        done < <(elementos "$tipo" "$g")
    done <<<"$grupos"
    limpiar "$dest" "$queridos" "$KIT/$tipo"
}

interactivo() { [ -t 0 ] && [ -t 1 ]; }

preguntar_valor() { # $1 pregunta, $2 valor por defecto. Escribe la respuesta en stdout
    local r
    if command -v whiptail >/dev/null; then
        r="$(whiptail --title agent-kit --inputbox "$1" 10 70 "$2" 3>&1 1>&2 2>&3)" || return 1
    else
        read -r -p "$1 [$2] " r </dev/tty 2>/dev/tty || { echo >/dev/tty; return 1; }
    fi
    printf '%s\n' "${r:-$2}"
}

preguntar_si() { # $1 pregunta, $2 valor por defecto (si|no)
    local r
    if command -v whiptail >/dev/null; then
        if [ "$2" = si ]; then whiptail --title agent-kit --yesno "$1" 10 70
        else whiptail --title agent-kit --defaultno --yesno "$1" 10 70; fi
        return
    fi
    read -r -p "$1 [$([ "$2" = si ] && echo S/n || echo s/N)] " r
    r="${r:-$2}"
    [[ "$r" =~ ^[sSyY] ]]
}

# ---------- Software Factory ----------

# Deja instalada la Software Factory:
#   - el Engine (binario) de la última release de GitHub, en ~/.local/share/software-factory/engine,
#     solo si no es ya la versión instalada (se mira con una petición, sin bajar nada);
#   - su lanzador (software-factory/bin/software-factory del kit) enlazado en ~/.local/bin.
# Si no hay red o falla algo, avisa y sigue.
RELEASES="https://github.com/logongas/agent-kit/releases"

instalar_software_factory() {
    local datos="${XDG_DATA_HOME:-$HOME/.local/share}/software-factory"
    local bin_dir="$HOME/.local/bin" lanzador="$KIT/software-factory/bin/software-factory"
    local ultima instalada="" tmp

    if [ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]; then
        aviso "Software Factory: solo hay Engine para Linux x86-64: no se instala"
        return 0
    fi
    info "Software Factory"

    # El Engine
    ultima="$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$RELEASES/latest" 2>/dev/null | sed 's|.*/||')" || ultima=""
    [[ "$ultima" =~ ^v[0-9] ]] || ultima=""
    [ ! -f "$datos/engine.version" ] || instalada="$(cat "$datos/engine.version")"
    if [ -z "$ultima" ]; then
        if [ -x "$datos/engine" ]; then aviso "  no se pudo mirar la última versión del Engine (sin red): sigue la $instalada"
        else aviso "  no se pudo bajar el Engine (sin red). Vuelve a lanzar agent-kit-install.sh --solo-global"; fi
    elif [ ! -x "$datos/engine" ] || [ "$instalada" != "$ultima" ]; then
        tmp="$(mktemp -d)"
        if curl -fsSL "$RELEASES/download/$ultima/software-factory_linux_amd64.tar.gz" | tar xz -C "$tmp" software-factory 2>/dev/null; then
            mkdir -p "$datos"
            mv -f "$tmp/software-factory" "$datos/engine"   # mv (rename): vale aunque el Engine esté en marcha
            printf '%s\n' "$ultima" > "$datos/engine.version"
            info "  + Engine $ultima en $datos/engine"
        else
            aviso "  no se pudo bajar el Engine $ultima de $RELEASES"
        fi
        rm -rf "$tmp"
    else
        info "  Engine $instalada (ya es la última)"
    fi

    # El lanzador
    if [ "$(readlink -f "$bin_dir/software-factory" 2>/dev/null)" = "$lanzador" ]; then
        :
    elif [ -e "$bin_dir/software-factory" ] && [ ! -L "$bin_dir/software-factory" ]; then
        aviso "  $bin_dir/software-factory existe y no es un enlace (¿el binario de una instalación antigua?): bórralo y vuelve a lanzar esto"
    else
        mkdir -p "$bin_dir"
        ln -sfn "$lanzador" "$bin_dir/software-factory"
        info "  + software-factory enlazado en $bin_dir"
    fi

    # Lo que tiene que tener el ordenador (solo avisa)
    local v
    { [ -r /dev/kvm ] && [ -w /dev/kvm ]; } || aviso "  /dev/kvm no accesible: sudo usermod -aG kvm \$USER y vuelve a iniciar sesión"
    command -v docker >/dev/null || aviso "  falta Docker Engine (y sbx): curl -fsSL https://get.docker.com | sudo SBX=1 sh"
    command -v sbx >/dev/null || aviso "  falta sbx: curl -fsSL https://get.docker.com | sudo SBX=1 sh"
    if command -v git >/dev/null; then
        v="$(git --version | sed -n 's/[^0-9]*\([0-9]*\.[0-9]*\).*/\1/p')"
        [ "$(printf '%s\n2.38\n' "$v" | sort -V | head -n1)" = "2.38" ] || aviso "  git $v: hace falta la 2.38 o posterior"
    fi
    [ "$(id -u)" != 0 ] || aviso "  eres root: la Software Factory tiene que usarla un usuario normal"
    { [ -d /run/lock ] && [ -w /run/lock ]; } || aviso "  /run/lock no es escribible por tu usuario"
    if command -v sbx >/dev/null && ! sbx secret ls -g 2>/dev/null | grep -qw anthropic; then
        aviso "  sbx no tiene el login de Claude (ver software-factory/README.md, «El login de Claude en sbx»)"
    fi
}

# ---------- human-markdown ----------

# Deja instalado human-markdown (la app del skill global human-markdown):
#   - la app compilada de la última release hm-v* del kit, en ~/.local/share/human-markdown/app,
#     solo si no es ya la versión instalada. Sus releases no son «latest» (esa es la del Engine),
#     así que la última se busca en la lista de releases de la API de GitHub;
#   - su lanzador (human-markdown/bin/human-markdown del kit) enlazado en ~/.local/bin.
# Si no hay red o falla algo, avisa y sigue.
API_RELEASES="https://api.github.com/repos/logongas/agent-kit/releases?per_page=100"

instalar_human_markdown() {
    local datos="${XDG_DATA_HOME:-$HOME/.local/share}/human-markdown"
    local bin_dir="$HOME/.local/bin" lanzador="$KIT/human-markdown/bin/human-markdown"
    local ultima instalada="" tmp v

    info "human-markdown"

    # La app
    ultima="$(curl -fsSL "$API_RELEASES" 2>/dev/null | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\(hm-v[0-9][^"]*\)".*/\1/p' | sort -V | tail -n1)" || ultima=""
    [ ! -f "$datos/app/VERSION" ] || instalada="$(cat "$datos/app/VERSION")"
    if [ -z "$ultima" ]; then
        if [ -n "$instalada" ]; then aviso "  no se pudo mirar la última versión de human-markdown (sin red): sigue la $instalada"
        else aviso "  no se pudo bajar human-markdown (sin red o sin release hm-v*). Vuelve a lanzar agent-kit-install.sh --solo-global"; fi
    elif [ "$instalada" != "$ultima" ]; then
        mkdir -p "$datos"
        tmp="$(mktemp -d "$datos/.app.XXXXXX")"
        if curl -fsSL "$RELEASES/download/$ultima/human-markdown.tar.gz" | tar xz -C "$tmp" 2>/dev/null && [ -f "$tmp/back/dist/cli.js" ]; then
            # Los servidores en marcha siguen con la versión vieja (ya cargada) hasta su stop.
            rm -rf "$datos/app.vieja"
            [ ! -e "$datos/app" ] || mv "$datos/app" "$datos/app.vieja"
            mv "$tmp" "$datos/app"
            rm -rf "$datos/app.vieja"
            info "  + human-markdown $ultima en $datos/app"
        else
            rm -rf "$tmp"
            aviso "  no se pudo bajar human-markdown $ultima de $RELEASES"
        fi
    else
        info "  human-markdown $instalada (ya es la última)"
    fi

    # El lanzador
    if [ "$(readlink -f "$bin_dir/human-markdown" 2>/dev/null)" = "$lanzador" ]; then
        :
    elif [ -e "$bin_dir/human-markdown" ] && [ ! -L "$bin_dir/human-markdown" ]; then
        aviso "  $bin_dir/human-markdown existe y no es un enlace: bórralo y vuelve a lanzar esto"
    else
        mkdir -p "$bin_dir"
        ln -sfn "$lanzador" "$bin_dir/human-markdown"
        info "  + human-markdown enlazado en $bin_dir"
    fi

    # Lo que tiene que tener el ordenador (solo avisa)
    if command -v node >/dev/null; then
        v="$(node --version | sed -n 's/^v\([0-9]*\).*/\1/p')"
        [ "${v:-0}" -ge 20 ] || aviso "  node $(node --version): human-markdown necesita la 20 o posterior"
    else
        aviso "  falta node (20 o posterior): human-markdown no puede arrancar"
    fi
    command -v herdr >/dev/null || aviso "  falta herdr: las peticiones de human-markdown no llegan al agente"
}

# ---------- agent-progress ----------

# Deja instalado agent-progress (la app del skill global do-agent-progress):
#   - la app, copiada de agent-progress/ del kit (es Python: no hay que compilar ni publicar), en
#     ~/.local/share/agent-progress/app, solo si ha cambiado;
#   - si el python3 del sistema no tiene Rich, un entorno virtual con él al lado;
#   - su lanzador (agent-progress/bin/agent-progress del kit) enlazado en ~/.local/bin.
# Si falla algo, avisa y sigue.
instalar_agent_progress() {
    local datos="${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress"
    local bin_dir="$HOME/.local/bin" origen="$KIT/agent-progress"
    local lanzador="$origen/bin/agent-progress" tmp f cambiada=0

    info "agent-progress"

    # La app
    for f in "$origen"/*.py "$origen/requirements.txt"; do
        cmp -s "$f" "$datos/app/$(basename "$f")" || cambiada=1
    done
    if [ "$cambiada" = 1 ]; then
        mkdir -p "$datos"
        tmp="$(mktemp -d "$datos/.app.XXXXXX")"
        if cp "$origen"/*.py "$origen/requirements.txt" "$tmp"; then
            rm -rf "$datos/app"
            mv "$tmp" "$datos/app"
            info "  + agent-progress copiado en $datos/app"
        else
            rm -rf "$tmp"
            aviso "  no se pudo copiar agent-progress en $datos/app"
        fi
    else
        info "  agent-progress (ya está al día)"
    fi

    # El lanzador
    if [ "$(readlink -f "$bin_dir/agent-progress" 2>/dev/null)" = "$lanzador" ]; then
        :
    elif [ -e "$bin_dir/agent-progress" ] && [ ! -L "$bin_dir/agent-progress" ]; then
        aviso "  $bin_dir/agent-progress existe y no es un enlace: bórralo y vuelve a lanzar esto"
    else
        mkdir -p "$bin_dir"
        ln -sfn "$lanzador" "$bin_dir/agent-progress"
        info "  + agent-progress enlazado en $bin_dir"
    fi

    # Lo que necesita para arrancar
    if ! command -v python3 >/dev/null; then
        aviso "  falta python3: agent-progress no puede arrancar"
    elif ! "$datos/venv/bin/python" -c 'import rich' 2>/dev/null && ! python3 -c 'import rich' 2>/dev/null; then
        if python3 -m venv --clear "$datos/venv" >/dev/null 2>&1 &&
            "$datos/venv/bin/python" -m pip install -q -r "$origen/requirements.txt"; then
            info "  + Rich instalado en $datos/venv"
        else
            rm -rf "$datos/venv"
            aviso "  no se pudo instalar Rich (¿sin red o sin python3-venv?): agent-progress no puede arrancar"
        fi
    fi
    command -v herdr >/dev/null || aviso "  falta herdr: agent-progress no puede vigilar al agente"
}

# ---------- opciones ----------

GRUPOS_SET=0; GRUPOS_ARG=""; SOLO_GLOBAL=0; CONFIG=1; FACTORY=1; HUMAN_MARKDOWN=1; AGENT_PROGRESS=1
while [ $# -gt 0 ]; do
    case "$1" in
        --grupos) [ $# -ge 2 ] || { uso >&2; exit 1; }; GRUPOS_SET=1; GRUPOS_ARG="$2"; shift 2 ;;
        --grupos=*) GRUPOS_SET=1; GRUPOS_ARG="${1#*=}"; shift ;;
        --no-config) CONFIG=0; shift ;;
        --solo-global) SOLO_GLOBAL=1; shift ;;
        --sin-factory) FACTORY=0; shift ;;
        --sin-human-markdown) HUMAN_MARKDOWN=0; shift ;;
        --sin-agent-progress) AGENT_PROGRESS=0; shift ;;
        -h|--help) uso; exit 0 ;;
        *) aviso "Opción desconocida: $1"; uso >&2; exit 1 ;;
    esac
done

# ---------- 1. globales ----------

PROJ="$(pwd -P)"
if [ "$SOLO_GLOBAL" = 1 ]; then SOLO_GLOBAL_MOTIVO=""
elif [ "$PROJ" = "$(cd "$HOME" && pwd -P)" ]; then SOLO_GLOBAL=1; SOLO_GLOBAL_MOTIVO="Estás en \$HOME"
else case "$PROJ/" in "$KIT"/*) SOLO_GLOBAL=1; SOLO_GLOBAL_MOTIVO="Estás en el repositorio del kit" ;; esac
fi
[ -z "${SOLO_GLOBAL_MOTIVO:-}" ] || info "$SOLO_GLOBAL_MOTIVO: se van a instalar solo los skills y agentes globales (no hay de proyecto)."

for t in "${TIPOS[@]}"; do
    info "Globales en $HOME/.claude/$t"
    instalar "$t" "$HOME/.claude/$t" global
done

# Tras cada git pull del kit se vuelven a sincronizar los globales.
hook="$KIT/.git/hooks/post-merge"
if [ -d "$KIT/.git/hooks" ] && [ ! -e "$hook" ]; then
    printf '#!/bin/sh\nexec "%s/bin/agent-kit-install.sh" --solo-global\n' "$KIT" > "$hook"
    chmod +x "$hook"
    info "  (instalado el hook post-merge del kit: git pull resincroniza los globales)"
fi

# Primera vez: deja el propio script en el PATH (enlace en ~/.local/bin).
ruta_script="$KIT/bin/agent-kit-install.sh"
en_path="$(command -v agent-kit-install.sh 2>/dev/null || true)"
if [ -z "$en_path" ] || [ "$(readlink -f "$en_path")" != "$ruta_script" ]; then
    bin_dir="$HOME/.local/bin"
    if [ -e "$bin_dir/agent-kit-install.sh" ] && [ ! -L "$bin_dir/agent-kit-install.sh" ]; then
        aviso "$bin_dir/agent-kit-install.sh existe y no es un enlace: lo dejo como está"
    else
        mkdir -p "$bin_dir"
        ln -sfn "$ruta_script" "$bin_dir/agent-kit-install.sh"
        info "  + agent-kit-install.sh enlazado en $bin_dir"
        case ":$PATH:" in
            *":$bin_dir:"*) ;;
            *)
                for rc in "$HOME/.bashrc" "$HOME/.zshrc"; do
                    [ -f "$rc" ] || continue
                    grep -Fxq -- "$MARCA_INI" "$rc" && continue
                    printf '\n%s\nexport PATH="$HOME/.local/bin:$PATH"\n%s\n' "$MARCA_INI" "$MARCA_FIN" >> "$rc"
                    info "  + $bin_dir añadido al PATH en $rc (abre una terminal nueva)"
                done ;;
        esac
    fi
fi

if [ "$FACTORY" = 1 ]; then instalar_software_factory; fi
if [ "$HUMAN_MARKDOWN" = 1 ]; then instalar_human_markdown; fi
if [ "$AGENT_PROGRESS" = 1 ]; then instalar_agent_progress; fi

# ---------- 2. proyecto ----------

if [ "$SOLO_GLOBAL" = 1 ]; then exit 0; fi

# En otra carpeta: pregunta antes si se instalan los skills y agentes de proyecto
# (con --grupos o sin terminal no se pregunta).
if [ "$GRUPOS_SET" = 0 ] && interactivo; then
    echo
    preguntar_si "¿Instalar también los skills y agentes de proyecto en $PROJ?" si || { info "Solo se han instalado los globales."; exit 0; }
fi

mapfile -t DISPONIBLES < <(grupos_disponibles)

# Grupos que ya tiene instalados el proyecto (en .claude/skills o en .claude/agents)
instalados=""
for t in "${TIPOS[@]}"; do
    [ -d "$PROJ/.claude/$t" ] || continue
    for l in "$PROJ/.claude/$t"/*; do
        [ -L "$l" ] || continue
        d="$(readlink "$l")"
        case "$d" in "$KIT/$t"/*/*) g="${d#"$KIT/$t"/}"; instalados+="${g%%/*}"$'\n' ;; esac
    done
done
instalados="$(sort -u <<<"$instalados")"
esta_instalado() { grep -Fxq -- "$1" <<<"$instalados"; }

echo
info "Proyecto: $PROJ"
if [ "$GRUPOS_SET" = 1 ]; then
    elegidos="$(tr ', ' '\n\n' <<<"$GRUPOS_ARG" | sed '/^$/d')"
    while IFS= read -r g; do
        [ -n "$g" ] || continue
        if [ "$g" = global ] || ! existe_grupo "$g"; then aviso "El grupo '$g' no existe"; exit 1; fi
    done <<<"$elegidos"
elif interactivo; then
    if command -v whiptail >/dev/null; then
        args=()
        for g in "${DISPONIBLES[@]}"; do
            args+=("$g" "$(resumen_grupo "$g")" "$(esta_instalado "$g" && echo ON || echo OFF)")
        done
        elegidos="$(whiptail --title agent-kit --checklist "Grupos de skills y agentes para este proyecto\n(espacio marca, intro acepta)" 18 60 ${#DISPONIBLES[@]} "${args[@]}" 3>&1 1>&2 2>&3)" || { info "Cancelado."; exit 1; }
        elegidos="$(tr -d '"' <<<"$elegidos" | tr ' ' '\n' | sed '/^$/d')"
    else
        elegidos=""
        for g in "${DISPONIBLES[@]}"; do
            if preguntar_si "¿Instalar el grupo $g ($(resumen_grupo "$g"))?" "$(esta_instalado "$g" && echo si || echo no)"; then
                elegidos+="$g"$'\n'
            fi
        done
    fi
else
    elegidos="$instalados"
    info "Sin terminal y sin --grupos: se mantienen los grupos instalados ($(tr '\n' ' ' <<<"$elegidos"))"
fi

for t in "${TIPOS[@]}"; do
    info "Del proyecto en $PROJ/.claude/$t"
    instalar "$t" "$PROJ/.claude/$t" "$elegidos"
done

# ¿El enlace $1 apunta a un skill o agente del kit?
enlace_al_kit() {
    [ -L "$1" ] || return 1
    case "$(readlink "$1")" in "$KIT"/skills/*|"$KIT"/agents/*) return 0 ;; esac
    return 1
}

# Los enlaces apuntan a rutas de esta máquina: fuera del git del proyecto
# (en .git/info/exclude, que no se commitea).
if git -C "$PROJ" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    top="$(git -C "$PROJ" rev-parse --show-toplevel)"
    exclude="$(cd "$PROJ" && realpath -m "$(git rev-parse --git-path info/exclude)")"
    mkdir -p "$(dirname "$exclude")"; touch "$exclude"
    entradas=""
    for t in "${TIPOS[@]}"; do
        [ -d "$PROJ/.claude/$t" ] || continue
        for l in "$PROJ/.claude/$t"/*; do
            enlace_al_kit "$l" || continue
            rel="$(realpath -s --relative-to="$top" "$l")"
            entradas+="/$rel"$'\n'
            git -C "$top" ls-files --error-unmatch -- "$rel" >/dev/null 2>&1 && aviso "$rel ya está commiteado en el proyecto: quítalo con git rm --cached $rel"
        done
    done
    # El exclude es común a todos los worktrees del repo: se conservan las entradas
    # de otras carpetas o worktrees que sigan siendo enlaces al kit.
    mapfile -t raices < <(git -C "$PROJ" worktree list --porcelain | sed -n 's/^worktree //p')
    while IFS= read -r e; do
        [ -n "$e" ] || continue
        for r in "${raices[@]}"; do
            if enlace_al_kit "$r$e"; then entradas+="$e"$'\n'; break; fi
        done
    done < <(awk -v ini="$MARCA_INI" -v fin="$MARCA_FIN" '$0==ini{f=1;next} $0==fin{f=0;next} f' "$exclude")
    entradas="$(sort -u <<<"$entradas" | sed '/^$/d')"
    [ -z "$entradas" ] || entradas+=$'\n'
    tmp="$(mktemp)"
    awk -v ini="$MARCA_INI" -v fin="$MARCA_FIN" '$0==ini{f=1;next} $0==fin{f=0;next} !f' "$exclude" > "$tmp"
    [ -n "$entradas" ] && printf '%s\n%s%s\n' "$MARCA_INI" "$entradas" "$MARCA_FIN" >> "$tmp"
    cat "$tmp" > "$exclude"; rm "$tmp"
fi

# ---------- 3. agents.config.json ----------

CONFIG_JSON="$PROJ/agents.config.json"
if [ -e "$CONFIG_JSON" ]; then
    info "agents.config.json ya existe: no se toca."
elif [ "$CONFIG" = 0 ]; then
    :
elif ! interactivo; then
    aviso "El proyecto no tiene agents.config.json y no hay terminal para preguntar sus valores: lánzalo en una terminal para crearlo"
else
    # Por defecto: la plataforma según la URL de origin, develop, agents_wiki y agents_plans
    origen="$(git -C "$PROJ" remote get-url origin 2>/dev/null || true)"
    case "$origen" in *github*) repo_def=github ;; *) repo_def=gitlab ;; esac
    while :; do
        repo="$(preguntar_valor "agents.config.json — repositorio (github o gitlab):" "$repo_def")" || { info "Cancelado."; exit 1; }
        case "$repo" in github|gitlab) break ;; *) aviso "repositorio tiene que ser github o gitlab" ;; esac
    done
    rama="$(preguntar_valor "agents.config.json — ramaPrincipalDesarrollo (rama donde acaba todo el trabajo y de la que salen las de los issues):" develop)" || { info "Cancelado."; exit 1; }
    wiki="$(preguntar_valor "agents.config.json — wiki (carpeta de la wiki del proyecto):" agents_wiki)" || { info "Cancelado."; exit 1; }
    planes="$(preguntar_valor "agents.config.json — planes (carpeta de los planes):" agents_plans)" || { info "Cancelado."; exit 1; }
    printf '{\n    "repositorio": "%s",\n    "ramaPrincipalDesarrollo": "%s",\n    "wiki": "%s",\n    "planes": "%s"\n}\n' \
        "$repo" "$rama" "$wiki" "$planes" > "$CONFIG_JSON"
    info "  + agents.config.json (commitéalo: es la configuración de los skills para este proyecto)"
fi

# ---------- 4. Carpetas de la wiki y de los planes ----------

# Valor de una entrada de agents.config.json ("clave": "valor"), o el de por defecto si no está
valor_config() {
    local v
    v="$(sed -n 's/.*"'"$1"'"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$CONFIG_JSON" | head -n1)"
    printf '%s' "${v:-$2}"
}

if [ -e "$CONFIG_JSON" ]; then
    wiki="$(valor_config wiki agents_wiki)"
    planes="$(valor_config planes agents_plans)"
    if [ ! -e "$PROJ/$wiki/index.md" ]; then
        mkdir -p "$PROJ/$wiki"
        printf '# Wiki de %s\n\n<!-- Resumen del proyecto y lista de páginas: los escribe el skill k-wiki con la primera página. -->\n' \
            "$(basename "$PROJ")" > "$PROJ/$wiki/index.md"
        info "  + $wiki/index.md"
    fi
    if [ ! -d "$PROJ/$planes" ]; then
        mkdir -p "$PROJ/$planes"
        touch "$PROJ/$planes/.gitkeep"
        info "  + $planes/ (con .gitkeep para que git la guarde vacía)"
    fi
fi
