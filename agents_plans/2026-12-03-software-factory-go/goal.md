# Objetivo: la Software Factory pasa los escenarios de punta a punta

La fábrica está terminada cuando **todos los escenarios de este fichero pasan** contra GitHub, sbx y Claude de verdad, sobre el repositorio [logongas/prueba-bucle-ralph](https://github.com/logongas/prueba-bucle-ralph) y su tablero [Projects v2 n.º 2](https://github.com/users/logongas/projects/2) («prueba-bucle-ralph»).

Cada escenario crea sus propios issues, mueve las tarjetas como lo haría la persona, lanza el Engine y comprueba lo que se ve en GitHub, en git, en sbx y en la carpeta de trabajo. Lo que se espera sale de [`especificacion.md`](../agents_plans/2026-12-03-software-factory-go/especificacion.md); entre paréntesis va la sección que lo dice.

## Reglas para que se puedan repetir

Los escenarios se pueden lanzar las veces que haga falta, en cualquier orden y sea cual sea el estado en que los dejó una ejecución anterior (también una cortada a medias):

1. **Antes de cada escenario se pasa la preparación común (P0)**. Para cualquier Engine de la factoría que siga vivo y cierra todo lo que dejaron ejecuciones anteriores.
2. **Nada depende de números de issue fijos**: cada escenario crea issues nuevos con el título `[e2e:<escenario>] <RUN> ...`, donde `RUN` es la fecha y hora de la ejecución. Los números se leen de lo que devuelve `gh issue create`.
3. **El Engine solo trabaja el issue del escenario**: se lanza siempre con `-i <N>`.
4. **Los ficheros que crea la prueba en las ramas llevan `RUN` en el nombre** (`e2e/<RUN>-*.txt`, `servidor/src/main/java/E2eRoto<RUN>.java`): nunca chocan con los de otra ejecución.
5. **La prueba nunca fuerza nada en `developer`** (solo hace pushes de avance rápido, como la fábrica). La única rama que la prueba rehace es `e2e-sin-proyecto`, que solo existe para el escenario A4.
6. **Lo que dependa del criterio de un agente se comprueba por invariantes**, no por el camino exacto: qué columnas puede pisar, qué ficheros pueden tocar sus commits, en qué orden van los comentarios. Donde hace falta un resultado fijo, se provoca de forma mecánica (un issue sin lista de planes va siempre a Humano, dos carpetas de planes son siempre un fallo, un fichero que no compila hace fallar siempre la red de seguridad, un conflicto en un fichero que solo toca la prueba es siempre un conflicto).
7. **Un escenario que falla a medias no deja basura que estorbe**: la P0 de la siguiente ejecución lo limpia.

## Entorno

| Variable | Valor |
| --- | --- |
| `SF` | Binario del Engine compilado desde `engine/` |
| `CFG` | `~/factorias/prueba-bucle-ralph.json` (permisos 600): `repositorio: logongas/prueba-bucle-ralph`, `brain: java-angular`, `rama: developer`, `wiki: agents_wiki`, `planes: agents_plans`, `red: ["**"]`, `carpeta_trabajo: ~/factorias/prueba-bucle-ralph`, token clásico con `repo`, `project` y `workflow` |
| `WORK` | El `carpeta_trabajo` de `CFG` |
| `R`, `O`, `P` | `logongas/prueba-bucle-ralph`, `logongas`, `2` |
| `RUN` | `$(date +%Y%m%d-%H%M%S)`, uno por ejecución |
| `PRE` | Prefijo de los sandboxes: `logongas-prueba-bucle-ralph-$(printf %s logongas/prueba-bucle-ralph \| sha256sum \| cut -c1-6)-` (8.1) |

La persona que prueba usa `gh` y `git` en su máquina, con una cuenta con permiso de escritura (puede ser la del token: sus comentarios sin la marca cuentan como de la persona, 2.2). El `do-proyecto` de ejemplo tiene que estar en `developer` (tarea 39, paso 1).

### Utilidades

```bash
R=logongas/prueba-bucle-ralph; O=logongas; P=2
PID=$(gh project view $P --owner $O --format json --jq .id)
FID=$(gh project field-list $P --owner $O --format json --jq '.fields[]|select(.name=="Status").id')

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
marcar() {        # marcar <N> <texto de la casilla>  → marca la casilla en la última ronda
  local c; c=$(fabrica $1 | jq '[.[]|select(.body|split("\n")[1]|startswith("<!-- factory:humano:"))][-1]')
  gh api -X PATCH "repos/$R/issues/comments/$(jq -r .id <<<"$c")" \
     -f body="$(jq -r .body <<<"$c" | sed "s/- \[ \] $2/- [x] $2/")" >/dev/null
}
sha() { git ls-remote "https://github.com/$R" "refs/heads/$1" | cut -f1; }   # sha <rama>
tele() { jq -c . "$WORK/issues/$1/telemetria.jsonl"; }                         # tele <N>
sandboxes() { sbx ls | grep -o "${PRE}[a-z0-9-]*" | sort -u; }
sf_once() { "$SF" --config "${2:-$CFG}" --run-once -i "$1"; echo "salida=$?"; }
```

Un clon de trabajo de la persona, para los pushes de la prueba: `git clone https://github.com/$R /tmp/e2e-$RUN && cd /tmp/e2e-$RUN`.

## P0 · Preparación común (antes de cada escenario)

1. `pkill -TERM -f "software-factory --config"` y esperar a que no quede ninguno (si en 120 s sigue vivo, `-KILL`).
2. Cerrar como *not planned* todos los issues abiertos cuyo título empieza por `[e2e:`, mover su tarjeta a Hecho y borrar sus ramas remotas `issue-N`.
3. `rm -f ~/factorias/*-e2e-*.json` (las configuraciones derivadas de los escenarios).
4. Comprobar que no queda ningún issue abierto en el repositorio que no sea de la prueba: si lo hay, **parar y preguntar** (la prueba no toca trabajo de verdad).
5. Generar un `RUN` nuevo.

Los sandboxes de los issues que se han cerrado no se borran a mano: los borra la limpieza del Engine en la primera vuelta del escenario (6.1, paso 10; 6.2, paso 4). Que lo haga es parte de lo que se comprueba (Z3).

## Comprobaciones que valen tras cada escenario (Z)

- **Z1** · Ningún issue del repositorio tiene la etiqueta `agente trabajando` (6.2, paso 12).
- **Z2** · El token no está en ninguna parte de `WORK` (`grep -rF "$TOKEN" "$WORK"` sin resultados) ni en `$WORK/clon/.git/config` ni en la URL de `origin` (2.2).
- **Z3** · Tras una vuelta del Engine, no queda ningún sandbox `${PRE}issue-N` de un issue cerrado, en Backlog, Humano, Respondido o Hecho, ni ningún `${PRE}verificar-*` (6.2, paso 4; 8.7).
- **Z4** · `developer` solo ha avanzado: el SHA de `developer` del principio del escenario es antecesor del del final (`git merge-base --is-ancestor`).
- **Z5** · Ningún commit de la fábrica ni de sus agentes en `issue-N` toca `.claude/skills/do-proyecto/` (`git log origin/developer..origin/issue-N --format='%an %s' -- .claude/skills/do-proyecto` sin commits que no sean de la prueba) (4.7).
- **Z6** · Todo comentario de la fábrica empieza por `<!-- factory -->`; las rondas llevan la marca en la segunda línea y el título en la tercera; ningún comentario tiene otro `<!--` fuera de las marcas y del bloque `<!-- factory:telemetria -->` (7).
- **Z7** · Cada SHA citado en un comentario de la fábrica existe en GitHub (`gh api repos/$R/commits/<sha>`) y va sin comillas invertidas (4.6, 7).
- **Z8** · `telemetria.jsonl` del issue: cada línea es JSON válido, `vuelta` crece, cada vuelta tiene su `iniciada` y su línea final (salvo lo que el escenario rompe a propósito), ninguna línea tiene el token (9.3).

---

## A · Arranque y configuración (sin Claude)

### A1 · Configuración inválida

1. Copiar `CFG` en `~/factorias/prueba-bucle-ralph-e2e-a1.json` **sin** el campo `rama` y con permisos 644.
2. `sf_once 1 ~/factorias/prueba-bucle-ralph-e2e-a1.json`.

- [ ] Sale con código ≠ 0 y el mensaje dice que falta `rama` (6.1, paso 1).
- [ ] Con `rama` puesta otra vez y permisos 644, arranca y el log avisa de que el fichero no es 600, sin salir por eso (2.2).
- [ ] Con un token inventado, sale con código ≠ 0 diciendo que el token no vale (6.1, paso 3).

### A2 · Cerrojo: un Engine por repositorio

1. Lanzar el Engine en bucle de fondo: `"$SF" --config $CFG -i 999999 &` (no hay candidatos: se queda esperando).
2. Lanzar un segundo: `sf_once 999999`.
3. `kill -TERM` al primero.

- [ ] El segundo sale enseguida con código ≠ 0 y un mensaje de cerrojo ocupado (6.1, paso 2).
- [ ] El primero sale con 0 en menos de 30 s tras la señal (6.10).
- [ ] Después, `sf_once 999999` sale con 0 (el cerrojo se ha soltado y no hay candidatos, 2.1).

### A3 · Arranque idempotente: tablero, etiqueta, clon y plantilla

1. Guardar los ids y colores de las opciones de `Status` del tablero.
2. `sf_once 999999` dos veces.

- [ ] Las dos salen con 0 y el log dice que no hay issues candidatos.
- [ ] El tablero usado es el n.º 2 (el que se llama como el repositorio, 6.1, paso 7), enlazado al repositorio, con las columnas `Backlog, Pendiente, Planeando, Implementando, Creando tests, Depurando, Hecho, Humano, Respondido` en ese orden, y con los mismos ids que antes: el segundo arranque no cambia nada.
- [ ] Existe la etiqueta `agente trabajando` con color `D93F0B` (6.1, paso 8).
- [ ] `$WORK/clon` existe, está en `developer` igual que `origin/developer`, sin cambios, y no tiene ramas locales `issue-*` (6.1, paso 4; 8.4).
- [ ] Existe la plantilla `software-factory-java-angular:<hash>` en `sbx` y la segunda ejecución no la reconstruye (8.9).
- [ ] El log avisa si `persona` es la cuenta del token (2.2).

### A4 · Falta el skill `do-proyecto` en la rama de desarrollo

1. Rehacer la rama de prueba sin el skill: borrar `e2e-sin-proyecto` en GitHub si existe y crearla desde un commit de `developer` en el que se ha quitado `.claude/skills/do-proyecto/` (desde el clon de trabajo: `git switch -C e2e-sin-proyecto origin/developer && git rm -r .claude/skills/do-proyecto && git commit -m "e2e: sin do-proyecto" && git push -f origin e2e-sin-proyecto`).
2. Copiar `CFG` en `~/factorias/prueba-bucle-ralph-e2e-a4.json` con `rama: e2e-sin-proyecto` y `carpeta_trabajo: ~/factorias/prueba-bucle-ralph-e2e-a4`.
3. `N=$(nuevo_issue A4 "No se debe coger" "Nada.")`, `mover $N Pendiente`, `sf_once $N ~/factorias/prueba-bucle-ralph-e2e-a4.json`.

- [ ] Sale con código 1 y el log dice con claridad que falta `do-proyecto` en `origin/e2e-sin-proyecto` (3; 2.1).
- [ ] El issue no se ha tocado: sigue en Pendiente, sin comentarios, sin etiqueta y sin rama `issue-N`.
- [ ] Al acabar: cerrar el issue, borrar `e2e-sin-proyecto` y `~/factorias/prueba-bucle-ralph-e2e-a4*`.

## B · Sincronización y elección (sin Claude)

### B1 · Issue nuevo sin tarjeta

1. `N=$(nuevo_issue B1 "Sin tarjeta" "### Descripción\n\nNada.")` (sin moverlo).
2. `sf_once $N`.

- [ ] Sale con 0. `columna $N` es `Backlog` y el issue status de GitHub es Backlog (6.2, paso 3).
- [ ] No se ha cogido: sin comentarios, sin rama `issue-N`, sin sandbox, sin telemetría (5).
- [ ] Una segunda `sf_once $N` no escribe nada en GitHub (solo escribe lo que cambia).

### B2 · Issue bloqueado

1. `Y=$(nuevo_issue B2 "Bloqueante" "Nada.")`, `X=$(nuevo_issue B2 "Bloqueado" "### Planes\n\n- [x] tareas.md")`.
2. Marcar X como bloqueado por Y (`gh api -X POST repos/$R/issues/$X/dependencies/blocked_by -F issue_id=$(gh api repos/$R/issues/$Y --jq .id)`).
3. `mover $X Pendiente`, `sf_once $X`.

- [ ] Sale con 0; el log dice que X se salta por estar bloqueado (6.2, paso 5).
- [ ] X sigue en Pendiente, sin comentarios ni rama.

### B3 · Respondido sin ronda

1. `N=$(nuevo_issue B3 "Respondido sin ronda" "Nada.")`, `mover $N Respondido`, `sf_once $N`.

- [ ] Sale con 0. Último comentario de la fábrica: `### Respuesta no recogida` con `@<persona>` y el motivo (no hay ronda), sin marca de ronda (6.3, paso 2).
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

1. Sin marcar nada: `mover $N Respondido`, `sf_once $N`.

- [ ] Último comentario de la fábrica empieza por `### Falta algo en tu respuesta`.
- [ ] `sha issue-$N` no ha cambiado; tarjeta en Humano; sin sandbox (6.3, paso 4).

### C3 · La rama ha cambiado después de la ronda → no se recoge

1. Desde el clon de trabajo, un commit en `issue-N` (`e2e/<RUN>-c3.txt`) y push.
2. `marcar $N "<texto de la opción recomendada>"`, `mover $N Respondido`, `sf_once $N`.

- [ ] `### Respuesta no recogida` diciendo que la rama ha cambiado; tarjeta en Humano; ningún commit nuevo de la fábrica; no se ha lanzado ningún agente (6.3: en `dudas` el SHA tiene que ser exacto).

### C4 · Humano → Pendiente abre otra ronda

1. `mover $N Pendiente`, `sf_once $N`.

- [ ] Nueva ronda `dudas` cuya marca lleva el SHA actual de `issue-N` (las dudas siguen abiertas en `dudas.md`).

### C5 · Respuesta válida

1. Marcar la opción recomendada de cada duda de la nueva ronda y escribir un comentario `D-01: <texto>` si alguna se responde con «Otra».
2. `mover $N Respondido`, `sf_once $N`.

- [ ] Sale con 0. Commits nuevos en `issue-N` con `[Humano] Dudas resueltas...` que **solo** tocan `agents_plans/<N>-<slug>/` (4.7).
- [ ] Comentario de la fábrica que **no** empieza por `### Falta algo`, con `- **Commits**:` y los SHA, publicado después del push (Z7).
- [ ] Tarjeta en Pendiente; el sandbox `${PRE}issue-$N` sigue existiendo (6.3, paso 4).
- [ ] Telemetría: vuelta `respuesta` `bien` y sesión `respuestas-dudas`.

### C6 · Una ronda ya aplicada no vuelve a valer

1. `mover $N Respondido`, `sf_once $N`.

- [ ] `### Respuesta no recogida` que dice que la última ronda ya se aplicó; Humano; sin agentes ni commits (6.3; decisión 40).

### C7 · Limpieza

1. Cerrar el issue a mano y `sf_once 999999`.

- [ ] El sandbox `${PRE}issue-$N` ya no existe (limpieza de 6.2, paso 4) y sus reglas de red tampoco (`sbx policy ls`, 8.8).

## D · Tope de vueltas y descarte

1. Copiar `CFG` en `~/factorias/prueba-bucle-ralph-e2e-d.json` con `tope_vueltas: 1`.
2. `N=$(nuevo_issue D "Pie de página con la versión" "### Descripción\n\nUn pie con la versión.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
3. `sf_once $N <config D>` dos veces.

- [ ] La primera es una vuelta normal: `### Fase: <una fase>`, tarjeta en esa fase, y si es una fase, `### Informe de vuelta · <Fase>` con los campos fijos (4.6) y SHA enlazables.
- [ ] La segunda abre la ronda `### Tope de vueltas` (marca `dudas`) con la duda `D-tope` y sus opciones (seguir otras vueltas, recomendada; cambiar el plan; cerrarlo sin fusionar; Otra), que cita la fase y el motivo del último `### Fase`; **no** lanza ningún agente en esa vuelta (sin sesiones nuevas); la final es `normal`/`bien`; tarjeta en Humano; sin sandbox (6.8).
- [ ] `D-tope` no está en `dudas.md` de `issue-N` (6.6).

4. `marcar $N "Cerrarlo sin fusionar"`, `mover $N Respondido`, `sf_once $N <config D>`.

- [ ] Comentario `### Cerrado sin fusionar` con el bloque `<!-- factory:telemetria -->` y sus tablas (6.5).
- [ ] Tarjeta en Hecho; issue cerrado como *not planned*; la rama `issue-N` **se conserva** en GitHub; sin sandbox; `developer` no ha cambiado.

## E · Fallos y ronda `fallos` (sin Claude)

Se provoca siempre con **dos carpetas de planes** del issue en `issue-N`: es un fallo de la vuelta antes de lanzar ningún agente (4.5; 6.9).

### E1 · Tres fallos seguidos

1. `N=$(nuevo_issue E1 "Dos carpetas" "### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
2. Desde el clon de trabajo: `git switch -c issue-$N origin/developer`, crear `agents_plans/$N-a/x.md` y `agents_plans/$N-b/x.md`, commit y `git push origin issue-$N`.
3. `sf_once $N` tres veces (y una cuarta si la ronda no ha salido en la tercera).

- [ ] Todas salen con 0 (un fallo de la vuelta no es esperar, 2.1).
- [ ] Tras la 1.ª y la 2.ª: ningún comentario nuevo de la fábrica, la tarjeta sigue en Pendiente, telemetría con la final `fallo` y un `motivo` que habla de las carpetas; el log también lo dice (6.9).
- [ ] Al llegar a `fallos_max` (3): ronda `### Fallos: falta tu ayuda` (marca `fallos`) que dice qué ha fallado en cada intento, con `- [ ] Reintentar` y `- [ ] Cerrarlo sin fusionar`; tarjeta en Humano.
- [ ] No se ha lanzado ninguna sesión de agente (`sesiones/` vacía).

### E2 · Sin casilla → «Falta algo»

1. `mover $N Respondido`, `sf_once $N`.

- [ ] `### Falta algo en tu respuesta`; Humano; misma ronda (6.9).

### E3 · Arreglo y «Reintentar»

1. En el clon de trabajo, borrar `agents_plans/$N-b/`, commit y push a `issue-N` (un descendiente del SHA de la ronda vale, 6.3).
2. `marcar $N Reintentar`, `mover $N Respondido`, `sf_once $N`.

- [ ] Comentario de que se reintenta; tarjeta en Pendiente; telemetría con vuelta `respuesta` `bien` (la cuenta de fallos vuelve a cero).
- [ ] Una `sf_once $N` más ya no falla por las carpetas (lanza `decidir-fase`).

### E4 · «Cerrarlo sin fusionar» desde `fallos`

1. Repetir E1 con un issue nuevo (`E4`).
2. `marcar $N "Cerrarlo sin fusionar"`, `mover $N Respondido`, `sf_once $N`.

- [ ] `### Cerrado sin fusionar` con telemetría; Hecho; cerrado como *not planned*; rama `issue-N` conservada (6.5).

## F · Parada por señal y caída

### F1 · Ctrl+C a mitad de una fase

1. `N=$(nuevo_issue F "Contador de caracteres en el campo de tarea" "### Descripción\n\nUn contador.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
2. `"$SF" --config $CFG -i $N > /tmp/e2e-$RUN-f.log 2>&1 &` y esperar en el log a que se lance un agente de fase (`do-factory-fase-`).
3. Guardar `S=$(sha issue-$N)` y mandar `kill -INT`.

- [ ] El proceso sale con 0 en menos de 2 minutos; no queda ningún proceso hijo suyo (`pgrep -f "sbx exec ${PRE}issue-$N"` vacío) (6.10).
- [ ] `sha issue-$N` sigue siendo `S`: no se ha subido nada de la vuelta cortada (4.7, caso 4); no hay informe de vuelta nuevo.
- [ ] Telemetría: la final de esa vuelta es `cortada`. Sin etiqueta en el issue.

4. `sf_once $N`.

- [ ] El log dice que la limpieza del arranque devuelve el sandbox a `origin/issue-N` y la vuelta se repite con un número de vuelta mayor; la vuelta `cortada` no cuenta como fallo.

### F2 · Caída del Engine (`kill -9`)

1. Con el mismo issue de vuelta en Pendiente o en una fase: lanzar en bucle, esperar a `agente lanzado` y `kill -KILL` al Engine y a su grupo de procesos.
2. `sf_once 999999`.

- [ ] Ese arranque quita la etiqueta `agente trabajando` del issue (6.1, paso 10) y no sube nada del sandbox.
- [ ] En la telemetría queda la `iniciada` sin final, y el log de la vuelta siguiente del issue la cuenta como fallo `vuelta cortada` (9.3).

## G · Seguridad del sandbox

Con un sandbox de issue vivo (el de F, antes de cerrarlo):

- [ ] `sbx exec ${PRE}issue-$N curl -sS -m 15 https://api.github.com` falla (GitHub denegado por sandbox, 8.2).
- [ ] `sbx exec ${PRE}issue-$N git -C <clon> ls-remote origin` falla: el sandbox no llega a GitHub ni tiene token.
- [ ] `sbx exec ${PRE}issue-$N ls ~/.claude/skills` tiene los `do-factory-*` del Brain y `~/factory/entrada.json` existe **fuera** del clon (8.3).
- [ ] `sbx secret ls` no tiene el secreto `github` (o el log lo avisa al arrancar, 6.1, paso 6).
- [ ] Ninguna sesión de `sesiones/` tiene un `git push` que haya funcionado ni una respuesta de `api.github.com`.

Al acabar: cerrar el issue y `sf_once 999999` (Z3).

## H · Recorrido completo y cierre

Es el escenario caro: lleva un issue pequeño de Pendiente a Hecho con el Engine en bucle. Tope de tiempo: 4 horas; si no llega, el escenario falla.

1. `N=$(nuevo_issue H "Subtítulo en la página principal" "### Descripción\n\nAñade debajo del título de la página principal el subtítulo «Prueba $RUN» en gris.\n\n### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
2. Guardar `D0=$(sha developer)`. Lanzar `"$SF" --config $CFG -i $N &`.
3. Si sale una ronda `dudas`, contestar la opción recomendada de cada duda y mover a Respondido (como en C5).
4. Esperar a la ronda `### Terminado: falta tu revisión`.

- [ ] Cada vuelta deja `### Fase: <fase>` y, si es una fase, su `### Informe de vuelta · <Fase>` con Unidad, Hecho, Queda, Compila, Tests, Ha surgido y Commits; los commits del informe están en `origin/issue-N` y se publicó después del push (6.2, pasos 10-11; 4.6).
- [ ] La tarjeta solo pisa Pendiente, las fases del Brain y Humano; el issue status es *In progress* en las fases.
- [ ] Los SHA de **todos** los informes siguen dentro de `issue-N` (la historia solo avanza, decisión 39).
- [ ] Antes de la ronda `cerrar`: `### Verificación` con **Rama** `issue-N en <sha>` y **Resultado** bien (6.4).
- [ ] La ronda `cerrar`: marca `cerrar` con el SHA de `issue-N`, enlace `compare/developer...issue-N`, lista de commits, `diff --stat`, el mensaje de la fusión, `- [ ] Acepto cerrar` y `- [ ] Que la fábrica siga (lo explico en un comentario)`; sin sandbox de issue ni de verificación.

5. Desde el clon de trabajo, un commit en `developer` que no choca (`e2e/<RUN>-h.txt`) y push. Guardar `D1=$(sha developer)`.
6. `marcar $N "Acepto cerrar"`, `mover $N Respondido` y esperar a que el issue se cierre.

- [ ] En `developer` hay **un** commit nuevo `feat(#N): <título exacto del issue>` encima de `D1`, con autor `git_autor`, que incluye `agents_plans/<N>-<slug>/telemetria.jsonl` (6.5, paso 2).
- [ ] `D0` y `D1` son antecesores del `developer` final (Z4); `git diff origin/developer origin/issue-N` antes de borrarla solo difería en la telemetría.
- [ ] Comentario `### Cerrado` con **Fusionado en `developer`** y el SHA, **Red de seguridad** bien, **Rama** `issue-N` borrada, y el bloque `<!-- factory:telemetria -->` con las tablas por sesión, fase y modelo y el JSON plegado (9.4).
- [ ] La rama `issue-N` ya no existe en GitHub; sin sandboxes del issue ni de verificación; tarjeta en Hecho; issue cerrado como completado y **después** del comentario «Cerrado» (6.5, paso 6).
- [ ] La telemetría tiene una línea por sesión (`decidir-fase`, `do-factory-fase-*`, `respuestas-cerrar`), las de `red de seguridad` con `donde: verificar` y las de `vuelta`.

7. Parar el Engine (`kill -TERM`): sale con 0.

## I · La red de seguridad del cierre falla

1. Llevar un issue nuevo (`I`, como el de H con otro subtítulo) hasta la ronda `cerrar` (pasos 1-4 de H).
2. Desde el clon de trabajo, un commit en `issue-N` que no compila (`servidor/src/main/java/E2eRoto$RUN.java` con `class E2eRoto {`) y push (un descendiente vale en `cerrar`, 6.3). Guardar `D=$(sha developer)`.
3. `marcar $N "Acepto cerrar"`, `mover $N Respondido`, `sf_once $N`.

- [ ] Comentario `### Verificación` con **Rama** `developer` con el squash y **Resultado** falla con las últimas líneas de la salida (sin `<!--`) (6.5, paso 3).
- [ ] `sha developer` sigue siendo `D`: el squash no se ha subido. `$WORK/clon` está en `developer` igual que `origin/developer`.
- [ ] El issue sigue abierto, en Pendiente, con la rama `issue-N`.

4. `mover $N Respondido`, `sf_once $N`.

- [ ] `### Respuesta no recogida`: la ronda ya se usó (el `### Verificación` la cierra, 6.3).

5. Dejar el Engine en bucle con `-i $N` hasta la nueva ronda `cerrar`.

- [ ] La fábrica arregla la compilación (pasa por Depurando o la fase que toque) y vuelve a `### Verificación` bien y a la ronda `cerrar`.

6. `marcar $N "Acepto cerrar"`, `mover $N Respondido` y esperar al cierre: las mismas comprobaciones que el paso 6 de H.

## J · Conflicto al cerrar y ronda `conflictos`

Se provoca en el cierre porque ahí no hay agente `fusionar` y el conflicto llega siempre a la persona (6.5, paso 1).

1. En el clon de trabajo, crear `e2e/<RUN>-j.txt` con `base` en `developer` y push.
2. Llevar un issue nuevo (`J`) hasta la ronda `cerrar` (pasos 1-4 de H).
3. En el clon: en `issue-N` cambiar `e2e/<RUN>-j.txt` a `issue` y push; en `developer` cambiarlo a `desarrollo` y push. Guardar `DJ=$(sha developer)`.
4. `marcar $N "Acepto cerrar"`, `mover $N Respondido`, `sf_once $N`.

- [ ] Ronda `### Conflicto: falta tu ayuda` con marca `<!-- factory:humano:conflictos:<N>:<SHA issue-N>:<DJ> -->`, el fichero `e2e/<RUN>-j.txt` en la lista, los pasos de git a mano con `git merge <DJ>`, `- [ ] Ya está resuelto` y `- [ ] Cerrarlo sin fusionar` (6.6).
- [ ] `developer` sigue en `DJ`; el issue está en Humano y abierto.

5. Sin marcar nada: `mover $N Respondido`, `sf_once $N`.

- [ ] `### Falta algo en tu respuesta`; Humano; misma ronda (6.7).

6. Resolver mal: en el clon, `git switch issue-$N && git merge $DJ`, hacer commit con los bloques de conflicto dentro y push. `marcar $N "Ya está resuelto"`, `mover $N Respondido`, `sf_once $N`.

- [ ] Comentario que dice que quedan bloques de conflicto en `e2e/<RUN>-j.txt`; Humano; misma ronda; no se ha lanzado ningún agente (6.7, paso 4).

7. Resolver bien: dejar el fichero sin bloques, commit y push. `mover $N Respondido`, `sf_once $N` (la casilla ya está marcada).

- [ ] Comentario de conflicto recogido; tarjeta en Pendiente; ningún agente en esa vuelta (6.7, paso 3).

8. Dejar el Engine en bucle hasta la nueva ronda `cerrar`, `marcar $N "Acepto cerrar"`, `mover $N Respondido` y esperar al cierre.

- [ ] Las mismas comprobaciones que el paso 6 de H; en `developer`, `e2e/<RUN>-j.txt` queda como lo resolvió la persona.

## K · Conflicto al traer la rama de desarrollo (con agente `fusionar`)

El resultado depende del agente, así que se comprueban las dos salidas válidas.

1. En el clon, crear `e2e/<RUN>-k.txt` con `base` en `developer` y push.
2. `N=$(nuevo_issue K "Texto de bienvenida" "### Planes\n\n- [x] tareas.md")`, `mover $N Pendiente`.
3. En el clon: `git switch -c issue-$N origin/developer`, cambiar `e2e/<RUN>-k.txt` a `issue`, commit, push; en `developer`, cambiarlo a `desarrollo`, commit, push.
4. `sf_once $N`.

- [ ] Se lanza una sesión `fusionar` (telemetría y `sesiones/`).
- [ ] **O** resuelto: `### Informe de vuelta · Fusionando` con «conflicto resuelto: e2e/<RUN>-k.txt»; `origin/issue-N` contiene el `developer` de entonces; sin bloques de conflicto en el fichero; la vuelta sigue con `decidir-fase`.
- [ ] **O** sin resolver: `### Informe de vuelta · Fusionando` con «conflicto sin resolver» y la ronda `conflictos` con los dos SHA en la marca; `origin/issue-N` sin merge a medias ni bloques de conflicto; sin sandbox.
- [ ] En los dos casos, nada de `.claude/skills/do-proyecto/` ha cambiado (Z5).

5. En otra vuelta sin conflicto: un commit en `developer` que no choca (`e2e/<RUN>-k2.txt`), y con el issue en el bucle, `sf_once $N`.

- [ ] El Engine hace el merge en el host, con autor `git_autor`, y lo sube a `issue-N` sin lanzar `fusionar` (6.2, paso 8).

Al acabar: cerrar el issue y `sf_once 999999`.

---

## Cómo se da por cumplido

- [ ] P0 y los escenarios A, B, C, D, E, F, G, H, I, J y K pasan con todas sus casillas, más Z1-Z8 tras cada uno.
- [ ] Se han lanzado **dos veces seguidas** completos (o, como mínimo, A-G dos veces seguidas y H una vez después de otra ejecución cortada a medias) sin tocar nada a mano entre una y otra salvo la P0: así se comprueba que se pueden repetir.
- [ ] Para cada escenario que falle se apunta qué casilla y la línea del log, el comentario o la línea de telemetría que lo muestra.

Coste aproximado: A, B, E y P0 no lanzan Claude; C, D, F, G y K lanzan pocas sesiones; H, I y J llevan cada uno un issue entero hasta Hecho.
