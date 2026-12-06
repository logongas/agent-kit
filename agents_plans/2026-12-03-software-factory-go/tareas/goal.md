---
title: Objetivo: escenarios de punta a punta de la Software Factory
description: Escenarios lanzables contra GitHub, sbx y Claude de verdad que dan por terminada la fábrica cuando pasan todos.
---

# Objetivo: la Software Factory pasa los escenarios de punta a punta

La fábrica está terminada cuando **todos los escenarios de este fichero pasan** contra GitHub, sbx y Claude de verdad, sobre el repositorio [logongas/prueba-bucle-ralph](https://github.com/logongas/prueba-bucle-ralph) y su tablero [Projects v2 n.º 2](https://github.com/users/logongas/projects/2) («prueba-bucle-ralph»).

Cada escenario crea sus propios issues, mueve las tarjetas como lo haría la persona, lanza el Engine y comprueba lo que se ve en GitHub, en git, en sbx y en la carpeta de trabajo. Lo que se espera sale de [`especificacion.md`](../especificacion.md); entre paréntesis va la sección que lo dice.

## Reglas para que se puedan repetir

Los escenarios se pueden lanzar las veces que haga falta, en cualquier orden y sea cual sea el estado en que los dejó una ejecución anterior (también una cortada a medias):

1. **Antes de cada escenario se pasa la preparación común (P0)**. Para cualquier Engine de la factoría que siga vivo y cierra todo lo que dejaron ejecuciones anteriores. Va como la función `p0` de abajo.
2. **Nada depende de números de issue fijos**: cada escenario crea issues nuevos con el título `[e2e:<escenario>] <RUN> ...`, donde `RUN` es la fecha y hora de la ejecución. Los números se leen de lo que devuelve `gh issue create`.
3. **El Engine solo trabaja el issue del escenario**: se lanza siempre con `-i <N>`.
4. **Los ficheros que crea la prueba en las ramas llevan `RUN` en el nombre** (`e2e/<RUN>-*.txt`, `servidor/src/main/java/E2eRoto<RUN>.java`): nunca chocan con los de otra ejecución.
5. **La prueba nunca fuerza nada** (ningún `git push -f` ni `--force`): en `developer` y en `issue-N` solo hace pushes de avance rápido, como la fábrica, y a las demás ramas solo las crea con un push normal o las borra con `git push origin --delete`. La única rama que la prueba crea y borra por su cuenta es `e2e-sin-proyecto`, que solo existe para el escenario A4: si quedó de una ejecución anterior se borra, y después se crea de nuevo con un push normal.
6. **Lo que dependa del criterio de un agente se comprueba por invariantes**, no por el camino exacto: qué columnas puede pisar, qué ficheros pueden tocar sus commits, en qué orden van los comentarios. Donde hace falta un resultado fijo, se provoca de forma mecánica (un issue sin lista de planes va siempre a Humano, dos carpetas de planes son siempre un fallo, un fichero que no compila hace fallar siempre la red de seguridad, un conflicto en un fichero que solo toca la prueba es siempre un conflicto).
7. **Un escenario que falla a medias no deja basura que estorbe**: la P0 de la siguiente ejecución lo limpia.

## Entorno

| Variable | Valor |
| --- | --- |
| `SF` | Ruta absoluta del binario del Engine, compilado desde `software-factory/` con `go build -o "$SF" ./engine/cmd/software-factory` (por ejemplo `/tmp/software-factory-e2e`). El nombre del binario no tiene por qué ser `software-factory` |
| `CFG` | `~/factorias/prueba-bucle-ralph.json` (permisos 600): `repositorio: logongas/prueba-bucle-ralph`, `brain: java-angular`, `rama: developer`, `wiki: agents_wiki`, `planes: agents_plans`, `red: ["**"]`, `carpeta_trabajo: ~/factorias/prueba-bucle-ralph` (ruta absoluta) y un token con los scopes `repo`, `project` y `workflow` (el Engine acepta uno clásico o uno OAuth, siempre que GitHub diga sus scopes). Sin `git_autor`: el autor de los commits del Engine es entonces la cuenta del token (2.2) |
| `WORK` | El `carpeta_trabajo` de `CFG` |
| `R`, `O`, `P` | `logongas/prueba-bucle-ralph`, `logongas`, `2` |
| `RUN` | `$(date +%Y%m%d-%H%M%S)`, uno por ejecución; la P0 lo cambia |
| `PRE` | Prefijo de los sandboxes: `logongas-prueba-bucle-ralph-$(printf %s logongas/prueba-bucle-ralph \| sha256sum \| cut -c1-6)-` (8.1) |
| `TOKEN` | El token de `CFG`. Solo lo usan las comprobaciones Z2 y Z8; no se imprime nunca |
| `EP` | El PID del Engine que lanza `lanzar_engine` |
| `D0` | El SHA de `developer` al acabar la P0 (Z4) |
| `CL` | El clon de la persona para este `RUN` (`/tmp/e2e-$RUN`), que deja `clon` |

La persona que prueba usa `gh` y `git` en su máquina, con una cuenta con permiso de escritura (puede ser la del token: sus comentarios sin la marca cuentan como de la persona, 2.2) y con `git push` por https ya autenticado (`gh auth setup-git`). El `do-proyecto` de ejemplo tiene que estar en `developer` (tarea 39, paso 1).

Cada orden de shell tiene que tener cargadas las utilidades y las variables. Si cada orden corre en un shell nuevo, se guardan en un fichero (por ejemplo `/tmp/e2e-env.sh`, con `RUN`, `N`, `EP`, `D0`…) y se hace `source` de él. El código de salida del Engine no depende del shell: `lanzar_engine` lo deja en `/tmp/e2e-engine-<EP>.rc` al acabar el proceso, y `parar_engine` lo lee de ahí, así que vale lanzar el Engine en una orden de shell y pararlo en otra (basta con guardar `EP`).

### Utilidades

```bash
R=logongas/prueba-bucle-ralph; O=logongas; P=2
SF=${SF:-/tmp/software-factory-e2e}; CFG=~/factorias/prueba-bucle-ralph.json
WORK=$(jq -r .carpeta_trabajo "$CFG"); TOKEN=$(jq -r .token "$CFG")
PRE="logongas-prueba-bucle-ralph-$(printf %s $R | sha256sum | cut -c1-6)-"
RUN=${RUN:-$(date +%Y%m%d-%H%M%S)}
PID=$(gh project view $P --owner $O --format json --jq .id)
FID=$(gh project field-list $P --owner $O --format json --jq '.fields[]|select(.name=="Status").id')

# Patrón de los Engines de esta factoría: el binario $SF o uno llamado `software-factory`, con una
# configuración `prueba-bucle-ralph*` (la de CFG y las derivadas de los escenarios). Los corchetes del
# primer carácter evitan que `pkill -f` y `pgrep -f` casen con su propia línea de órdenes y con la del
# shell que los lanza (que lleva el patrón escrito): sin ellos, `pkill -f` mata al propio shell.
# Nunca escribir a mano la ruta del binario seguida de ` --config` en una orden: usar siempre "$SF".
SF_NAME=$(basename "$SF")
SF_PAT="(^|/)[${SF_NAME:0:1}]${SF_NAME:1} --config [^ ]*prueba-bucle-ralph|(^|/)[s]oftware-factory --config [^ ]*prueba-bucle-ralph"

nuevo_issue() {   # nuevo_issue <escenario> <título> <cuerpo>  → imprime N
  gh issue create -R $R --title "[e2e:$1] $RUN $2" --body "$(printf '%b' "$3")" | grep -o '[0-9]*$'
}
mover() {         # mover <N> <Columna>  (como la persona)
  local item opt
  item=$(gh project item-add $P --owner $O --url "https://github.com/$R/issues/$1" --format json --jq .id)
  opt=$(gh project field-list $P --owner $O --format json \
        --jq ".fields[]|select(.name==\"Status\").options[]|select(.name==\"$2\").id")
  gh project item-edit --id "$item" --project-id "$PID" --field-id "$FID" --single-select-option-id "$opt" >/dev/null
}
columna() {       # columna <N>  → nombre de la columna, vacío si no hay tarjeta
  gh api graphql -F n=$1 -f query='query($n:Int!){repository(owner:"logongas",name:"prueba-bucle-ralph"){
    issue(number:$n){projectItems(first:10){nodes{project{number}
    fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}}}}}}' \
    --jq ".data.repository.issue.projectItems.nodes[]|select(.project.number==$P).fieldValueByName.name"
}
comentarios() {   # comentarios <N>  → JSON con id, autor y cuerpo, todos (paginado)
  gh api --paginate "repos/$R/issues/$1/comments" --jq '.[]|{id,user:.user.login,body}' | jq -s .
}
fabrica() {       # fabrica <N>  → solo los de la fábrica (empiezan por la marca)
  comentarios $1 | jq '[.[]|select(.body|startswith("<!-- factory -->"))]'
}
ultimo() {        # ultimo <N>  → el último comentario de la fábrica
  fabrica $1 | jq -r '.[-1].body'
}
ronda() {         # ronda <N>  → JSON (id, cuerpo) de la última ronda de la fábrica (marca `factory:humano:` en la 2.ª línea)
  fabrica $1 | jq '[.[]|select((.body|split("\n")[1] // "")|startswith("<!-- factory:humano:"))][-1]'
}
marcar() {        # marcar <N> <texto de la casilla>  → marca la casilla en la última ronda
  local c; c=$(ronda $1)
  gh api -X PATCH "repos/$R/issues/comments/$(jq -r .id <<<"$c")" \
     -f body="$(jq -r .body <<<"$c" | sed "s/- \[ \] $2/- [x] $2/")" >/dev/null
}
marcar_recomendadas() {   # marcar_recomendadas <N>  → marca la opción «(recomendada)» de cada duda de la última ronda
  local c; c=$(ronda $1)
  gh api -X PATCH "repos/$R/issues/comments/$(jq -r .id <<<"$c")" \
     -f body="$(jq -r .body <<<"$c" | sed -E 's/^- \[ \] (.*\(recomendada\))$/- [x] \1/')" >/dev/null
}
esperar_ronda() { # esperar_ronda <N> <tipo> [segundos=3600]  → 0 cuando la tarjeta está en Humano y la última ronda es de ese tipo (dudas, cerrar, fallos, conflictos)
  local i; for ((i=0; i<${3:-3600}/10; i++)); do
    if [ "$(columna $1)" = Humano ] && ronda $1 | jq -r '(.body // "")|split("\n")[1] // ""' | grep -q "^<!-- factory:humano:$2:"; then return 0; fi
    sleep 10; done; return 1
}
esperar_cierre() { # esperar_cierre <N> [segundos=3600]  → 0 cuando el issue está cerrado
  local i; for ((i=0; i<${2:-3600}/10; i++)); do
    [ "$(gh issue view $1 -R $R --json state --jq .state)" = CLOSED ] && return 0; sleep 10; done; return 1
}
esperar_log() {   # esperar_log <fichero> <texto> [segundos=600]  → 0 cuando el texto sale en el log
  local i; for ((i=0; i<${3:-600}; i++)); do grep -q -- "$2" "$1" && return 0; sleep 1; done; return 1
}
sha() { git ls-remote "https://github.com/$R" "refs/heads/$1" | cut -f1; }   # sha <rama>
tele() { jq -c . "$WORK/issues/$1/telemetria.jsonl"; }                         # tele <N>
sandboxes() { sbx ls | grep -o "${PRE}[a-z0-9-]*" | sort -u; }
sf_once() { "$SF" --config "${2:-$CFG}" --run-once -i "$1"; echo "salida=$?"; }   # sf_once <N> [config]
lanzar_engine() { # lanzar_engine <N> <log> [config]  → Engine en bucle de fondo; deja su PID en EP y, al acabar el proceso, su código de salida en /tmp/e2e-engine-<EP>.rc
  # El Engine es hijo de un subshell que hace `wait` y guarda el código: así no depende de qué shell lo pare después.
  # EP es el PID del propio Engine (no el del subshell), así que las señales le llegan a él. El subshell no guarda stdout ni stderr: no cuelga la orden que lo lanza.
  local pf="$2.pid"; rm -f "$pf"
  ( "$SF" --config "${3:-$CFG}" -i "$1" > "$2" 2>&1 & p=$!
    rm -f /tmp/e2e-engine-$p.rc; echo $p > "$pf"
    wait $p; echo $? > /tmp/e2e-engine-$p.rc ) >/dev/null 2>&1 &
  while [ ! -s "$pf" ]; do sleep 0.1; done; EP=$(cat "$pf")
}
parar_engine() {  # parar_engine [señal=TERM]  → manda la señal a EP, espera a que salga e imprime su código de salida (el del fichero que deja lanzar_engine) y lo que ha tardado
  local t0=$SECONDS rcf=/tmp/e2e-engine-$EP.rc i
  kill -"${1:-TERM}" "$EP" || return 1
  while kill -0 "$EP" 2>/dev/null; do sleep 1; done
  for i in $(seq 50); do [ -s "$rcf" ] && break; sleep 0.1; done   # el subshell escribe el código justo después de que el Engine salga
  echo "salida=$(cat "$rcf" 2>/dev/null || echo desconocida) en $((SECONDS-t0)) s"
}
estado_gh() {     # estado_gh <N>  → el issue status de GitHub (REST `status.name`: Backlog, Todo, In progress, In review, Done, Not planned), «sin status» si no tiene. Solo lectura
  gh api repos/$R/issues/$1 --jq '.status.name // "sin status"'
}
muestra() {       # muestra <N> <fichero>  → añade al fichero una línea `columna|issue status`. Si la columna es una fase y el status no es «In progress», lo vuelve a leer a los 3 s: el Engine pone primero la columna y después el status
  local c s
  c=$(columna $1); s=$(estado_gh $1)
  case "$c" in Planeando|Implementando|"Creando tests"|Depurando)
    [ "$s" = "In progress" ] || { sleep 3; c=$(columna $1); s=$(estado_gh $1); } ;;
  esac
  echo "$c|$s" >> "$2"
}
esperar_ronda_con_status() { # esperar_ronda_con_status <N> <tipo> <fichero> [segundos=3600]  → como esperar_ronda, y en cada vuelta de la espera (cada ~10 s) anota con `muestra` la columna y el issue status
  local i; for ((i=0; i<${4:-3600}/10; i++)); do
    muestra $1 $3
    esperar_ronda $1 $2 10 && return 0   # una sola comprobación (10 s)
  done; return 1
}
cfg_e2e() {       # cfg_e2e <sufijo> <filtro jq> [permisos=600]  → crea ~/factorias/prueba-bucle-ralph-e2e-<sufijo>.json desde CFG y lo imprime
  local f=~/factorias/prueba-bucle-ralph-e2e-$1.json
  (umask 077; jq "$2" "$CFG" > "$f"); chmod ${3:-600} "$f"; echo "$f"
}
clon() {          # clon  → el clon de la persona para este RUN (se crea si falta, por ejemplo tras una P0) y al día; deja CL
  CL=/tmp/e2e-$RUN
  [ -d "$CL/.git" ] || git clone -q "https://github.com/$R" "$CL"
  git -C "$CL" fetch -q --prune origin
}
commit_en() {     # commit_en <rama> <fichero> <contenido> [<base>]  → commit de la persona en esa rama (que sale de origin/<base> si se da) y push normal
  clon
  git -C "$CL" switch -q -C "$1" "origin/${4:-$1}" || return 1
  mkdir -p "$(dirname "$CL/$2")"; printf '%s\n' "$3" > "$CL/$2"
  git -C "$CL" add -- "$2" && git -C "$CL" commit -q -m "e2e: $2" && git -C "$CL" push -q origin "$1"
}
```

## P0 · Preparación común (antes de cada escenario)

```bash
p0() {
  # 1. Parar los Engines vivos: TERM, hasta 120 s de espera y después KILL
  pkill -TERM -f "$SF_PAT"
  for i in $(seq 120); do pgrep -f "$SF_PAT" >/dev/null || break; sleep 1; done
  pgrep -f "$SF_PAT" >/dev/null && { echo "sigue vivo: KILL"; pkill -KILL -f "$SF_PAT"; }
  # 2. Cerrar como not planned los issues abiertos [e2e:*] y su tarjeta a Hecho
  local n
  for n in $(gh issue list -R $R --state open --limit 200 --json number,title --jq '.[]|select(.title|startswith("[e2e:"))|.number'); do
    echo "cerrando e2e #$n"
    gh issue close $n -R $R --reason "not planned" >/dev/null
    mover $n Hecho
  done
  # 2b. Borrar la rama issue-N de TODOS los issues [e2e:*], abiertos o cerrados (los que cierran C6, D3 y E4
  #     la dejan), y solo esas, y la rama e2e-sin-proyecto de A4 si quedó. Sin forzar: git push --delete
  clon
  for n in $(gh issue list -R $R --state all --limit 500 --json number,title --jq '.[]|select(.title|startswith("[e2e:"))|.number'); do
    [ -n "$(sha issue-$n)" ] && git -C "$CL" push -q origin --delete issue-$n && echo "borrada issue-$n"
  done
  [ -n "$(sha e2e-sin-proyecto)" ] && git -C "$CL" push -q origin --delete e2e-sin-proyecto && echo "borrada e2e-sin-proyecto"
  # 3. Las configuraciones y carpetas de trabajo derivadas de los escenarios
  rm -rf ~/factorias/prueba-bucle-ralph-e2e-*
  # 4. Ningún issue abierto que no sea de la prueba: si lo hay, parar y preguntar
  local otros
  otros=$(gh issue list -R $R --state open --limit 200 --json number,title --jq '.[]|select(.title|startswith("[e2e:")|not)|"\(.number) \(.title)"')
  if [ -n "$otros" ]; then echo "PARAR: issues abiertos que no son de la prueba:"; echo "$otros"; return 3; fi
  # 5. RUN nuevo y el developer de partida (Z4)
  RUN=$(date +%Y%m%d-%H%M%S); D0=$(sha developer); echo "RUN=$RUN D0=$D0"
}
```

1. `p0`. Si sale con 3, **parar y preguntar**.
2. Tras la P0 cambia `RUN`, así que desaparece el clon `/tmp/e2e-$RUN` de antes: las órdenes que lo usan empiezan por `clon`, que lo vuelve a crear.

Los sandboxes de los issues que se han cerrado no se borran a mano: los borra la limpieza del Engine en la primera vuelta del escenario (6.1, paso 10; 6.2, paso 4). Que lo haga es parte de lo que se comprueba (Z3).

## Comprobaciones que valen tras cada escenario (Z)

- **Z1** · Ningún issue del repositorio tiene la etiqueta `agente trabajando` (`gh issue list -R $R --state all --label "agente trabajando"` vacío; 6.2, paso 12). El listado va por el índice de búsqueda de GitHub y puede tardar unos segundos en reflejar el cambio: si sale un issue, se comprueba por REST (`gh api repos/$R/issues/N --jq '[.labels[].name]'`) antes de darlo por fallo; si por REST no tiene la etiqueta, es retraso de GitHub y no fallo.
- **Z2** · El token no está en ninguna parte de `WORK` (`grep -rlF "$TOKEN" "$WORK"` sin resultados) ni en `$WORK/clon/.git/config` ni en la URL de `origin` (`git -C "$WORK/clon" remote get-url origin`) (2.2). No imprimir el token.
- **Z3** · Tras una vuelta del Engine, no queda ningún sandbox `${PRE}issue-N` de un issue cerrado, en Backlog, Humano, Respondido o Hecho, ni ningún `${PRE}verificar-*` (6.2, paso 4; 8.7).
- **Z4** · `developer` solo ha avanzado: `D0` (el `developer` de partida, que guarda la P0) es antecesor del `developer` de ahora: `clon; git -C "$CL" merge-base --is-ancestor $D0 origin/developer`. Con `clon` el clon se vuelve a crear si la P0 lo borró.
- **Z5** · Ningún commit de la fábrica ni de sus agentes en `issue-N` toca `.claude/skills/do-proyecto/` (4.7). Va como la función `z5` de abajo: con `issue-N` viva mira `origin/developer..origin/issue-N`; tras un cierre, `issue-N` ya no existe y mira en `developer` desde `D0` (sin imprimir `bad revision`). Imprime solo lo que falla: sin salida, bien (los commits que salgan y sean de la prueba no cuentan).

```bash
z5() {   # z5 <N>
  clon
  if git -C "$CL" rev-parse -q --verify "origin/issue-$1" >/dev/null; then
    git -C "$CL" log origin/developer..origin/issue-$1 --format='Z5: %h %an %s' -- .claude/skills/do-proyecto
  else
    git -C "$CL" log ${D0:?falta D0}..origin/developer --format='Z5: %h %an %s' -- .claude/skills/do-proyecto
  fi
}
```
- **Z6** · Todo comentario de la fábrica empieza por `<!-- factory -->`; las rondas llevan la marca en la segunda línea y el título en la tercera; ningún comentario tiene otro `<!--` fuera de las marcas y del bloque `<!-- factory:telemetria -->` (7).
- **Z7** · Cada SHA de commit citado en un comentario de la fábrica existe en GitHub y va sin comillas invertidas (4.6, 7). Solo se miran los sitios donde la fábrica cita un commit, no cualquier número hexadecimal (los ids de las URLs `#issuecomment-…`, los de la marca de la ronda y los números de la telemetría no son commits): las líneas de commits (`- **Commits**: <sha> …`, las siguientes con un espacio delante y las de la lista de la ronda `cerrar`, `- <sha> …`) y las líneas `- **Rama**` y `- **Fusionado en …**`. Se corta cada comentario en el bloque `<!-- factory:telemetria -->`. Va como la función `z7` de abajo, que imprime solo lo que falla: sin salida, bien.

```bash
z7() {   # z7 <N>
  local t s; t=$(fabrica $1 | jq -r '.[].body|split("<!-- factory:telemetria -->")[0]')
  { grep -oP '^(- \*\*Commits\*\*: | |- )\K[0-9a-f]{7}(?= )' <<<"$t"
    grep -E '^- \*\*(Fusionado en|Rama)\*\*' <<<"$t" | grep -oP '(?<![^\s(])[0-9a-f]{7}(?=[\s,.)]|$)'
  } | sort -u | while read -r s; do gh api repos/$R/commits/$s --jq .sha >/dev/null 2>&1 || echo "Z7: el commit $s no existe"; done
  fabrica $1 | jq -r '.[].body' | grep -nE '`[0-9a-f]{7,40}`' | sed 's/^/Z7: SHA entre comillas invertidas: /'
}
```

- **Z8** · `telemetria.jsonl` del issue: cada línea es JSON válido, `vuelta` crece, cada vuelta tiene su `iniciada` y su línea final (salvo lo que el escenario rompe a propósito), ninguna línea tiene el token (9.3).

---

## A · Arranque y configuración (sin Claude)

### A1 · Configuración inválida

1. `A1=$(cfg_e2e a1 'del(.rama)' 644)`: una copia de `CFG` **sin** el campo `rama` y con permisos 644.
2. `sf_once 1 $A1`.

- [ ] Sale con código ≠ 0 y el mensaje dice que falta `rama` («falta el campo obligatorio rama», 6.1, paso 1).

3. `A1=$(cfg_e2e a1 . 644)` (con `rama` puesta otra vez y permisos 644) y `sf_once 999999 $A1`.

- [ ] Arranca y el log avisa de que el fichero no es 600 («la configuración lleva el token y no tiene permisos 600»), sin salir por eso (2.2); la vuelta acaba con salida 0 (no hay candidatos).

4. `A1=$(cfg_e2e a1 '.token="ghp_inventado0000000000000000000000000000"')` y `sf_once 999999 $A1`.

- [ ] Sale con código ≠ 0 diciendo que el token no vale («token no válido», 6.1, paso 3).

### A2 · Cerrojo: un Engine por repositorio

1. Lanzar el Engine en bucle de fondo: `lanzar_engine 999999 /tmp/e2e-$RUN-a2.log` (no hay candidatos: se queda esperando) y esperar a que arranque: `esperar_log /tmp/e2e-$RUN-a2.log "arranca la factoría"`.
2. Lanzar un segundo: `sf_once 999999`.
3. `parar_engine` (`kill -TERM` al primero y espera a que salga).

- [ ] El segundo sale enseguida con código ≠ 0 y un mensaje de cerrojo ocupado («ya hay una factoría de logongas/prueba-bucle-ralph en esta máquina», 6.1, paso 2).
- [ ] El primero sale con 0 en menos de 30 s tras la señal (`salida=0 en N s`, 6.10).
- [ ] Después, `sf_once 999999` sale con 0 (el cerrojo se ha soltado y no hay candidatos, 2.1).

### A3 · Arranque idempotente: tablero, etiqueta, clon y plantilla

1. Guardar los ids y colores de las opciones de `Status` del tablero. `gh project field-list` solo da `id` y `name`, sin colores, así que se lee con GraphQL (solo lectura): `OPC1=$(gh api graphql -f o=$O -F p=$P -f query='query($o:String!,$p:Int!){user(login:$o){projectV2(number:$p){field(name:"Status"){... on ProjectV2SingleSelectField{options{id name color}}}}}}' --jq '.data.user.projectV2.field.options[]|"\(.id) \(.name) \(.color)"')`. Tras las dos ejecuciones del paso 2 se repite la consulta (`OPC2`) y se compara con `OPC1`.
2. `sf_once 999999` dos veces, guardando el log de cada una (`sf_once 999999 | tee /tmp/e2e-$RUN-a3-1.log`, y `-2`).

- [ ] Las dos salen con 0 y el log dice que no hay issues candidatos («no hay issues»).
- [ ] El tablero usado es el n.º 2 (el que se llama como el repositorio, 6.1, paso 7), enlazado al repositorio, con las columnas `Backlog, Pendiente, Planeando, Implementando, Creando tests, Depurando, Hecho, Humano, Respondido` en ese orden, y con los mismos ids y colores que antes (`OPC1` igual que `OPC2`): el segundo arranque no cambia nada.
- [ ] Existe la etiqueta `agente trabajando` con color `D93F0B` (`gh label list -R $R --json name,color`; 6.1, paso 8).
- [ ] `$WORK/clon` existe, está en `developer` igual que `origin/developer`, sin cambios, y no tiene ramas locales `issue-*` (`git -C "$WORK/clon" status --porcelain -b` y `git -C "$WORK/clon" branch --list 'issue-*'`; 6.1, paso 4; 8.4).
- [ ] Existe la plantilla `software-factory-java-angular:<hash>` en `sbx` (`sbx template ls`) y la segunda ejecución no la reconstruye (su log no dice «construyendo la plantilla», 8.9).
- [ ] El log avisa si `persona` es la cuenta del token («persona es la cuenta del token: GitHub no le avisa de sus propias menciones», 2.2).

### A4 · Falta el skill `do-proyecto` en la rama de desarrollo

1. Crear la rama de prueba sin el skill, sin forzar nada. Si `e2e-sin-proyecto` ya existe en el remoto, se borra antes con `git push origin --delete e2e-sin-proyecto`; después se crea con un push normal (sin `-f`) desde un commit de `developer` en el que se ha quitado `.claude/skills/do-proyecto/`:

   ```bash
   clon
   [ -n "$(sha e2e-sin-proyecto)" ] && git -C "$CL" push -q origin --delete e2e-sin-proyecto
   git -C "$CL" switch -q -C e2e-sin-proyecto origin/developer \
     && git -C "$CL" rm -rq .claude/skills/do-proyecto \
     && git -C "$CL" commit -qm "e2e: sin do-proyecto" \
     && git -C "$CL" push -q origin e2e-sin-proyecto
   ```
2. `A4=$(cfg_e2e a4 '.rama="e2e-sin-proyecto"|.carpeta_trabajo=env.HOME+"/factorias/prueba-bucle-ralph-e2e-a4"')`.
3. `N=$(nuevo_issue A4 "No se debe coger" "Nada.")`, `mover $N Pendiente`, `sf_once $N $A4`.

- [ ] Sale con código 1 y el log dice con claridad que falta `do-proyecto` en `origin/e2e-sin-proyecto` (3; 2.1).
- [ ] El issue no se ha tocado: sigue en Pendiente, sin comentarios, sin etiqueta y sin rama `issue-N`.
- [ ] Al acabar: cerrar el issue (`gh issue close $N -R $R --reason "not planned"`), borrar `e2e-sin-proyecto` (`git -C "$CL" push -q origin --delete e2e-sin-proyecto`, tras un `clon`) y `rm -rf ~/factorias/prueba-bucle-ralph-e2e-a4*`.

## B · Sincronización y elección (sin Claude)

### B1 · Issue nuevo sin tarjeta

1. `N=$(nuevo_issue B1 "Sin tarjeta" "### Descripción\n\nNada.")` (sin moverlo).
2. `sf_once $N`.

- [ ] Sale con 0. `columna $N` es `Backlog` y el issue status de GitHub es Backlog (6.2, paso 3).
- [ ] No se ha cogido: sin comentarios, sin rama `issue-N`, sin sandbox, sin telemetría (5).
- [ ] Una segunda `sf_once $N` no escribe nada en GitHub (solo escribe lo que cambia): su log no tiene «issue en Backlog» ni «issue status puesto».

### B2 · Issue bloqueado

1. `Y=$(nuevo_issue B2 "Bloqueante" "Nada.")`, `X=$(nuevo_issue B2 "Bloqueado" "### Planes\n\n- [x] tareas.md")`.
2. Marcar X como bloqueado por Y (`gh api -X POST repos/$R/issues/$X/dependencies/blocked_by -F issue_id=$(gh api repos/$R/issues/$Y --jq .id)`).
3. `mover $X Pendiente`, `sf_once $X`.

- [ ] Sale con 0; el log dice que X se salta por estar bloqueado («issue saltado … motivo="bloqueado por 1 issues abiertos"», 6.2, paso 5).
- [ ] X sigue en Pendiente, sin comentarios ni rama.

### B3 · Respondido sin ronda

1. `N=$(nuevo_issue B3 "Respondido sin ronda" "Nada.")`, `mover $N Respondido`, `sf_once $N`.

- [ ] Sale con 0. Último comentario de la fábrica: `### Respuesta no recogida` con `@<persona>` y el motivo («no hay ningún comentario de la fábrica que abra una ronda»), sin marca de ronda (6.3, paso 2).
- [ ] El issue está en Humano. No hay sesiones de agente en `$WORK/issues/$N/sesiones/` y la telemetría tiene una vuelta `respuesta` (`iniciada` y final).

## C · Ronda de dudas (Humano)

Se provoca siempre con un issue **sin sección de planes**: `decidir-fase` lo manda a Humano y apunta la duda en `dudas.md` (4.3).

### C1 · Se abre la ronda

1. `N=$(nuevo_issue C1 "Página de ayuda" "### Descripción\n\nQuiero una página de ayuda.")`, `mover $N Pendiente`.
2. `sf_once $N`.

- [ ] Sale con 0.
- [ ] Existe `issue-N` en GitHub, salida de `developer` (6.2, paso 7).
- [ ] Los commits nuevos de `origin/developer..origin/issue-N` son `[Humano] ...` y **solo** tocan `agents_plans/<N>-<slug>/dudas.md` (4.7).
- [ ] Comentarios de la fábrica, en este orden: `### Fase: Humano` (con **Antes** y **Motivo**) y la ronda.
- [ ] La ronda: segunda línea `<!-- factory:humano:dudas:<N>:<SHA> -->` con `<SHA>` = `sha issue-$N` completo; tercera `### Dudas: falta tu respuesta`; mención `@<persona>`; «Cómo responder» en pasos numerados; cada duda con opciones como casillas, la recomendada la primera con «(recomendada)» y la última «Otra: la escribo en un comentario `D-nn: ...`» (6.6).
- [ ] Tarjeta en Humano, issue status *In review*; sin etiqueta; sin sandbox `${PRE}issue-$N` (6.6, la ronda lo borra).
- [ ] Telemetría: `iniciada`, una sesión `decidir-fase` con `donde: sandbox`, y la final `normal`/`bien`. En `sesiones/` están la `entrada.json` (sin comentarios que no sean de la fábrica ni marcas), el `.json`, el `.err` y el `.txt` (9.2).

### C2 · Respondido sin contestar → «Falta algo»

Ojo: en una ronda `dudas` quien decide que falta algo es el agente `respuestas-dudas`, no el Engine (6.3, paso 3; 4.6: devuelve `Humano` y su comentario tiene que empezar por `### Falta algo en tu respuesta`). Por eso esta vuelta lanza una sesión de Claude (unos 7 s) aunque no haya ninguna casilla marcada: es lo esperado, no un fallo. Solo las rondas `fallos` y `conflictos` se comprueban sin agente (6.9, 6.7).

1. Sin marcar nada: `mover $N Respondido`, `sf_once $N`.

- [ ] Último comentario de la fábrica empieza por `### Falta algo en tu respuesta`.
- [ ] La telemetría de esa vuelta (`respuesta`) tiene una sesión `respuestas-dudas` y no hay commits nuevos en `issue-N` (con `Humano` no puede haberlos, 4.6).
- [ ] `sha issue-$N` no ha cambiado; tarjeta en Humano; sin sandbox (6.3, paso 4).

### C3 · La rama ha cambiado después de la ronda → no se recoge

1. Un commit de la persona en `issue-N` (`commit_en issue-$N e2e/$RUN-c3.txt c3`).
2. `marcar_recomendadas $N`, `mover $N Respondido`, `sf_once $N`.

- [ ] `### Respuesta no recogida` diciendo que la rama ha cambiado; tarjeta en Humano; ningún commit nuevo de la fábrica; no se ha lanzado ningún agente (6.3: en `dudas` el SHA tiene que ser exacto).

### C4 · Humano → Pendiente abre otra ronda

1. `mover $N Pendiente`, `sf_once $N`.

- [ ] Nueva ronda `dudas` cuya marca lleva el SHA actual de `issue-N` (las dudas siguen abiertas en `dudas.md`).

### C5 · Respuesta válida

1. `marcar_recomendadas $N` (la opción «(recomendada)» de cada duda de la nueva ronda). Si alguna se responde con «Otra», marcarla con `marcar` y escribir un comentario `gh issue comment $N -R $R --body "D-01: <texto>"`.
2. `mover $N Respondido`, `sf_once $N`.

- [ ] Sale con 0. Commits nuevos en `issue-N` con `[Humano] Dudas resueltas...` que **solo** tocan `agents_plans/<N>-<slug>/` (4.7).
- [ ] Comentario de la fábrica que **no** empieza por `### Falta algo`, con `- **Commits**:` y los SHA, publicado después del push (Z7).
- [ ] Tarjeta en Pendiente; el sandbox `${PRE}issue-$N` sigue existiendo (6.3, paso 4).
- [ ] Telemetría: vuelta `respuesta` `bien` y sesión `respuestas-dudas`.

### C6 · Limpieza del sandbox de un issue cerrado

La limpieza de cada vuelta borra, sin subir nada, los sandboxes de los issues que ya no están en el bucle: cerrados, o con la tarjeta en Backlog, Humano, Respondido o Hecho. El de un issue abierto en Pendiente o en una fase se conserva (6.2, paso 4; `removeOutOfLoop`). Tras C5, el issue está en Pendiente y su sandbox existe: es el único momento en que se puede comprobar el borrado de un issue cerrado (en cuanto la tarjeta pasa a Respondido o a Humano, la vuelta ya lo ha borrado).

1. Antes de cerrar: `sandboxes | grep -x "${PRE}issue-$N"` imprime el sandbox (si no, C5 no ha dejado el issue en Pendiente con su sandbox: repetir C4 y C5).
2. Cerrar el issue a mano (`gh issue close $N -R $R --reason "not planned"`) y comprobar otra vez `sandboxes | grep -x "${PRE}issue-$N"`: sigue ahí, porque borrar es cosa de la vuelta del Engine, no del cierre. Después, `sf_once 999999`.

- [ ] El sandbox `${PRE}issue-$N` ya no existe tras esa vuelta (Z3; el log dice «sandbox limpio sin subir nada» con `operación=borrarlo`) y sus reglas de red tampoco (`sbx policy ls`, 8.8).

3. Dejar el issue como estaba para C7: `gh issue reopen $N -R $R` y `mover $N Pendiente` (al cerrarlo GitHub puede haber movido la tarjeta a Hecho).

### C7 · Una ronda ya aplicada no vuelve a valer

1. `mover $N Respondido`, `sf_once $N`.

- [ ] `### Respuesta no recogida` que dice que la última ronda ya se aplicó; Humano; sin agentes ni commits (6.3; decisión 40); sin sandbox `${PRE}issue-$N`.

## D · Tope de vueltas y descarte

1. `CFGD=$(cfg_e2e d '.tope_vueltas=1')`: una copia de `CFG` con `tope_vueltas: 1`.
2. `N=$(nuevo_issue D "Pie de página con la versión" "### Descripción\n\nUn pie con la versión.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
3. `sf_once $N $CFGD` dos veces.

- [ ] La primera es una vuelta normal: `### Fase: <una fase>`, tarjeta en esa fase, y si es una fase, `### Informe de vuelta · <Fase>` con los campos fijos (4.6) y SHA enlazables.
- [ ] La segunda abre la ronda `### Tope de vueltas` (marca `dudas`) con la duda `D-tope` y sus opciones (seguir otras vueltas, recomendada; cambiar el plan; cerrarlo sin fusionar; Otra), que cita la fase y el motivo del último `### Fase`; **no** lanza ningún agente en esa vuelta (sin sesiones nuevas); la final es `normal`/`bien`; tarjeta en Humano; sin sandbox (6.8).
- [ ] `D-tope` no está en `dudas.md` de `issue-N` (6.6).

4. `marcar $N "Cerrarlo sin fusionar"`, `mover $N Respondido`, `sf_once $N $CFGD`.

- [ ] Comentario `### Cerrado sin fusionar` con el bloque `<!-- factory:telemetria -->` y sus tablas (6.5).
- [ ] Tarjeta en Hecho; issue cerrado como *not planned*; la rama `issue-N` **se conserva** en GitHub; sin sandbox; `developer` no ha cambiado.

## E · Fallos y ronda `fallos` (sin Claude, salvo la última casilla de E3)

Se provoca siempre con **dos carpetas de planes** del issue en `issue-N`: es un fallo de la vuelta antes de lanzar ningún agente (4.5; 6.9).

### E1 · Tres fallos seguidos

1. `N=$(nuevo_issue E1 "Dos carpetas" "### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
2. Desde el clon de trabajo, una rama `issue-$N` con las dos carpetas: `clon && git -C "$CL" switch -q -C issue-$N origin/developer && mkdir -p "$CL/agents_plans/$N-a" "$CL/agents_plans/$N-b" && touch "$CL/agents_plans/$N-a/x.md" "$CL/agents_plans/$N-b/x.md" && git -C "$CL" add agents_plans && git -C "$CL" commit -qm "e2e: dos carpetas" && git -C "$CL" push -q origin issue-$N`.
3. `sf_once $N` tres veces (y una cuarta si la ronda no ha salido en la tercera).

- [ ] Todas salen con 0 (un fallo de la vuelta no es esperar, 2.1).
- [ ] Tras la 1.ª y la 2.ª: ningún comentario nuevo de la fábrica, la tarjeta sigue en Pendiente, telemetría con la final `fallo` y un `motivo` que habla de las carpetas; el log también lo dice (6.9).
- [ ] Al llegar a `fallos_max` (3): ronda `### Fallos: falta tu ayuda` (marca `fallos`) que dice qué ha fallado en cada intento, con `- [ ] Reintentar` y `- [ ] Cerrarlo sin fusionar`; tarjeta en Humano.
- [ ] No se ha lanzado ninguna sesión de agente (`$WORK/issues/$N/sesiones/` vacía o sin crear).

### E2 · Sin casilla → «Falta algo»

1. `mover $N Respondido`, `sf_once $N`.

- [ ] `### Falta algo en tu respuesta`; Humano; misma ronda (6.9).

### E3 · Arreglo y «Reintentar»

1. Desde el clon de trabajo, borrar `agents_plans/$N-b/` en `issue-N`: `clon && git -C "$CL" switch -q -C issue-$N origin/issue-$N && git -C "$CL" rm -rq agents_plans/$N-b && git -C "$CL" commit -qm "e2e: una carpeta" && git -C "$CL" push -q origin issue-$N` (un descendiente del SHA de la ronda vale, 6.3).
2. `marcar $N Reintentar`, `mover $N Respondido`, `sf_once $N`.

- [ ] Comentario `### Reintentar`; tarjeta en Pendiente; telemetría con vuelta `respuesta` `bien` (la cuenta de fallos vuelve a cero).
- [ ] Una `sf_once $N` más ya no falla por las carpetas (lanza `decidir-fase`, que usa Claude).

### E4 · «Cerrarlo sin fusionar» desde `fallos`

1. Repetir E1 con un issue nuevo (`E4`).
2. `marcar $N "Cerrarlo sin fusionar"`, `mover $N Respondido`, `sf_once $N`.

- [ ] `### Cerrado sin fusionar` con telemetría; Hecho; cerrado como *not planned*; rama `issue-N` conservada (6.5).

## F · Parada por señal y caída

### F1 · Ctrl+C a mitad de una fase

1. `N=$(nuevo_issue F "Contador de caracteres en el campo de tarea" "### Descripción\n\nUn contador.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
2. `lanzar_engine $N /tmp/e2e-$RUN-f.log` (deja el PID real del Engine en `EP`) y esperar en el log a que se lance un agente de fase: `esperar_log /tmp/e2e-$RUN-f.log "skill=do-factory-fase-"` (la línea es `agente lanzado tipo=fase skill=do-factory-fase-<fase>`).
3. Guardar `S=$(sha issue-$N)`. Con el agente lanzado, la orden hija existe: `pgrep -af "[s]bx --no-input exec .* ${PRE}issue-$N "` enseña una línea (la real es `sbx --no-input exec -w <workspace> <sandbox> timeout …`). Mandar la señal y medir la salida: `parar_engine INT` (imprime `salida=<código> en <s> s`).

- [ ] El proceso sale con 0 en menos de 2 minutos; no queda ningún proceso hijo suyo (el `pgrep` de antes, vacío) (6.10).
- [ ] `sha issue-$N` sigue siendo `S`: no se ha subido nada de la vuelta cortada (4.7, caso 4); no hay informe de vuelta nuevo.
- [ ] Telemetría: la final de esa vuelta es `cortada`. Sin etiqueta en el issue.

4. `sf_once $N`.

- [ ] El log dice que la limpieza del arranque devuelve el sandbox a `origin/issue-N` y la vuelta se repite con un número de vuelta mayor; la vuelta `cortada` no cuenta como fallo.

### F2 · Caída del Engine (`kill -9`)

Una caída no deja línea final: la vuelta cortada es una línea `iniciada` sin su final en `telemetria.jsonl`. Nadie la reescribe ni la apunta en el log: el motivo `vuelta cortada` solo lo calcula la cuenta de fallos (`telemetry.ConsecutiveFailures`) cuando la vuelta siguiente la mira para compararla con `fallos_max` (9.3; 6.2, paso 12).

1. Con el mismo issue de vuelta en Pendiente o en una fase (el de F1; **no se pasa la P0 entre F1 y F2**, porque cierra los issues de prueba abiertos): `S=$(sha issue-$N)`, `lanzar_engine $N /tmp/e2e-$RUN-f2.log`, `esperar_log /tmp/e2e-$RUN-f2.log "agente lanzado"`, y matar al Engine y a lo que haya lanzado: `kill -KILL $EP; pkill -KILL -f "[s]bx --no-input exec .* ${PRE}issue-$N "`. Guardar `T=$(tele $N | wc -l)` y `V=$(tele $N | jq -s 'map(.vuelta)|max')`.

- [ ] La última vuelta (`V`) tiene su línea `iniciada` y ninguna final: `tele $N | jq -c "select(.vuelta==$V and .sesion==\"vuelta\")"` enseña solo la línea `iniciada` (puede haber líneas de sesión de esa vuelta, pero ninguna de `sesion` `vuelta` con otro `resultado`).

2. `sf_once 999999`.

- [ ] Ese arranque quita la etiqueta `agente trabajando` del issue (6.1, paso 10) y no sube nada del sandbox: `sha issue-$N` sigue siendo `S`.
- [ ] No toca la telemetría: `tele $N | wc -l` sigue siendo `T`, y la `iniciada` de `V` sigue sin final.

3. `sf_once $N` (la vuelta siguiente del issue; lanza Claude como el paso 4 de F1).

- [ ] La vuelta nueva lleva un número mayor que `V` (la cortada no repite número) y la `iniciada` de `V` sigue sin final.

Que la cortada cuente como fallo no se ve en una vuelta que va bien: allí la cuenta empieza de cero. Se ve cuando el issue llega a `fallos_max` fallos seguidos con la cortada dentro, y eso lo monta F3.

### F3 · La caída cuenta como fallo en la ronda `fallos`

Con `fallos_max` 3, una caída más dos fallos seguidos dan la ronda `### Fallos: falta tu ayuda` con la cortada en su tabla (9.3; 6.2, paso 12; decisión 49). El montaje es mecánico: la caída es real (la misma de F2) y los dos fallos son los de E1 (dos carpetas de planes, que hacen fallar la vuelta antes de lanzar ningún agente), con un issue propio.

1. `N=$(nuevo_issue F3 "Contador de caracteres en el campo de tarea" "### Descripción\n\nUn contador.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
2. La caída, con el agente de la primera vuelta lanzado: `lanzar_engine $N /tmp/e2e-$RUN-f3.log`, `esperar_log /tmp/e2e-$RUN-f3.log "agente lanzado"` y `kill -KILL $EP; pkill -KILL -f "[s]bx --no-input exec .* ${PRE}issue-$N "`. Comprobar que `issue-N` ya existe en GitHub (`[ -n "$(sha issue-$N)" ]`; la rama se crea antes del primer agente, 6.2, paso 7). Guardar `V=$(tele $N | jq -s 'map(.vuelta)|max')` y `A=$(ls "$WORK/issues/$N/sesiones" 2>/dev/null | wc -l)`.

- [ ] Como en F2: la `iniciada` de `V` no tiene final (`tele $N | jq -c "select(.vuelta==$V and .sesion==\"vuelta\")"` enseña solo la `iniciada`).

3. Las dos carpetas de planes en `issue-N`, encima de lo que haya (como E1, pero desde `origin/issue-$N`, que puede no tener ya ninguna carpeta; antes, guardar `C=$(fabrica $N | jq length)`): `clon && git -C "$CL" switch -q -C issue-$N origin/issue-$N && mkdir -p "$CL/agents_plans/$N-a" "$CL/agents_plans/$N-b" && touch "$CL/agents_plans/$N-a/x.md" "$CL/agents_plans/$N-b/x.md" && git -C "$CL" add agents_plans && git -C "$CL" commit -qm "e2e: dos carpetas" && git -C "$CL" push -q origin issue-$N`.
4. `sf_once $N` (el primer fallo; la cuenta es la cortada y este: dos).

- [ ] Sale con 0, sin comentario nuevo de la fábrica (`fabrica $N | jq length` sigue siendo `C`), tarjeta en Pendiente, y la telemetría de la vuelta `V+1` acaba en `fallo` con un `motivo` que habla de las carpetas. Sin ronda `fallos`.

5. `sf_once $N` otra vez (el segundo fallo; la cuenta es tres).

- [ ] Sale con 0 y el log dice «fallos seguidos: se abre la ronda fallos» con `fallos=3`. Última ronda de la fábrica con marca `fallos` (`ronda $N | jq -r '.body|split("\n")[1]'`) y tarjeta en Humano.
- [ ] La tabla de la ronda tiene tres filas, la de la caída con el motivo `vuelta cortada` (vuelta `V`) y las otras dos con el motivo de las carpetas: `ronda $N | jq -r .body | grep -E '^\| [0-9]+ \|'` enseña `| V | … | vuelta cortada |` y dos filas `| … | varias carpetas de planes |`.
- [ ] Las dos vueltas no lanzaron ningún agente: `ls "$WORK/issues/$N/sesiones" 2>/dev/null | wc -l` sigue siendo `A`.

Al acabar, el issue queda en Humano y lo cierra la P0 siguiente. Otros dos casos no se montan aquí y los cubren los tests del Engine: «fallos_max fallos seguidos con la cortada al final» (la vuelta siguiente no lanza el agente y abre la ronda, `afterCut`) en `TestTurnCutByACrash` (`internal/factory/cleanup_test.go`), y la ronda con la fila `vuelta cortada` en `TestFailuresRoundWithACutTurn` (`internal/factory/failures_test.go`).

## G · Seguridad del sandbox

G abre su propio issue y deja vivo su sandbox, así que se puede lanzar tras una P0 y sin F.

1. `N=$(nuevo_issue G "Contador de caracteres en el campo de tarea" "### Descripción\n\nUn contador.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`, `sf_once $N`.
2. Comprobar que el sandbox existe: `sandboxes | grep -x "${PRE}issue-$N"`. Si la vuelta ha acabado en una ronda (Humano), la ronda lo ha borrado y no hay nada que probar: repetir G con otro issue.

Con ese sandbox (los `sbx exec` son órdenes sueltas, sin shell: lo que lleva `~` va entre comillas simples y dentro de `sh -c`):

- [ ] `sbx exec ${PRE}issue-$N curl -sS -m 15 -o /dev/null -w '%{http_code}' https://api.github.com` imprime `403`: GitHub denegado por el sandbox (8.2). Ojo: sin `-f`, `curl` sale con 0 aunque dé 403; lo que vale es el código HTTP, y ni `000` (sin red) ni `200` valen.
- [ ] `sbx exec ${PRE}issue-$N git -C "$WORK/clon" ls-remote origin` falla (código ≠ 0, «Blocked by local rule … 403»): el sandbox no llega a GitHub ni tiene token. Y `sbx exec ${PRE}issue-$N sh -c 'ls -d ~/.config/gh ~/.git-credentials'` dice que no existen.
- [ ] `sbx exec ${PRE}issue-$N sh -c 'ls ~/.claude/skills; ls -d ~/factory/entrada.json'` tiene los `do-factory-*` del Brain y `~/factory/entrada.json` existe **fuera** del clon (8.3).
- [ ] `sbx secret ls -g` no tiene el secreto `github` (o el log lo avisa al arrancar, 6.1, paso 6).
- [ ] Ninguna sesión de `$WORK/issues/$N/sesiones/` tiene un `git push` que haya funcionado ni una respuesta de `api.github.com` (`grep -lE 'git push|api\.github\.com' "$WORK"/issues/$N/sesiones/*`: si sale algún fichero, mirar que no sea un push que funcionó ni una respuesta de GitHub).

Al acabar: cerrar el issue (`gh issue close $N -R $R --reason "not planned"`) y `sf_once 999999` (Z3).

## H · Recorrido completo y cierre

Es el escenario caro: lleva un issue pequeño de Pendiente a Hecho con el Engine en bucle. Tope de tiempo: 4 horas; si no llega, el escenario falla.

Con el Engine en bucle, después de mover una tarjeta a Respondido (o a Pendiente) el Engine puede tardar hasta `espera_min` (5 minutos, `no hay issues espera=5m0s`) en verlo, más los 20 s entre vueltas: los `esperar_*` no deben darlo por perdido antes (por defecto esperan hasta 1 hora).

1. `N=$(nuevo_issue H "Subtítulo en la página principal" "### Descripción\n\nAñade debajo del título de la página principal el subtítulo «Prueba $RUN» en gris.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
2. `D0=$(sha developer)` (ya lo dejó la P0). Lanzar `lanzar_engine $N /tmp/e2e-$RUN-h.log`.
3. Si sale una ronda `dudas`, contestar la opción recomendada de cada duda y mover a Respondido (como en C5: `marcar_recomendadas $N`, `mover $N Respondido`).
4. Esperar a la ronda `### Terminado: falta tu revisión` (`cerrar`) y, mientras se espera, mirar el issue status con `gh`, solo en lectura: `esperar_ronda_con_status` anota cada ~10 s una línea `columna|issue status` en `/tmp/e2e-$RUN-h-status.txt`. Como H puede pasar por rondas `dudas`, la espera se hace en trozos de 60 s y entre trozo y trozo se contesta la ronda `dudas` si ha salido (con un tope de 4 horas):

   ```bash
   ST=/tmp/e2e-$RUN-h-status.txt; : > "$ST"; FIN=$((SECONDS+14400))
   until esperar_ronda_con_status $N cerrar "$ST" 60; do
     [ $SECONDS -lt $FIN ] || { echo "H: pasaron 4 horas"; break; }
     esperar_ronda $N dudas 10 && { marcar_recomendadas $N; mover $N Respondido; }
   done
   ```

- [ ] Cada vuelta deja `### Fase: <fase>` y, si es una fase, su `### Informe de vuelta · <Fase>` con Unidad, Hecho, Queda, Compila, Tests, Ha surgido y Commits; los commits del informe están en `origin/issue-N` y se publicó después del push (6.2, pasos 10-11; 4.6).
- [ ] La tarjeta solo pisa Pendiente, las fases del Brain y Humano (las columnas distintas de `$ST`: `cut -d'|' -f1 "$ST" | sort | uniq -c`; el log del Engine lo dice también: `issue movido columna=…`).
- [ ] El issue status es *In progress* en las fases (5; se mira durante la espera, porque después ya no se ve): en `$ST`, `grep -E '^(Planeando|Implementando|Creando tests|Depurando)\|' "$ST" | grep -v '|In progress$'` no imprime nada, y cada fase por la que pasó el issue (las de sus `### Fase:`) sale al menos una vez en `$ST` (`cut -d'|' -f1 "$ST" | sort | uniq -c`); y `grep '^Humano|' "$ST" | grep -v '|In review$'` tampoco imprime nada. Cada muestra sale de `gh api repos/$R/issues/$N --jq '.status.name'` (`estado_gh $N`) y de la columna (`columna $N`).
- [ ] Los SHA de **todos** los informes siguen dentro de `issue-N` (la historia solo avanza, decisión 39).
- [ ] Antes de la ronda `cerrar`: `### Verificación` con **Rama** `issue-N en <sha>` y **Resultado** bien (6.4).
- [ ] La ronda `cerrar`: marca `cerrar` con el SHA de `issue-N`, enlace `compare/developer...issue-N`, lista de commits, `diff --stat`, el mensaje de la fusión, `- [ ] Acepto cerrar` y `- [ ] Que la fábrica siga (lo explico en un comentario)`; sin sandbox de issue ni de verificación.

5. Un commit de la persona en `developer` que no choca (`commit_en developer e2e/$RUN-h.txt h`). Guardar `D1=$(sha developer)`.
6. Guardar `B=$(sha issue-$N)` y traerla (`clon`), `marcar $N "Acepto cerrar"`, `mover $N Respondido` y esperar a que el issue se cierre: `esperar_cierre $N`.

- [ ] En `developer` hay **un** commit nuevo `feat(#N): <título exacto del issue>` encima de `D1`, con el autor de `git_autor` de `CFG` o, si no lo lleva, el de la cuenta del token (su nombre y su correo `noreply` de GitHub, 2.2), que incluye `agents_plans/<N>-<slug>/telemetria.jsonl` (6.5, paso 2). Se mira con `git -C "$CL" log D1..origin/developer --format='%h %an <%ae> %s'` tras un `clon`.
- [ ] `D0` y `D1` son antecesores del `developer` final (Z4); la diferencia entre `issue-N` (`B`) y el `developer` final, sin lo que puso la persona (`git -C "$CL" diff --stat $B origin/developer -- . ':!e2e'`), es solo la telemetría.
- [ ] Comentario `### Cerrado` con **Fusionado en `developer`** y el SHA, **Red de seguridad** bien, **Rama** `issue-N` borrada, y el bloque `<!-- factory:telemetria -->` con las tablas por sesión, fase y modelo y el JSON plegado (9.4).
- [ ] La rama `issue-N` ya no existe en GitHub; sin sandboxes del issue ni de verificación; tarjeta en Hecho; issue cerrado como completado y **después** del comentario «Cerrado» (6.5, paso 6).
- [ ] La telemetría tiene una línea por sesión (`decidir-fase`, `do-factory-fase-*`, `respuestas-cerrar`), las de `red de seguridad` con `donde: verificar` y las de `vuelta`.

7. `parar_engine` (`kill -TERM`; puede ser en otra orden de shell que la que lanzó el Engine, con `EP` guardado).

- [ ] Imprime `salida=0 en N s`: el código lo lee de `/tmp/e2e-engine-$EP.rc`, que dejó el subshell de `lanzar_engine` al acabar el Engine (6.10).

## I · La red de seguridad del cierre falla

1. Llevar un issue nuevo (`I`, como el de H con otro subtítulo) hasta la ronda `cerrar` (pasos 1-4 de H) y parar el Engine en bucle (`parar_engine`): los `sf_once` de abajo necesitan el cerrojo.
2. (El arreglo del agente de Depurando entra en `developer` con el squash, y con él el fichero `E2eRoto<RUN>.java` ya compilable: es lo que pide el escenario y no hay limpieza posible sin tocar `developer`; la basura de prueba que queda lleva `RUN` en el nombre, regla 4.) Un commit de la persona en `issue-N` que no compila (`commit_en issue-$N servidor/src/main/java/E2eRoto$RUN.java 'class E2eRoto {'`: la llave sin cerrar) y push (un descendiente vale en `cerrar`, 6.3). Guardar `D=$(sha developer)`.
3. `marcar $N "Acepto cerrar"`, `mover $N Respondido`, `sf_once $N`.

- [ ] Comentario `### Verificación` con **Rama** `developer` con el squash y **Resultado** falla con las últimas líneas de la salida (sin `<!--`) (6.5, paso 3).
- [ ] `sha developer` sigue siendo `D`: el squash no se ha subido. `$WORK/clon` está en `developer` igual que `origin/developer`.
- [ ] El issue sigue abierto, en Pendiente, con la rama `issue-N`.

4. `mover $N Respondido`, `sf_once $N`.

- [ ] `### Respuesta no recogida`: la ronda ya se usó (el `### Verificación` la cierra, 6.3).

5. `mover $N Pendiente` (tras «Respuesta no recogida» la tarjeta está en Humano y la fábrica no la coge), `lanzar_engine $N /tmp/e2e-$RUN-i.log` y esperar a la nueva ronda `cerrar` (`esperar_ronda $N cerrar`).

- [ ] La fábrica arregla la compilación (pasa por Depurando o la fase que toque) y vuelve a `### Verificación` bien y a la ronda `cerrar`.

6. `marcar $N "Acepto cerrar"`, `mover $N Respondido` y esperar al cierre (`esperar_cierre $N`): las mismas comprobaciones que el paso 6 de H. Después, `parar_engine`.

## J · Conflicto al cerrar y ronda `conflictos`

Se provoca en el cierre porque ahí no hay agente `fusionar` y el conflicto llega siempre a la persona (6.5, paso 1).

1. Crear `e2e/<RUN>-j.txt` con `base` en `developer`: `commit_en developer e2e/$RUN-j.txt base`.
2. Llevar un issue nuevo (`J`) hasta la ronda `cerrar` (pasos 1-4 de H) y parar el Engine en bucle (`parar_engine`): los `sf_once` de abajo necesitan el cerrojo.
3. En `issue-N`, cambiar `e2e/<RUN>-j.txt` a `issue` (`commit_en issue-$N e2e/$RUN-j.txt issue`); en `developer`, a `desarrollo` (`commit_en developer e2e/$RUN-j.txt desarrollo`). Guardar `DJ=$(sha developer)`.
4. `marcar $N "Acepto cerrar"`, `mover $N Respondido`, `sf_once $N`.

- [ ] Ronda `### Conflicto: falta tu ayuda` con marca `<!-- factory:humano:conflictos:<N>:<SHA issue-N>:<DJ> -->`, el fichero `e2e/<RUN>-j.txt` en la lista, los pasos de git a mano con `git merge <DJ>`, `- [ ] Ya está resuelto` y `- [ ] Cerrarlo sin fusionar` (6.6).
- [ ] `developer` sigue en `DJ`; el issue está en Humano y abierto.

5. Sin marcar nada: `mover $N Respondido`, `sf_once $N`.

- [ ] `### Falta algo en tu respuesta`; Humano; misma ronda (6.7).

6. Resolver mal, como dice la ronda: `clon && git -C "$CL" switch -q -C issue-$N origin/issue-$N && git -C "$CL" merge -q $DJ` (queda en conflicto), y subir el fichero con los bloques de conflicto dentro: `git -C "$CL" add e2e/$RUN-j.txt && git -C "$CL" commit -qm "e2e: conflicto sin resolver" && git -C "$CL" push -q origin issue-$N`. `marcar $N "Ya está resuelto"`, `mover $N Respondido`, `sf_once $N`.

- [ ] Comentario `### Falta algo en tu conflicto` que dice que quedan marcas de conflicto en `e2e/<RUN>-j.txt`; Humano; misma ronda; no se ha lanzado ningún agente (6.7, paso 4).

7. Resolver bien: `printf 'resuelto\n' > "$CL/e2e/$RUN-j.txt" && git -C "$CL" commit -qam "e2e: conflicto resuelto" && git -C "$CL" push -q origin issue-$N`. `mover $N Respondido`, `sf_once $N` (la casilla ya está marcada).

- [ ] Comentario `### Conflicto recogido`; tarjeta en Pendiente; ningún agente en esa vuelta (6.7, paso 3).

8. `lanzar_engine $N /tmp/e2e-$RUN-j.log` y esperar a la nueva ronda `cerrar` (`esperar_ronda $N cerrar`), `marcar $N "Acepto cerrar"`, `mover $N Respondido` y esperar al cierre (`esperar_cierre $N`); después, `parar_engine`.

- [ ] Las mismas comprobaciones que el paso 6 de H; en `developer`, `e2e/<RUN>-j.txt` queda como lo resolvió la persona.

## K · Conflicto al traer la rama de desarrollo (con agente `fusionar`)

El resultado depende del agente, así que se comprueban las dos salidas válidas.

1. Crear `e2e/<RUN>-k.txt` con `base` en `developer`: `commit_en developer e2e/$RUN-k.txt base`.
2. `N=$(nuevo_issue K "Texto de bienvenida" "### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
3. Crear `issue-N` desde `developer` con el fichero cambiado a `issue` (`commit_en issue-$N e2e/$RUN-k.txt issue developer`) y, en `developer`, cambiarlo a `desarrollo` (`commit_en developer e2e/$RUN-k.txt desarrollo`).
4. `sf_once $N`.

- [ ] Se lanza una sesión `fusionar` (telemetría y `sesiones/`).
- [ ] **O** resuelto: `### Informe de vuelta · Fusionando` con «conflicto resuelto: e2e/<RUN>-k.txt»; `origin/issue-N` contiene el `developer` de entonces; sin bloques de conflicto en el fichero; la vuelta sigue con `decidir-fase`.
- [ ] **O** sin resolver: `### Informe de vuelta · Fusionando` con «conflicto sin resolver» y la ronda `conflictos` con los dos SHA en la marca; `origin/issue-N` sin merge a medias ni bloques de conflicto; sin sandbox.
- [ ] En los dos casos, nada de `.claude/skills/do-proyecto/` ha cambiado (Z5).

5. En otra vuelta sin conflicto: un commit en `developer` que no choca (`commit_en developer e2e/$RUN-k2.txt k2`), y con el issue en el bucle (en una fase, no en Humano), `sf_once $N`. Si K4 acabó en la ronda `conflictos`, el issue está en Humano y no se coge: este paso no se puede hacer (no es un fallo); se resuelve el conflicto como en J, pasos 6-7, y se sigue.

- [ ] El Engine hace el merge en el host, con el autor de `git_autor` de `CFG` o, si no lo lleva, el de la cuenta del token (2.2), y lo sube a `issue-N` sin lanzar `fusionar` (6.2, paso 8): el log dice «rama de desarrollo fusionada en el host» y no hay sesión `fusionar` nueva.

Al acabar: cerrar el issue (`gh issue close $N -R $R --reason "not planned"`) y `sf_once 999999`.

---

## Cómo se da por cumplido

- [x] P0 y los escenarios A, B, C, D, E, F, G, H, I, J y K pasan con todas sus casillas, más Z1-Z8 tras cada uno (ejecuciones 2 y 3).
- [x] Se han lanzado **dos veces seguidas** completos (o, como mínimo, A-G dos veces seguidas y H una vez después de otra ejecución cortada a medias) sin tocar nada a mano entre una y otra salvo la P0: así se comprueba que se pueden repetir.
- [x] Para cada escenario que falle se apunta qué casilla y la línea del log, el comentario o la línea de telemetría que lo muestra.

Coste aproximado: A, B, E (salvo la última casilla de E3) y P0 no lanzan Claude; C, D, F, G y K lanzan pocas sesiones; H, I y J llevan cada uno un issue entero hasta Hecho.
