---
type: plan
title: Especificación funcional de la Software Factory en Go (Engine, Brain y proyecto)
description: Qué hace la fábrica portada a Go con la arquitectura Engine + Brain + proyecto, qué contratos hay entre las tres partes y qué cambia respecto a la versión en bash.
---

# Especificación funcional de la Software Factory en Go

Describe qué hace la fábrica de software una vez portada de bash a Go y partida en tres piezas (Engine, Brain y repositorio del proyecto), y los contratos entre ellas. No dice cómo se programa (paquetes, tipos de Go): eso es del plan siguiente, `diseno.md`.

## Intención

La fábrica en bash (`prueba-bucle-ralph/factory/`) funciona de punta a punta: lleva issues de GitHub por sus fases con un bucle de Ralph, lanza Claude Code en un sandbox por issue, pide ayuda a la persona en rondas de Humano que se responden desde GitHub, pasa una red de seguridad y fusiona con squash. Pero tiene problemas de fondo que no se arreglan retocando scripts:

- **Vive dentro del proyecto.** `factory/`, los skills `do-factory-*`, la clave `factory` de `agents.config.js` y `.factory/` en `.gitignore` van en el repositorio de cada proyecto. Usarla en otro proyecto es copiar todo y mantener copias.
- **Corre Claude Code en el host** (`siguiente-fase` y las sesiones que aplican respuestas) con listas cerradas de permisos que se rompen con facilidad (permisos denegados por encadenar órdenes) y obligan a escribir los skills de una forma artificial.
- **El sandbox tiene token de GitHub**: el agente sube la rama y comenta. Un agente que se tuerce puede escribir en GitHub cualquier cosa, y los skills mezclan programar con gestionar la fábrica.
- **Se para ante cualquier fallo** (timeout, salida sin `FASE:`, error de `gh` o de `sbx`), y alguien tiene que relanzarla.
- **Depende de `gh`, `node`, `jq`, `claude` en el host**, de órdenes a mano (`tablero.sh`, `construir.sh`, `cerrar.sh`, `sandbox_manager.sh`) y de que la carpeta principal esté en la rama de desarrollo y limpia.
- **Un bucle por máquina** y un solo tipo de proyecto (Java + Angular) metido en el Dockerfile del proyecto.

Lo que se quiere al acabar: un programa en Go (el **Engine**) que hace toda la parte mecánica y es el único que toca GitHub; un **Brain** por tipo de proyecto, embebido en el binario, con el proceso (skills, agentes, plantilla del sandbox); y un **proyecto** que no sabe nada de la fábrica salvo un skill obligatorio con un script de acciones (compilar, probar, verificar). Varias factorías en la misma máquina, una por repositorio, que se recuperan solas de los errores. La funcionalidad que ve la persona es la misma de hoy, salvo los cambios decididos (ver «Decisiones»).

## Contexto

### Fuentes leídas

- Versión en bash, en `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/`:
  - `factory/factory.sh` (bucle), `factory/cerrar.sh` (cierre y descarte), `factory/verificar.sh` (red de seguridad), `factory/telemetria.sh` (bloque de «Cerrado»), `factory/tablero.sh`, `factory/planes-desfasados.sh`.
  - `factory/lib/issue_manager.sh` (todo lo del issue en GitHub), `comun.sh`, `elegir_issue.sh`, `kanban_manager.sh`, `sandbox_manager.sh`.
  - `factory/util/github.sh`, `kanban.sh`, `sandbox.sh` (lo aprendido de sbx está en su cabecera).
  - `factory/sandbox/Dockerfile` y `construir.sh`.
  - `factory/README.md`, `factory/contrato.md`, `factory/formatos.md`.
  - `.claude/skills/do-factory-*/SKILL.md` (siguiente-fase, decidir, fusionar, cuatro de fase, dudas, cerrar, conflictos) y `agents.config.js`.
- Diseño: `/home/logongas/Documentos/desarrollo/bucle-ralph/fabrica.md`, `plan-factory.md` (manda sobre `fabrica.md`), `prd2.md`, `AGENTS.md`, `importante3.md`.
- PDF «Software Factory en Go: especificación de diseño» (2 de diciembre de 2026). De él solo entra lo que se recoge en «Decisiones»; el resto está en «Fuera de alcance».
- `agent-kit`: `/home/logongas/Documentos/desarrollo/agent-kit/` (`AGENTS.md`, `agents.config.json`). El Engine va en `agent-kit/software-factory/engine/` y los Brains en `agent-kit/software-factory/brain/<tipo>/`; hoy `software-factory/` está vacía.

### Cómo funciona hoy (resumen, lo que se conserva y lo que no)

- **Estado fuera del agente**: issue de GitHub (cola y bitácora), columna del tablero (Projects v2, campo `Status`), carpeta de planes del issue (`agents_plans/N-slug/`: planes, `progreso.md`, `cambios-plan.md`, `dudas.md`, `notas.md`) y rama `issue-N`. Se puede matar el bucle y sigue donde estaba.
- **Una vuelta**: sincronizar tablero; elegir issue (Respondido primero; si no, el más antiguo en el bucle; autor con permiso de escritura; sin bloqueos abiertos); etiqueta `agente trabajando`; rama `issue-N` al día; traer la rama de desarrollo (sin conflicto en el host; con conflicto, `do-factory-fusionar` en el sandbox; si no lo resuelve, ronda `conflictos`); `do-factory-siguiente-fase` en el host (Sonnet, solo lectura) devuelve `MOTIVO:`/`FASE:`; comentario `### Fase`; según la fase: Humano (ronda `dudas`), Terminado (red de seguridad en sandbox nuevo → ronda `cerrar`, o sigue si falla) o una fase (skill en el sandbox `issue-N`, Opus, 2 h, que hace commits, push y publica su informe de vuelta); el bucle hace commit de los restos (`[Fase] restos sin commit` o vacío `[Fase] sin commits`) y sube la rama.
- **Rondas de Humano**: comentario con marca `<!-- factory -->` y `<!-- factory:humano:<tipo>:N:<SHA> -->`, título, mención y casillas. La persona marca casillas, escribe `D-nn: ...` si elige «Otra» y mueve la tarjeta a **Respondido**. La vuelta de respuesta comprueba la ronda (de este issue, SHA = HEAD de `issue-N`, ediciones `userContentEdits` solo de cuentas con `write`/`admin`), escribe `respuestas.md` y lanza en el host `/do-factory-<tipo> --respuestas`, que termina en `HUMANO: Pendiente|Humano|Cerrado`. «Falta algo» deja la misma ronda. El conflicto no se responde desde GitHub: hace falta `/do-factory-conflictos` con Claude.
- **Cierre** (`cerrar.sh`): `issue-N` al día y con la rama de desarrollo (conflicto → para), `git merge --squash` en la rama de desarrollo local con `feat(#N): <título>` y la copia de `telemetria.jsonl`, red de seguridad **antes del push**, push (3 intentos, deshaciendo el squash si lo rechazan), comprobar la fusión, cerrar con «### Cerrado» y las tablas de telemetría, Hecho, borrar rama remota y local, worktree y sandbox. `--descartar`: cerrar «not planned», conservando la rama remota.
- **Telemetría**: una línea JSON por sesión de Claude y por red de seguridad en `.factory/issue-N/telemetria.jsonl` (fuera de git); entra en git solo en el commit del squash; tablas por sesión, fase y modelo en «Cerrado» (formato en `formatos.md`, «Telemetría»).
- **Detalles aprendidos a golpes** (se conservan en las secciones 7 y 8): timeout dentro del sandbox; 137 frente a 124; nunca dar la terminal a sbx; daemon de sbx que hay que reiniciar tras actualizarse; reglas de red por sandbox que sobreviven al sandbox; remoto `sandbox-<nombre>` que solo existe con el sandbox en marcha; `/run/sandbox/source`; SHA en comentarios solo después del push y sin comillas invertidas; coste de GraphQL (`gh project item-list` ~1186 puntos frente a 2–4 de una consulta propia); paginar comentarios; no reabrir issues cerrados con `setIssueStatus`; matar el grupo de procesos al parar.

### Cosas del entorno que condicionan el diseño

- Dentro de un sandbox **no hay skills personales** salvo los que se copien; un skill personal gana a uno de proyecto con el mismo nombre.
- Los skills globales de `agent-kit` (`k-wiki-read`, `k-wiki-update`...) **no están en el sandbox**: en el proyecto son enlaces excluidos de git (`.git/info/exclude`), así que el clon del sandbox no los tiene.
- Los proyectos de `agent-kit` tienen `agents.config.json` con `ramaPrincipalDesarrollo`, `wiki` y `planes`. La configuración de la factoría es aparte y repite rama, wiki y planes (decidido).
- sbx monta el *workspace* (la carpeta sobre la que se crea el sandbox) **de solo lectura** en `/run/sandbox/source`. El workspace es el clon del Engine: **nada secreto puede estar dentro de ese clon** (ni el token en `.git/config` ni en la URL del remoto).
- El secreto `github` de sbx (`sbx secret set github`), si existe, lo añade el proxy de sbx a las peticiones de **todos** los sandboxes de la máquina.

## Cuerpo

### 1. Las tres partes

| Parte | Dónde | Qué hace | Qué NO hace |
| --- | --- | --- | --- |
| **Engine** | `agent-kit/software-factory/engine/`, binario `software-factory` | El bucle; leer y escribir **todo** en GitHub (issues, comentarios, rondas, etiquetas, issue status, tablero, permisos, bloqueos); git en el host (clon propio, ramas, traer commits del sandbox, push, merge de la rama de desarrollo sin conflictos, squash, cierre); crear, preparar, parar y borrar sandboxes; construir la plantilla; copiar el Brain y los ficheros de entrada al sandbox; lanzar los agentes y validar su salida; componer los comentarios (también el informe de vuelta); red de seguridad; telemetría; logs; recuperarse de errores | No ejecuta Claude Code en el host. No interpreta planes ni decide fases. No escribe ficheros de la carpeta de planes (salvo la copia de la telemetría en el squash). No sabe cómo se compila el proyecto: lanza el script del skill obligatorio |
| **Brain** | `agent-kit/software-factory/brain/<tipo>/`, embebido en el binario | El proceso para un tipo de proyecto: skills y subagentes (decidir la fase, cada fase, fusionar, aplicar respuestas de dudas y de cierre, `decidir`), `formatos.md` y `contrato.md`, el cálculo de planes desfasados, la plantilla del sandbox (`Dockerfile`) y el manifiesto `brain.json` (fases en orden, modelos y tiempos). El primero es `java-angular` | No toca GitHub (el sandbox no tiene acceso ni token). No hace push. No crea issues. No gestiona el tablero ni el estado: devuelve un resultado tipado y el Engine decide |
| **Proyecto** | El repositorio de GitHub | El código, su wiki (la carpeta `wiki` de la configuración), la carpeta de planes que escribe el Brain y sus propios skills, entre ellos el **skill obligatorio `do-proyecto`** | No sabe nada de la fábrica: ni `factory/`, ni skills `do-factory-*`, ni clave `factory` en su configuración, ni `.factory/` en `.gitignore` |

Principio: **desde el sandbox solo se programa, no se gestiona la factoría.**

### 2. Lanzamiento y configuración de una factoría

#### 2.1 Línea de órdenes

```
software-factory --config <fichero> [--brain <carpeta>] [--run-once] [-i|--issue-filter N|LOGIN]
```

| Opción | Qué hace |
| --- | --- |
| `--config <fichero>` | Obligatoria: la configuración de la factoría |
| `--brain <carpeta>` | Usa un Brain local en vez del embebido que dice la configuración (desarrollo) |
| `--run-once` | Una sola vuelta y sale con 0 (también si no hay issues). Lo que en el bucle sería esperar (comprobaciones que esperan de 6.1, falta de `do-proyecto` en el paso 2 de la vuelta, fallos de infraestructura de 6.9, cuota de Claude agotada) termina con código 1 y el motivo en el log, después de deshacer lo que la vuelta tenga a medias como en una parada (6.10) |
| `-i`, `--issue-filter N\|LOGIN` | Solo el issue N o, si no es un número, los issues cuyo autor es esa cuenta (sin distinguir mayúsculas). Los demás requisitos (fuera de Backlog, autor con permiso, sin bloqueos) siguen |

No hay `--dry-run` ni `--sleep` (la espera es un campo de la configuración), ni subcomandos.

#### 2.2 El fichero de configuración

Un fichero JSON por factoría, propio del Engine (no del proyecto). Cada Engine se lanza con el suyo; varios Engines en la misma máquina, cada uno con su factoría para su repositorio.

| Campo | Obligatorio | Qué es |
| --- | --- | --- |
| `repositorio` | sí | `dueño/nombre` en GitHub |
| `token` | sí | Token **clásico** de GitHub con `repo`, `project` y `workflow` (`workflow` hace falta para subir commits que cambian `.github/workflows/`; los de permisos finos no pueden usar Projects v2 de una cuenta de usuario). Nunca sale en logs ni en telemetría |
| `brain` | sí | Qué Brain embebido usa (`java-angular`) |
| `rama` | sí | Rama de desarrollo: de ella salen las `issue-N` y en ella se fusionan |
| `wiki` | sí | Carpeta de la wiki en el proyecto |
| `planes` | sí | Carpeta de los planes en el proyecto (la del issue es `<planes>/<N>-<slug>/`) |
| `red` | sí | A dónde pueden conectarse los sandboxes, además de lo que deja sbx (lo que acepta `sbx policy allow network`: `"ejemplo.com"`, `"*.ejemplo.com"`, `"**"`). GitHub queda fuera aunque se pida (sección 8.2) |
| `carpeta_trabajo` | sí | Carpeta de trabajo de esta factoría (sección 9.1) |
| `espera_min` | no (5) | Minutos que duerme cuando no hay issues candidatos y entre reintentos de las comprobaciones que esperan (6.1, paso 5). Los fallos de infraestructura tienen sus propias esperas (6.9) |
| `tope_vueltas` | no (30) | Vueltas buenas en el bucle de un issue, desde que volvió de Humano, antes de la ronda del tope (6.8) |
| `fallos_max` | no (3) | Fallos seguidos en un issue antes de la ronda `fallos` (6.9) |
| `persona` | no (la cuenta del token) | Cuenta a la que se menciona (`@persona`) en las rondas |
| `git_autor` | no (nombre de la cuenta del token y su correo `noreply` de GitHub) | `{ "nombre": "...", "correo": "..." }`: autor de los commits que hace el Engine en el host (merge de la rama de desarrollo y squash) |

Ejemplo:

```json
{
  "repositorio": "logongas/prueba-bucle-ralph",
  "token": "ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "brain": "java-angular",
  "rama": "developer",
  "wiki": "agents_wiki",
  "planes": "agents_plans",
  "red": ["**"],
  "carpeta_trabajo": "/home/logongas/factorias/prueba-bucle-ralph",
  "espera_min": 5
}
```

- Si el fichero no tiene permisos 600, el Engine **solo avisa** (en el log) y sigue.
- El número del tablero **no** está en la configuración: el Engine lo busca por el nombre del repositorio.
- La **cuenta de la fábrica** es la del token: es la que publica los comentarios, y un comentario es de la fábrica solo si es de esa cuenta **y** empieza por la marca `<!-- factory -->`. Los demás comentarios de esa cuenta (los que escribe la persona con la misma cuenta) son **de la persona**: cuentan como respuestas (`D-nn: ...`, lo que explica «Que la fábrica siga») y como comentarios posteriores a la ronda, igual que los de cualquier otra cuenta con permiso.
- Si `persona` es la cuenta del token (lo que pasa por defecto), el Engine avisa al arrancar: las menciones `@persona` no le notificarán, porque GitHub no avisa a una cuenta de sus propias menciones.
- La carpeta de trabajo es por factoría; dos factorías no comparten carpeta. El clon que hay dentro es el workspace de los sandboxes, así que **no contiene ningún secreto** (el token se pasa a git en cada orden, nunca se guarda en `.git/config` ni en la URL del remoto).
- Todas las factorías de una máquina corren con **el mismo usuario del sistema, que no es root**: el login de Claude y los secretos de sbx son por usuario.

### 3. Contrato Brain ↔ Proyecto: el skill `do-proyecto`

El proyecto tiene en `.claude/skills/do-proyecto/`:

- `SKILL.md`: cuándo y cómo se usa, con un parámetro de **acción**.
- `proyecto.sh <accion> [args]`: se lanza desde la raíz del repositorio y sale con **0 si va bien** (cualquier otro código, mal). Su salida (stdout y stderr) es lo que se ve si falla.

El nombre es genérico a propósito: el proyecto no sabe de la fábrica y lo pueden usar otros agentes.

| Acción | Qué hace | Hoy |
| --- | --- | --- |
| `compilar` | Compila la aplicación (sin tests) | `cd servidor && ./mvnw -q compile` y el build del cliente, de la wiki |
| `test [filtro]` | Compila y pasa los tests unitarios y de API; con `filtro`, solo los que casan (por ejemplo una clase, como hace hoy Creando tests con `./mvnw test -Dtest=<Clase>`) | `./mvnw test`, `npx ng test ...`, de la wiki |
| `verificar` | **Todas** las pruebas desde un clon limpio (unitarios, API y e2e cuando los haya). Es la red de seguridad | `factory.verificar`: `cd servidor && ./mvnw -q verify` y `cd cliente && npm ci && npm run build && npx ng test --no-watch --browsers=ChromeHeadless` |

Lo usan dos:

- **Los agentes del Brain**, vía el skill, para compilar y probar. Sustituye a «las órdenes de la página de desarrollo de la wiki» que leen hoy los skills (la wiki puede seguir contándolas).
- **El Engine**, que lanza **el mismo script** con `verificar` en un sandbox limpio, sin Claude, para la **red de seguridad** (determinista), con el límite `verificar_timeout_s` de `brain.json` (3600 s). Lo lanza como `sh .claude/skills/do-proyecto/proyecto.sh verificar`, para no depender del bit de ejecución.

**Ningún agente puede cambiar `.claude/skills/do-proyecto/`** (4.7): si pudiera, desactivaría la red de seguridad (por ejemplo, un `verificar` que sale con 0 sin probar nada). Lo cambia solo la persona, en la rama de desarrollo o en `issue-N`.

**Si el proyecto no tiene el skill** (se mira `.claude/skills/do-proyecto/SKILL.md` y `proyecto.sh` en `origin/<rama>` al arrancar y en cada vuelta, antes de coger un issue): el Engine no coge issues, lo dice en el log con claridad y espera; no termina el proceso. Se arregla con un push, sin relanzar.

### 4. Contrato Engine ↔ Brain

#### 4.1 El Brain

Carpeta `brain/<tipo>/` con:

- `brain.json`: el manifiesto (abajo).
- `plantilla/Dockerfile` (la carpeta `plantilla/` es todo su contexto de construcción): la plantilla del sandbox con todo lo del tipo de proyecto instalado. Para `java-angular`, lo que trae hoy `factory/sandbox/Dockerfile`: base `docker/sandbox-templates:claude-code` (Git, Claude Code, Node 22, Python, Go, Java 25), `jq`, Google Chrome desde el `.deb` oficial con `CHROME_BIN` (el chromium de apt es un envoltorio de snap que no funciona en el sandbox y el proxy bloquea la descarga de Puppeteer), y `claude update` borrando las versiones viejas (la base trae un Claude Code antiguo que no conoce los modelos nuevos).
- Los skills y subagentes. Conservan el prefijo **`do-factory-*`** (son únicos y no chocan con los del proyecto; un skill personal gana a uno de proyecto con el mismo nombre). Son los de hoy adaptados al contrato nuevo: ya no usan `issue_manager.sh`, `gh`, `git push` ni `cerrar.sh`; leen la entrada y devuelven la salida tipada.
- `formatos.md` y `contrato.md`, que pasan del proyecto al Brain, adaptados, dentro de un skill común del Brain. `contrato.md` no repite los esquemas de salida: remite a `~/factory/esquemas/`, donde el Engine los deja en cada sesión (4.5).
- El cálculo de **planes desfasados** (lo que hoy es `factory/planes-desfasados.sh`, con `sources` y `revisado-contra`), como script del Brain que lanzan `decidir-fase` y Planeando dentro del sandbox. Es del Brain porque el formato de los planes es suyo; el Engine no lo conoce.
- Lo que hoy da agent-kit fuera de git (`k-wiki-read`, `k-wiki-update`), si sus skills lo usan: en el sandbox no existe.
- La documentación, para el proyecto, de la plantilla de issue de GitHub (`.github/ISSUE_TEMPLATE/fabrica.yml`, con la sección `### Planes` y una casilla por plan) como algo **opcional**: es de GitHub, no de la fábrica. El Brain sigue aceptando el formato antiguo (`## Planes` sin casillas).

Todos los Brains van **embebidos** en el binario (go:embed). La configuración elige cuál; `--brain <carpeta>` usa uno local. Antes de **cada** sesión de agente, el Engine copia el Brain al sandbox (sección 8.3).

#### 4.2 `brain.json`

Lleva las **fases en orden**. El nombre de cada fase es el de su columna del tablero y da el nombre de su skill: `do-factory-fase-<fase sin acentos, en minúsculas y con guiones>` («Creando tests» → `do-factory-fase-creando-tests`). El orden no es un camino obligatorio: sirve para desempatar (lo usa el agente que decide la fase) y para el orden de las columnas. Lleva también el skill, el **modelo** y el **tiempo máximo** de cada tipo de agente, y el de la red de seguridad.

```json
{
  "nombre": "java-angular",
  "fases": ["Planeando", "Implementando", "Creando tests", "Depurando"],
  "agentes": {
    "decidir-fase":      { "skill": "do-factory-siguiente-fase", "modelo": "sonnet", "timeout_s": 900 },
    "fase":              { "skill": "do-factory-fase-{fase}",    "modelo": "opus",   "timeout_s": 7200 },
    "fusionar":          { "skill": "do-factory-fusionar",       "modelo": "opus",   "timeout_s": 3600 },
    "respuestas-dudas":  { "skill": "do-factory-dudas",          "modelo": "opus",   "timeout_s": 1800 },
    "respuestas-cerrar": { "skill": "do-factory-cerrar",         "modelo": "opus",   "timeout_s": 1800 }
  },
  "verificar_timeout_s": 3600
}
```

Los modelos y tiempos son los de hoy (`T_SIGUIENTE`, `T_FASE`, `T_FUSIONAR`, `T_RESPUESTA` de `factory.sh`, `T_ORDEN` de `verificar.sh`). **Siempre se lanza con `--model`**: sin él se hereda el modelo por defecto, que puede ser el más caro.

#### 4.3 Tipos de agente

| Tipo | Cuándo lo lanza el Engine | Qué hace (lo de hoy) |
| --- | --- | --- |
| `decidir-fase` | En cada vuelta normal, después de traer la rama de desarrollo | Lo de `do-factory-siguiente-fase`: lee issue, planes, rama, informes; decide la fase con sus reglas (sin lista de planes → Humano; fallo de entorno → Error; dudas abiertas → Humano; rebotes → Humano; planes → Planeando; informes que no cuadran; primera fase sin terminar; Terminado con refutador). Cuando va a Humano por no haber lista de planes o por rebotes, apunta la duda en `<carpeta_issue>/dudas.md` con un commit `[Humano] ...` (lo único que escribe; con dudas abiertas ya están escritas) |
| `fase` | Si la fase elegida es una de `fases` | Una unidad de trabajo de esa fase, con sus commits (`[<Fase>] <unidad>: <resumen>`), `notas.md` y los campos de su informe |
| `fusionar` | Si traer la rama de desarrollo da conflictos | Lo de `do-factory-fusionar`: termina el merge (commit `[Fusionando] ...`) o lo cancela (`git merge --abort`), con `notas.md` |
| `respuestas-dudas` | Vuelta de respuesta de una ronda `dudas` (también la del tope) | Lo del modo `--respuestas` de `do-factory-dudas`: lee casillas y comentarios `D-nn:`, apunta respuestas en `dudas.md` (y `cambios-plan.md` si cambia un plan), commit `[Humano] Dudas resueltas: ...`; o «Falta algo»; o cerrar sin fusionar |
| `respuestas-cerrar` | Vuelta de respuesta de una ronda `cerrar` | Lo del modo `--respuestas` de `do-factory-cerrar`: «Acepto cerrar» → Cerrar; «Que la fábrica siga» → `cambios-plan.md` o `notas.md`, commit `[Humano] Revisión: ...`, Pendiente; o «Falta algo» |

`do-factory-decidir` (razonador-refutador-juez) sigue siendo un skill interno del Brain que usan los demás; el Engine no lo lanza. Las rondas `conflictos` y `fallos` no tienen agente: las aplica el Engine.

#### 4.4 Cómo se lanza cada agente

Siempre dentro de un sandbox, nunca en el host:

- En el sandbox del issue (sección 8), en la carpeta del clon, en la rama `issue-N`.
- `claude -p "/<skill> <ruta de la entrada>" --model <modelo> --dangerously-skip-permissions --output-format json --json-schema <esquema del tipo de agente>`.
- **Salida estructurada**: el JSON tipado llega en el campo `structured_output` del objeto de resultado de Claude Code (`result` trae ese mismo JSON como texto), validado contra el esquema por Claude Code y otra vez por el Engine. Comprobado con Claude Code 2.1.336 (tarea 07 del plan de implementación), así que la alternativa prevista (que el agente escribiera el JSON en un fichero y el Engine lo copiara y lo validara) no hace falta y la entrada no lleva ninguna ruta de salida. No se lee el JSON de `result`: se usa `structured_output`, ya validado (el texto sería tan frágil como hoy `FASE:`).
- Con `timeout <timeout_s>` **dentro** del sandbox y un límite en el host algo mayor (sección 8.5).
- La entrada estándar nunca es la terminal.
- stdout completo y stderr se guardan por sesión (sección 9); del último objeto `"type": "result"` (suelto o en un array) se sacan `structured_output`, `result`, `subtype`, `is_error`, `usage`, `modelUsage`, `total_cost_usd`, `num_turns`, `duration_ms`, `duration_api_ms`, `session_id`, `permission_denials`, `subagent_stats` para la telemetría.

#### 4.5 Entrada: `entrada.json`

Antes de cada sesión, el Engine deja en el sandbox, **fuera del clon** (para que no entre en git y el proyecto no necesite `.gitignore`), en `~/factory/entrada.json` del usuario del sandbox, un JSON con todo lo que el agente puede necesitar, ya filtrado por seguridad. El agente lo lee si quiere. **El sandbox no tiene acceso a GitHub**: no hay otra forma de leer el issue.

| Campo | Para qué tipos | Notas |
| --- | --- | --- |
| `version`, `tipo` (de agente) | todos | |
| `issue`: repositorio, número, título, cuerpo y URL | todos | Solo se trabaja con issues cuyo autor tiene `write`/`admin` |
| `comentarios`: los de la fábrica, del más antiguo al más reciente, con su fecha, **sin marcas** | todos | Los de la cuenta del token que empiezan por la marca. Los demás comentarios no entran (el repositorio puede ser público y llevar instrucciones) |
| `estado`: columna actual | `decidir-fase` | Pendiente, una fase... |
| `fases`: las del Brain, en orden | `decidir-fase` | |
| `fase` y `motivo` | `fase` | El motivo de `decidir-fase`, tal cual |
| `carpeta_issue`: carpeta de planes del issue (`<planes>/<N>-<slug>`) | todos | La que exista en `issue-N` o, si no hay ninguna, la del título con slug (sin acentos, minúsculas, guiones). Si existe más de una `<planes>/<N>-*`, es un fallo de la vuelta (el Engine no elige), salvo en la vuelta de respuesta a una ronda `fallos` (6.3), que no usa la carpeta. *Cambiado en la fase 2 por decisión de la persona* |
| `rama` (de desarrollo), `rama_issue`, `wiki`, `planes` | todos | |
| `persona`: cuenta a mencionar | `respuestas-*` | Sección 2.2 |
| `ronda`: tipo, SHA, URL, texto actual del comentario (con las casillas marcadas, sin marcas) y comentarios posteriores de cuentas con `write`/`admin` que no son de la fábrica (fecha, autor, texto; también los de la cuenta del token sin la marca, 2.2) | `respuestas-*` | Lo que hoy es `respuestas.md` |
| `desarrollo`: commit de la rama de desarrollo que se trae, y título y cuerpo de los issues `feat(#M)` que trae (solo si su autor tiene permiso) | `fusionar` | Hoy el skill lee el issue M con `issue_manager.sh leer M` para conocer la intención del otro lado |
| `vuelta`: número de vuelta | todos | Para los textos |

Junto a la entrada, en `~/factory/esquemas/<tipo>.v1.json`, el Engine deja los esquemas de salida de todos los tipos de agente: los mismos que pasa con `--json-schema` (el de `decidir-fase` ya con las fases del Brain). Así `contrato.md` remite a ellos sin copiarlos y no hay dos versiones que se separen.

#### 4.6 Salida: resultado de dominio tipado

Cada tipo de agente devuelve un **JSON con esquema propio** (lleva `version`), que el Engine valida. Lo que no cumple el esquema es un **fallo de la vuelta**. No hay acciones de GitHub genéricas: el Engine decide las transiciones y ejecuta todo en GitHub.

**`decidir-fase`**

```json
{
  "version": 1,
  "fase": "Implementando",
  "motivo": "TAREA-03 sin hacer; después quedan TAREA-04 y TAREA-05",
  "dudas": []
}
```

- `fase`: una de `fases` del Brain, `Humano`, `Terminado` o `Error`. Otra cosa → fallo de esquema.
- `motivo`: una línea, no vacía. Pide una sola unidad de trabajo. Se le pasa tal cual al agente de fase.
- `dudas`: obligatorio y no vacío si `fase` es `Humano`. Son las dudas abiertas de `dudas.md`, y con ellas el Engine compone la ronda (el Engine no lee `dudas.md`, cuyo formato es del Brain):
  `{ "id": "D-01", "pregunta": "...", "contexto": "...", "opciones": [ {"texto": "...", "recomendada": true}, {"texto": "..."} ], "respuesta_recomendada": "...", "descartado": "...", "abierto": "..." }`. La casilla «Otra: la escribo en un comentario `D-nn: ...`» la añade el Engine.
- `Error` es un fallo de la vuelta (sección 6.9).

**`fase`** (los campos del informe de vuelta)

```json
{
  "version": 1,
  "unidad": "TAREA-03 · Proyecto Angular",
  "hecho": "Qué se ha hecho, en dos o tres líneas, con los ficheros principales.",
  "queda": "nada",
  "compila": { "estado": "si", "orden": "proyecto.sh compilar", "resultado": "BUILD SUCCESS" },
  "tests":   { "estado": "no_ejecutados", "orden": "", "resultado": "" },
  "ha_surgido": { "tipo": "nada", "detalle": "" }
}
```

- `compila.estado`: `si | no | no_probado`. `tests.estado`: `pasan | fallan | no_ejecutados`. Con la orden exacta y lo que salió: lo que no se ha ejecutado se dice.
- `ha_surgido.tipo`: `nada | dudas | cambio_plan | nada_que_hacer | fallo_entorno`, y `detalle` (`D-02 en dudas.md`, `C-01 en cambios-plan.md`, qué falla del entorno).
- Los **commits** no van en la salida.

Con estos campos **el Engine compone** el informe de vuelta con formato fijo y le añade los SHA de los commits que ha traído del sandbox, **después** de subirlos:

```markdown
### Informe de vuelta · <Fase>

- **Unidad de trabajo**: ...
- **Hecho**: ...
- **Queda**: ...
- **Compila**: sí | no | no se ha probado — <orden> → <resultado>
- **Tests**: <orden> → <resultado> | no se han ejecutado
- **Ha surgido**: nada | dudas (...) | cambio de plan (...) | nada que hacer | fallo de entorno: <qué>
- **Commits**: a1b2c3d [Implementando] TAREA-03: proyecto Angular
```

Los SHA van **sin comillas invertidas** (dentro de código GitHub no los enlaza). El formato es estable para que `decidir-fase` lo lea siempre igual.

**`fusionar`**

```json
{ "version": 1, "resultado": "resuelto", "ficheros": ["servidor/src/.../TareaController.java"], "motivo": "...", "informe": { "...": "los campos del informe de vuelta" } }
```

- `resultado`: `resuelto | cancelado`. **Manda git**: el Engine da el conflicto por resuelto solo si no queda un merge a medias (`MERGE_HEAD`), la rama de desarrollo está dentro de `issue-N` y no quedan bloques de conflicto (6.7) en los ficheros que cambia la sesión; si la salida dice otra cosa, se apunta en el log y vale lo que dice git. El Engine compone el informe con la fase `Fusionando` y en **Ha surgido** `conflicto resuelto: <ficheros>` o `conflicto sin resolver: <ficheros y por qué>`.
- `motivo` es texto libre: la regla «una línea, no vacía» es solo del `motivo` de `decidir-fase`.

**`respuestas-dudas`** y **`respuestas-cerrar`**

```json
{ "version": 1, "resultado": "Pendiente", "comentario": "### Dudas resueltas\n- D-01 · ... → ...\n- **Desde**: <url de la ronda>" }
```

- `resultado`: `Pendiente | Humano | Cerrar`.
  - `Pendiente`: el issue vuelve al bucle (respuestas apuntadas, o «Que la fábrica siga»).
  - `Humano`: sigue esperando a la persona («Falta algo en tu respuesta»: el comentario dice solo lo que falta; la ronda sigue siendo la misma). El comentario **tiene que** empezar por `### Falta algo en tu respuesta`, y con `Pendiente` **no puede** empezar así: ese título es el que deja abierta la ronda (6.3), así que lo fija el esquema. **Con `Humano` no puede haber commits**: si los hay, es un fallo de esquema y esos commits se descartan (la ronda dejaría de valer).
  - `Cerrar`: lo que significa sale del **tipo de la ronda**: en `cerrar`, «Acepto cerrar» → cierre con fusión; en `dudas`, «Cerrarlo sin fusionar» → descarte. **Con `Cerrar` tampoco puede haber commits** (fallo de esquema; se descartan): lo que se fusiona es lo que la persona ha revisado.
- `comentario`: markdown, empieza por `### `. Es solo texto: el agente no elige dónde ni cuándo se publica. El Engine le quita cualquier `<!--` (para que no pueda imitar una marca; lo mismo con todo texto que no escribe el Engine, sección 7), lo recorta si pasa del tamaño máximo (7), le añade al final `- **Commits**: <SHA>...` con los commits que ha subido (el agente no los conoce como subidos) y lo publica **después** del push. Con `Cerrar` va vacío: el comentario lo pone el cierre o el descarte.

#### 4.7 Lo que puede tocar cada agente

Como en el sandbox los agentes corren con `--dangerously-skip-permissions`, el Engine comprueba mecánicamente los commits que trae (sustituye a las listas de permisos de hoy):

- `decidir-fase`: sus commits solo pueden tocar `<carpeta_issue>/dudas.md`.
- `respuestas-*`: sus commits solo pueden tocar `<carpeta_issue>/`.
- `fase` y `fusionar`: sin límite de ficheros (programan), pero nunca pueden reescribir la historia: lo que se trae tiene que ser descendiente del HEAD de antes de la sesión.
- **Ninguno** puede cambiar `.claude/skills/do-proyecto/` (sección 3). En `fusionar`, cada fichero de esa carpeta tiene que quedar como estaba en `issue-N` o como está en el commit de la rama de desarrollo que se trae (el merge puede traer los cambios que la persona hizo allí).
- Si no se cumple, es un fallo de la vuelta.

Tras cada sesión, antes de traer nada, el Engine comprueba también el **estado de git del sandbox**: tiene que estar en la rama `issue-N` y sin un rebase, merge o cherry-pick a medias (salvo el merge que se espera de `fusionar`, que se cancela antes de guardar los restos). Si no, es un fallo de la vuelta (`estado de git inválido`) y el sandbox se devuelve al HEAD de antes de la sesión.

Los **cambios sin commit** solo se guardan para `fase` y `fusionar` (`[<Fase>] restos sin commit`, 6.2; `[Fusionando] restos sin commit`, sin commit vacío, 6.2.8); los de `decidir-fase` y `respuestas-*` se descartan siempre: después de traer sus commits, el sandbox se deja en el HEAD traído con `reset --hard` y `clean`, para que no los suba la sesión siguiente.

**Commits que se descartan** (no se suben; el sandbox se devuelve al HEAD de antes de la sesión con `reset --hard` y `clean`, o se borra): en todos los casos en que subirlos podría meter en GitHub algo sin comprobar o invalidar una ronda:

1. Un agente ha tocado ficheros que no puede tocar o ha reescrito la historia (arriba).
2. Una respuesta `Humano` o `Cerrar` de `respuestas-*` trae commits (4.6).
3. Una sesión de `respuestas-*` o de `decidir-fase` falla por cualquier motivo (6.9): sus commits no tienen sentido sin su salida, y los de `respuestas-*` moverían el HEAD de la ronda.
4. Una vuelta cortada (caída del Engine o parada por señal): lo que quede en un sandbox sin subir no se sabe de qué sesión es ni si cumple esto, así que nunca se sube (6.1, 6.10, 8.8).
5. GitHub rechaza el push de `issue-N` porque alguien ha subido a la rama durante la vuelta: la historia no se reescribe nunca (decisión 39), así que esos commits se descartan y la vuelta siguiente parte de `origin/issue-N`. Igual si lo rechaza una protección de rama o un hook (decisión 45).
6. `fusionar` deja hecho el merge pero quedan bloques de conflicto en los ficheros (6.2.8): subirlo metería en `issue-N` la rama de desarrollo con marcas y la ronda `conflictos` ya no tendría sentido.
7. La sesión deja el sandbox con un estado de git inválido (arriba).

En todos estos casos «se descarta» es devolver el sandbox al HEAD de antes: el `clean` borra también lo que ignora git dentro del clon (`node_modules`, `target/`), para que ningún resto de una compilación anterior dé un fallo espurio; las cachés fuera del clon se quedan.

Solo cuando falla una sesión de `fase` o de `fusionar` (timeout, código ≠ 0, salida sin esquema, cuota de Claude agotada), sus commits se suben igual, sin informe (6.9): son trabajo de programación en `issue-N` que `decidir-fase` volverá a comprobar.

### 5. Ciclo de vida del issue y estados

Estados = columnas del tablero (opciones del campo `Status` de serie del proyecto, porque la API solo crea vistas de tablero agrupadas por `Status`), en este orden:

| Estado | Columna | Issue status de GitHub | Quién lo pone | Color |
| --- | --- | --- | --- | --- |
| Backlog (o sin tarjeta, o tarjeta sin columna) | Backlog | Backlog | Engine (issues nuevos), persona | GRAY |
| Pendiente | Pendiente | Todo | Persona (aprueba), Engine (tras respuesta) | GRAY |
| Cada fase del Brain | Su nombre | In progress | Engine | BLUE, YELLOW, ORANGE, PURPLE, por turnos |
| Hecho | Hecho | Done o Not planned (lo pone GitHub al cerrar) | Engine | GREEN |
| Humano | Humano | In review | Engine | RED |
| Respondido | Respondido | In progress | Persona | PINK (no lo usa ninguna fase) |

- Sin tarjeta o sin columna = Backlog: ante la duda, la fábrica no lo coge.
- Solo pueden mover tarjetas las cuentas con permiso de escritura en el proyecto. La persona mueve de Backlog a Pendiente (aprobar), de Pendiente a Backlog (retirar), de Humano a Respondido (he respondido) y de Humano a Pendiente (que siga sin responder la ronda; lo pide «Respuesta no recogida», 6.3).
- **El tablero manda**: el issue status es un reflejo. Si no se puede poner, se avisa en el log y se sigue. A un issue cerrado **nunca** se le pone status (uno abierto lo reabriría). Si una automatización de GitHub lo cambia, el siguiente movimiento lo corrige.
- Humano y Respondido no son fases: el Engine no lanza agentes de fase ahí. El Engine no coge issues en Backlog, Humano ni Hecho (un issue abierto en Hecho solo lo toca para terminar un cierre cortado, 6.2, paso 4).

### 6. El bucle del Engine

#### 6.1 Arranque

En este orden:

1. **Leer la configuración** (sección 2). Si no se puede leer o le falta un campo obligatorio: sale con error. Si no es 600: aviso.
2. **Cerrojo**: `flock` exclusivo y sin espera en `/run/lock/software-factory-<dueño>-<repo>-<hash>.lock` (un Engine por repositorio y máquina; `<hash>` son 6 hexadecimales del SHA-256 de `dueño/repo`, porque al sanear dos repositorios distintos pueden dar el mismo nombre, 8.1). Si está cogido, sale con un mensaje. Se libera solo al morir el proceso.
3. **Comprobaciones que paran** el proceso (no se arreglan sin tocar la máquina o la configuración): token inválido o que no es clásico con `repo`, `project` y `workflow` (cabecera `X-OAuth-Scopes`); `/dev/kvm` no existe o el usuario no puede leerlo y escribirlo; `sbx`, `docker` o `git` no instalados; Brain inválido (4.2).
4. **Clon propio**: si no existe en la carpeta de trabajo, se clona dejando la rama de desarrollo como única rama local (las demás solo como `origin/*`); si existe, `fetch --prune`. Se deja en la rama de desarrollo, igual que `origin/<rama>`, sin cambios ni merges a medias (los restos de una caída se deshacen: `merge --abort`, `reset --hard origin/<rama>` de un squash sin subir). Va antes de las comprobaciones que esperan porque estas miran `origin/<rama>` en el clon. Un fallo de red o de GitHub al clonar es de infraestructura: espera y reintenta (6.9); si `<rama>` no existe en GitHub, es una comprobación que espera (paso 5).
   - **Clon de otro repositorio**: si el clon que hay tiene como `origin` otro repositorio (se compara sin distinguir mayúsculas y sin el `.git` del final), el proceso para sin tocar nada: puede ser el clon de otra factoría, y la telemetría de `issues/` sería de ese otro repositorio. La persona usa otra carpeta de trabajo o borra la vieja entera.
   - **Clon roto**: un error de git en el propio clon al abrirlo, clonarlo o limpiarlo (clon corrupto, sin `origin`, sin permisos, disco lleno…), que no es de red ni de GitHub, se arregla **una vez**: se vacía la carpeta del clon (`<carpeta_trabajo>/clon`, solo lo que hay dentro, nunca nada fuera de ella; si es un enlace o un fichero, no se toca y el proceso para) y se vuelve a clonar, con un aviso en el log. Antes se mira otra vez si `<rama>` existe en GitHub: si no, es la comprobación que espera, no un clon roto. No se pierde nada: lo que haya sin subir en el clon es de una vuelta cortada y nunca se sube (4.7, caso 4). Si no se puede vaciar o vuelve a fallar, el proceso para. Tras el arreglo se borran todos los sandboxes de la factoría (su workspace era ese clon) y se vuelven a crear cuando hacen falta.

   *Cambiado en la tarea 24 por decisión de la persona*: antes no se decía qué pasaba con un clon roto o de otro repositorio.
5. **Comprobaciones que esperan** (el Engine lo dice claro en el log y reintenta cada `espera_min`, sin salir): login de Claude en sbx (`anthropic` en `sbx secret ls`); daemon de sbx (sección 8.6); GitHub accesible y `origin/<rama>` existe; el skill `do-proyecto` en la rama de desarrollo (sección 3).
6. **Avisos**: si existe el secreto `github` en sbx (el proxy se lo pondría a todos los sandboxes de la máquina); si `red` incluye GitHub o `**` y la denegación de GitHub por sandbox no funciona (sección 8.2; con sbx 0.55 funciona); si `persona` es la cuenta del token (2.2: las menciones no le notificarán).
7. **Tablero**: entre los proyectos de la cuenta dueña del repositorio, el que se llama como el repositorio. Si hay varios con ese nombre, el que ya está enlazado al repositorio; si sigue siendo ambiguo, no coge issues, lo dice en el log y espera. Si no existe ninguno, lo crea. Lo enlaza al repositorio si no lo está. Completa las columnas si han cambiado las fases (las que existen conservan su id y su color; las que sobran se borran solo si ninguna tarjeta las usa, si no se quedan al final; sus issues no se cogen hasta que la persona los mueva a otra columna, y el Engine solo lo apunta en el log, sin comentar en el issue). Vista de tablero `Kanban` si falta. Todo idempotente. La sincronización automática del proyecto con el issue status la apaga **la persona a mano** en la web al preparar el tablero (lo dice el README del Engine): la API de GitHub no deja leerla ni cambiarla, así que el Engine no la toca; si se queda encendida, como el tablero manda (§5), el siguiente movimiento corrige el issue status. *Cambiado en la tarea 19 por decisión de la persona*: antes decía que la dejaba apagada el Engine. *A comprobar al implementar*: que todo esto vale igual con repositorios y proyectos de organización.
8. **Etiqueta** `agente trabajando` (color `D93F0B`): se crea o actualiza.
9. **Plantilla** (sección 8.9): se construye si falta, si ha cambiado el hash o si es vieja.
10. **Limpieza de restos** (con un solo Engine por repositorio, todo lo que haya es de una caída):
    - Quita la etiqueta `agente trabajando` de todos los issues de este repositorio, también los cerrados.
    - Sandboxes de esta factoría (nombre con su prefijo y workspace = su clon): **nunca se sube nada de ellos** (4.7, caso 4: lo que no se subió es de una vuelta cortada). Uno de issue se conserva si el issue está en el bucle (abierto y en Pendiente o en una fase), devuelto a `origin/issue-N` (`reset --hard` y `clean`; las dependencias descargadas, fuera del clon, se quedan); si no, se borra con sus reglas de red. Los de red de seguridad que queden se borran.
    - La telemetría no se toca: una vuelta cortada por la caída tiene su línea `iniciada` sin línea final, y eso ya cuenta como fallo al leerla (9.3).

#### 6.2 Cada vuelta

Una vuelta trabaja **un** issue. El Engine **no recuerda nada entre vueltas**: todo sale de git, GitHub y la telemetría del issue (el tope y los fallos se cuentan con ella, 6.8 y 6.9), así que reiniciarlo no cambia lo que hace.

1. **Daemon de sbx** al día (8.6) y **plantilla** al día (8.9: se reconstruye si ha cambiado el hash o tiene más de 7 días).
2. **Skill `do-proyecto`** en `origin/<rama>` (sección 3). Si falta, no se coge ningún issue (con `--run-once`, sale con 1: sería esperar, 2.1).
3. **Sincronizar** (una sola lectura del tablero por vuelta): los issues abiertos sin tarjeta se añaden en Backlog, y a los que tienen tarjeta sin columna se les pone Backlog (§5; precisado en la tarea 23); los de Backlog, Pendiente y Respondido reciben su issue status si no lo tienen. Solo escribe lo que cambia. Un fallo aquí se apunta y no para la vuelta.
4. **Limpieza** con esa misma lectura:
   - Los sandboxes de issues que no están en el bucle (cerrados, en Backlog, Humano, Respondido o Hecho) se borran sin subir nada. Fuera de una vuelta un sandbox no tiene nada pendiente de subir (cada vuelta sube lo suyo antes de acabar), así que lo que hubiera sería de una vuelta cortada (4.7, caso 4).
   - Un issue **abierto con la tarjeta en Hecho** cuyo último comentario de la fábrica es «Cerrado» o «Cerrado sin fusionar» es un cierre o descarte cortado justo antes del último paso (6.5): se cierra (completado o not planned, según el comentario). Si el último comentario de la fábrica es otro, lo ha movido la persona y no se toca. Si GitHub da un error que repetir no arregla (6.9) al leer los comentarios de uno de estos issues o al cerrarlo, ese issue se salta: el Engine lo apunta en su log (WARN con el número del issue, la operación y el error), sin comentario en el issue ni línea de telemetría, y la vuelta sigue con los demás hasta elegir. Los fallos de infraestructura esperan como siempre (6.9). *Cambiado en la tarea 25 por decisión de la persona*: antes un error así de un solo issue paraba todas las vueltas.
5. **Elegir** (con la misma lectura): candidatos = abiertos, fuera de Backlog, autor con `write`/`admin`, sin bloqueos abiertos (`blocked_by` > 0 se salta), del más antiguo al más nuevo, y que pasen el filtro `-i` si lo hay. Primero el primero en **Respondido** (vuelta de respuesta, 6.3); si no hay, el primero **en el bucle** (Pendiente o una fase). Los saltados por permiso, bloqueo o columna desconocida se apuntan en el log. Sin candidatos: duerme `espera_min` (o sale, con `--run-once`).

Con el issue elegido, la vuelta escribe en su telemetría la línea `iniciada` (9.3). Desde aquí, **todo error que no sea de infraestructura (6.9), cuota de Claude o parada es un fallo de la vuelta del issue** (6.9): ningún error deja el issue repitiéndose para siempre sin pasar por la línea de vuelta y la cuenta de fallos.

6. **Etiqueta** `agente trabajando`.
7. **Rama**: `fetch`. Si no existe `issue-N` en GitHub, se crea desde `origin/<rama>` y se sube. Va antes que todo lo que puede fallar en el issue, así que una ronda (también la de `fallos`) siempre tiene un SHA de `issue-N` subido para su marca (6.6). Después, con `origin/issue-N` ya traído:
   - la **carpeta del issue** (`carpeta_issue`, 4.5; más de una es un fallo de la vuelta);
   - el **tope** (6.8): si toca, ronda del tope y fin de la vuelta.
8. **Traer la rama de desarrollo**:
   - Si `origin/<rama>` ya está dentro de `issue-N`: nada.
   - Si se puede fusionar sin conflictos: merge en el host (autor `git_autor`), push de `issue-N`.
   - Si hay conflictos: **sandbox del issue** (se crea y se prepara aquí si hace falta, como en el paso 9), se empieza el merge dentro (que se queda a medias), agente `fusionar`, se traen sus commits (4.7). Resuelto (lo dice git, 4.6): los cambios sin commit van a `[Fusionando] restos sin commit` (sin commit vacío), push, informe `Fusionando` y la vuelta sigue. Si no: se cancela lo que quede, se traen y suben los commits (`notas.md`), informe y **ronda `conflictos`** (6.6, que borra el sandbox); fin de la vuelta. Si el merge quedó hecho pero con bloques de conflicto, sus commits se descartan (4.7, caso 6) y la ronda lista esos ficheros. Si la sesión de `fusionar` falla (6.9), se cancela el merge, se suben sus commits sin informe y la vuelta acaba como fallo.
9. **Sandbox del issue** y **agente `decidir-fase`**. Antes de la **primera sesión de la vuelta** (aquí o en el paso 8), el sandbox se prepara: se crea si no existe; red, identidad y denegaciones de GitHub; y el clon se deja **exactamente en `origin/issue-N`** (`reset --hard` y `clean`), sea cual sea el estado en que estaba (fuera de una vuelta no hay nada pendiente de subir, 8.8). Se traen los commits de `decidir-fase` (el `[Humano] ...` de `dudas.md`, si lo hay), se comprueban (4.7) y se suben; sus cambios sin commit se descartan.
10. **Comentario de fase** (salvo con `Error`, que es un fallo y no se comenta, 6.9):

    ```markdown
    ### Fase: <fase>
    - **Antes**: <estado anterior>
    - **Motivo**: <motivo>
    ```
11. **Según la fase**:
    - **Humano**: ronda `dudas` con las dudas de la salida (6.6, que borra el sandbox).
    - **Terminado**: 6.4.
    - **Error**: fallo de la vuelta (6.9), sin comentario de fase.
    - **Una fase**: si cambia, se mueve la tarjeta. Agente `fase` en el sandbox. Después, en el sandbox (con el estado de git comprobado, 4.7): los cambios sin commit van a un commit `[<Fase>] restos sin commit`; si la sesión ha ido bien y no ha dejado ningún commit, uno vacío `[<Fase>] sin commits` (para que `decidir-fase` lo note). Si la sesión ha fallado o se ha quedado sin cuota, no hay commit vacío: la sesión ya queda en la telemetría (*cambiado en la tarea 27 por decisión de la persona*: antes el commit vacío no dependía de cómo acababa la sesión). El Engine trae la rama del sandbox, la **sube** y **después** publica el informe de vuelta con los SHA.
12. **Línea final de la vuelta** en la telemetría (sección 9.3) y **quitar la etiqueta**. Se hace al acabar cualquier vuelta, también la que falla. Si la vuelta se para con una parada limpia (señal, o lo que con `--run-once` sería esperar), la línea final es `cortada`, que no cuenta. Si la corta una caída del Engine, la línea `iniciada` se queda sin línea final y eso cuenta como un fallo (`vuelta cortada`): una vuelta que tumba el Engine una y otra vez acaba en la ronda `fallos` en vez de repetirse para siempre.

**Entre vueltas**: tras una vuelta que ha trabajado un issue y ha acabado sin error (con la cuota, la espera de 6.9), el Engine espera **20 s** antes de empezar la siguiente, porque GitHub tarda unos segundos en dar en sus lecturas lo que se acaba de escribir (medido en la tarea 19: hasta 5 s en los issues y 3 s en el tablero) y la vuelta siguiente leería el tablero y los comentarios de antes (por ejemplo, una tarjeta recién pasada de Respondido a Pendiente se leería aún en Respondido). Con `--run-once` no espera, porque sale tras la vuelta, y la parada corta la espera. Sin candidatos duerme `espera_min` (paso 5). *Cambiado en la tarea 25 por decisión de la persona*: antes se empezaba la vuelta siguiente enseguida.

#### 6.3 Vuelta de respuesta (issue en Respondido)

No cuenta para el tope ni trae la rama de desarrollo.

Empieza con `fetch` y la carpeta del issue (4.5), como el paso 7 de 6.2 (sin crear la rama: si `issue-N` no existe, la ronda no cuadra). Si hay más de una carpeta del issue, la vuelta falla (4.5), salvo que la última ronda sea `fallos`: esa se aplica sin carpeta (6.9), para que la persona pueda salir de ese fallo con «Cerrarlo sin fusionar» o «Falta algo en tu respuesta». Si debajo de la ronda `fallos` hay un cierre cuya fusión ya se subió, que sí necesita la carpeta, la vuelta falla. *Cambiado en la fase 2 por decisión de la persona*.

1. **Leer la ronda**: el último comentario de la fábrica cuya **segunda línea** es una marca de ronda (6.6). Si esa línea empieza por `<!-- factory:humano:` pero no se entiende, la marca está mal formada. Vale si su `N` es el del issue, si **todas** sus ediciones (`userContentEdits`) son de cuentas con `write`/`admin`, si **sigue abierta** y si su SHA cuadra con `issue-N`:
   - **Abierta**: después de ella la fábrica no ha publicado ningún comentario salvo «Respuesta no recogida», «Falta algo en tu respuesta» y «Falta algo en tu conflicto» (los que dejan la misma ronda). Cualquier otro comentario de la fábrica (la respuesta aplicada, «Reintentar», «Conflicto recogido», `### Verificación` de un cierre que falla...) la da por usada: una ronda ya aplicada no vuelve a valer aunque la persona mueva la tarjeta otra vez a Respondido.
   - `dudas`: HEAD de `issue-N` es **exactamente** el SHA de la ronda.
   - `cerrar`: HEAD es el SHA **o un descendiente** (la persona puede subir cambios durante la revisión: la red de seguridad del cierre los prueba, y con «Que la fábrica siga» `decidir-fase` ve commits sin prefijo y manda a Depurando).
   - `fallos`: HEAD es el SHA **o un descendiente** (con «Reintentar», la persona puede haber subido un arreglo a `issue-N` antes de responder, y la vuelta siguiente lo verá).
   - `conflictos`: no se mira el SHA de `issue-N` (la persona sube su merge); se usa el SHA de la rama de desarrollo de la marca (6.7).
   Los comentarios posteriores se cogen solo de cuentas con permiso y que no son de la fábrica (los de la cuenta del token sin la marca sí se cogen, 2.2).

   Antes de comprobar nada más (abierta, SHA; la rama `issue-N` puede estar ya borrada), se mira si es un **cierre o descarte cortado**, que se termina sin agente y sin leer respuestas:
   - después de la ronda la fábrica ya ha publicado «Cerrado» o «Cerrado sin fusionar»: se repite el final de 6.5 (cada parte mira si ya está hecha);
   - la ronda es `cerrar` y `origin/<rama>` tiene un commit `feat(#N): ...` **posterior a la ronda** (que no está en el SHA de la ronda; un issue reabierto puede tener otro de un cierre anterior) y ese commit, o la rama de desarrollo, no se diferencia de `issue-N` (sin contar la copia de la telemetría): la fusión ya se subió y solo faltó terminar, aunque la rama de desarrollo haya avanzado después (*cambiado en la tarea 32 por decisión de la persona*: antes se comparaba solo la rama de desarrollo entera, y un commit de otro en ella tapaba el corte); se comprueba (paso 5 de 6.5) y se sigue en el paso 6.

   Las rondas `fallos` no tapan el corte: si la última ronda es `fallos`, las dos comprobaciones se hacen con la última ronda que no es `fallos` (o con la primera `fallos`, si no hay otra), mirando todo lo publicado después de ella. Así también se termina, con cualquier respuesta a la ronda `fallos`, un cierre cuya fusión se subió y no cuadraba (6.5) si la persona deja la rama de desarrollo, o `issue-N`, igual que el otro: la fusión ya está hecha. Así, un cierre o descarte cortado que sigue fallando abre rondas `fallos` encima para avisar a la persona, y cualquier vuelta de respuesta de ese issue, también la de «Reintentar», empieza por terminarlo y no vuelve al bucle, salvo en dos casos, en que no se ve el corte y «Reintentar» lleva el issue a Pendiente: la persona ha cambiado `issue-N` después del squash sin llevar el cambio a la rama de desarrollo (la fusión subida ya no es la de `issue-N`), o ha borrado `issue-N` antes de que se publicara «Cerrado» (no hay rama con la que comprobar la fusión). Un «Cerrado» o «Cerrado sin fusionar» no es un corte si la telemetría del issue tiene después una vuelta de respuesta acabada en `bien`: ese cierre terminó (cerrar el issue es lo último, 6.5) y el issue se ha reabierto, así que no cuenta (tampoco su `feat(#N)`) y la vuelta sigue con la última ronda. *Cambiado en la tarea 32 por decisión de la persona*: antes una ronda `fallos` abierta encima de un cierre o descarte cortado lo tapaba, y «Reintentar» llevaba a Pendiente un issue ya fusionado o descartado.
2. **Si no vale**: no se aplica nada; comentario (sin marca de ronda) y el issue a Humano:

   ```markdown
   ### Respuesta no recogida
   @<persona>, no he recogido tus respuestas: <qué ha fallado>. <Qué hacer>.
   ```
   Entre los motivos, «la última ronda ya se aplicó» (no hay ninguna abierta). La persona sale de ahí moviendo la tarjeta a Pendiente (5).
3. **Según el tipo**:
   - `conflictos`: casillas y comprobación mecánica sin agente (6.7).
   - `fallos`: lo aplica el Engine sin agente (6.9).
   - `dudas`: agente `respuestas-dudas` en el sandbox del issue (se crea nuevo para esta vuelta).
   - `cerrar`: agente `respuestas-cerrar`, como en `dudas`.
4. **Aplicar el resultado del agente**: traer sus commits, comprobarlos (4.7) y subirlos (sus cambios sin commit se descartan); publicar el comentario; `Pendiente` → mover a Pendiente (el sandbox se queda para las vueltas siguientes); `Humano` → mover a Humano y borrar el sandbox; `Cerrar` → cierre o descarte (6.5), que borran el sandbox.
5. **Si la sesión del agente falla** (6.9): sus commits se descartan y se borra el sandbox (4.7, caso 3), no se comenta nada y el issue **se queda en Respondido** con la misma ronda, que sigue valiendo porque `issue-N` no ha cambiado. La vuelta siguiente lo reintenta. Si llega a `fallos_max`, ronda `fallos`: las respuestas no se han aplicado, y con «Reintentar» el issue va a Pendiente, donde `decidir-fase` verá las dudas aún abiertas y abrirá otra ronda.

#### 6.4 Terminado: red de seguridad y ronda de cierre

1. Red de seguridad sobre `issue-N` (8.7), apuntada en la telemetría.
2. Comentario:

   ```markdown
   ### Verificación
   - **Rama**: issue-N en a1b2c3d
   - **Resultado**: bien | falla
   - **Salida**: (si falla) las últimas 40 líneas
   ```
3. Si **falla**: el issue sigue en el bucle; la vuelta siguiente irá a Depurando con esa salida (la lee `decidir-fase` en los comentarios). No es un fallo de la vuelta.
4. Si **pasa**: ronda `cerrar` (6.6) y se borra el sandbox del issue.

#### 6.5 Cierre y descarte

**Cierre** (ronda `cerrar` con resultado `Cerrar`), parando en el primer fallo:

1. `issue-N` al día con GitHub; se trae `origin/<rama>` a `issue-N` con un merge normal. Si hay conflicto: se cancela, **ronda `conflictos`** («al cerrar», con los ficheros en conflicto en el propio comentario, 6.6) y fin. Si no, push de `issue-N`. Si GitHub rechaza ese push porque alguien ha subido a `issue-N`, se tira el merge y se vuelve a empezar el paso 1 (cuenta como uno de los tres intentos del paso 4).
2. `git merge --squash issue-N` en la rama de desarrollo local, commit `feat(#N): <título exacto del issue>` (autor `git_autor`), con la copia de la telemetría del issue en `<carpeta_issue>/telemetria.jsonl` (la `carpeta_issue` de esta vuelta) en el mismo commit. Es la telemetría hasta ese momento: la red de seguridad del paso 3 queda en `issues/<N>/` y en el bloque de «Cerrado», y la línea final de esta vuelta solo en `issues/<N>/` (se escribe después de publicar «Cerrado»); ninguna de las dos entra en git. Si no hay nada que fusionar: si `origin/<rama>` ya tiene un `feat(#N): ...` posterior a la ronda, es un cierre cortado (se sigue en el paso 5); si no, es un fallo de la vuelta.
3. **Red de seguridad sobre la rama de desarrollo local con el squash, antes del push** (el sandbox la trae del clon del Engine, no hace falta que esté en GitHub). Si falla: se deshace el squash (`reset --hard origin/<rama>`), comentario `### Verificación` (Rama: `<rama>` con el squash) y el issue a **Pendiente** (irá a Depurando y habrá otra ronda de cierre).
4. Push de la rama de desarrollo. Si lo rechazan porque alguien ha subido algo: se deshace el squash y se vuelve al 1; **tres intentos**. Si lo rechaza una protección de rama o un hook: se deshace el squash y es un fallo de la vuelta con el mensaje de GitHub (decisión 45).
5. Comprobar la fusión (después de un `fetch`): el squash está en la historia de `origin/<rama>` (aunque alguien haya subido después) y el squash e `issue-N` no se diferencian (sin contar la copia de la telemetría). Se apunta el SHA de `issue-N` que se ha comprobado. *Cambiado en la tarea 32 por decisión de la persona*: antes se pedía `HEAD` = `origin/<rama>` y se comparaba `origin/<rama>` con `issue-N`, así que un commit de otro subido justo después abría la ronda `fallos` aunque la fusión estuviera bien.
6. Solo entonces, en este orden, y **cerrando el issue lo último** (así una caída deja el issue abierto y la vuelta siguiente lo recoge como cierre cortado, 6.3 y 6.2, paso 4):
   1. Comentario «Cerrado».
   2. Borrar la rama remota `issue-N`, solo si sigue en el SHA comprobado en el paso 5. Si ha cambiado (alguien ha subido después), se conserva y el comentario lo dice. El clon del Engine no tiene ramas locales `issue-N` (8.4).
   3. Borrar el sandbox.
   4. Tarjeta a **Hecho**.
   5. Cerrar el issue como completado.

   ```markdown
   ### Cerrado
   - **Fusionado en `<rama>`**: <SHA corto> feat(#N): <título>
   - **Red de seguridad** (en un clon limpio, antes del push): bien.
   - **Rama**: `issue-N` borrada | `issue-N` se conserva en GitHub: ha cambiado después de la comprobación (en <SHA corto>).

   <!-- factory:telemetria -->
   ...tablas...
   ```

Si algo falla antes del 5, no se cierra ni se borra nada y la rama de desarrollo local queda como en el remoto. Un fallo de GitHub o de sbx es de infraestructura: se reintenta la misma operación (6.9). Tres pushes rechazados seguidos son un fallo de la vuelta (6.9): el squash ya está deshecho y el issue se queda en Respondido. Si la comprobación del 5 no cuadra (la fusión ya está subida pero no es lo esperado), no se reintenta nada solo: se abre directamente la ronda `fallos` con lo que no cuadra, porque cualquier arreglo automático tocaría la rama de desarrollo. El paso 6 se puede repetir sin daño: cada parte mira antes si ya está hecha (comentario «Cerrado» publicado **después de la ronda que se aplica**, rama y sandbox borrados, tarjeta en Hecho, issue cerrado); lo que haya de un cierre anterior de un issue reabierto no cuenta. Una caída entre el push y el final la recoge la vuelta siguiente como cierre cortado (6.3); si la caída es entre la tarjeta a Hecho y cerrar el issue, lo cierra la limpieza (6.2, paso 4).

Si la rama remota `issue-N` se conserva porque ha cambiado entre la comprobación y el borrado (ya publicado «Cerrado»), solo se apunta en el log: no se borra nada que no se haya comprobado.

**Descarte** (cerrar sin fusionar: resultado `Cerrar` en una ronda `dudas`, o «Cerrarlo sin fusionar» en una ronda `fallos` o `conflictos`), con el mismo criterio de orden: comentario `### Cerrado sin fusionar` (la persona ha pedido cerrarlo; la rama `issue-N` se conserva en GitHub) con el bloque de telemetría, borrar el sandbox, Hecho y, lo último, cierre como **not planned**. La rama remota se conserva.

#### 6.6 Humano: las rondas

Una ronda es un comentario que pasa el issue a Humano. Abrir una ronda borra el sandbox del issue (8.8). Lo que la persona responda vale para esa ronda y solo para ella. En GitHub lleva tres líneas que pone y quita el Engine: `<!-- factory -->`, la marca de ronda y `### <título>`; después `@<persona>, <texto>`.

- Marca de ronda: `<!-- factory:humano:<tipo>:<N>:<SHA completo> -->`, con el SHA de `issue-N` **ya subido**. Va siempre en la **segunda línea** del comentario y solo ahí se busca: una marca en otro sitio no es una marca. Una segunda línea que empieza por `<!-- factory:humano:` y no se entiende es una marca mal formada (6.3).
- La rama `issue-N` existe siempre antes de que se pueda abrir una ronda (6.2, paso 7; en una vuelta de respuesta, la ronda que se aplica ya la tenía). Si aun así no existe en GitHub al abrir la ronda `fallos` (la ha borrado la persona), la marca lleva el SHA de `origin/<rama>`: la vuelta siguiente creará `issue-N` desde ahí, así que «el SHA o un descendiente» se sigue cumpliendo.
- En la ronda `conflictos` la marca lleva además el SHA completo del commit de la rama de desarrollo que se quería traer: `<!-- factory:humano:conflictos:<N>:<SHA issue>:<SHA rama> -->`. Es la única fuente fiable para la comprobación de 6.7 sin que el Engine guarde estado propio; el mismo SHA sale en el texto, en la orden `git merge <commit>`.

| Tipo | Cuándo | Título | Qué lleva |
| --- | --- | --- | --- |
| `dudas` | `decidir-fase` devuelve Humano | `Dudas: falta tu respuesta` | Cómo responder y cada duda con su pregunta, contexto, opciones como casillas (la recomendada primera, «(recomendada)»; la última «Otra: la escribo en un comentario `D-nn: ...`»), respuesta recomendada, descartado y abierto |
| `dudas` | Tope de vueltas (6.8) | `Tope de vueltas` | La duda fija `D-tope`, solo en el comentario (no se escribe en `dudas.md`): seguir otras `tope_vueltas` vueltas (recomendada), cambiar el plan (lo explico en un comentario `D-tope: ...`), cerrarlo sin fusionar, Otra |
| `cerrar` | Terminado con la red bien | `Terminado: falta tu revisión` | Enlace a `https://github.com/<dueño>/<repo>/compare/<rama>...issue-N`, commits (`origin/<rama>..issue-N`), `git diff --stat origin/<rama>...issue-N`, el mensaje de la fusión, `- [ ] Acepto cerrar` y `- [ ] Que la fábrica siga (lo explico en un comentario)` |
| `conflictos` | Conflicto que `fusionar` no resuelve, o al cerrar | `Conflicto: falta tu ayuda` | Qué chocaba (al traer la rama de desarrollo, lo dice `notas.md`; al cerrar, donde no hay agente `fusionar`, el Engine pone en el comentario los ficheros en conflicto que da `git merge` en el host; con un merge que quedó con bloques de conflicto, esos ficheros), cómo resolverlo a mano (bajar el código, `git switch issue-N`, `git merge <commit de la rama de desarrollo>`, resolver, commit, `git push origin issue-N`) y dos casillas: `- [ ] Ya está resuelto` (comprobación mecánica, 6.7) y `- [ ] Cerrarlo sin fusionar` (descarte, 6.5) |
| `fallos` | `fallos_max` fallos seguidos en el issue (6.9) | `Fallos: falta tu ayuda` | Qué ha fallado (tipo de fallo de cada intento y lo último de su salida) y dos casillas: `- [ ] Reintentar` y `- [ ] Cerrarlo sin fusionar` |

«Cómo responder» (en todas: dudas, la del tope, cerrar, conflictos y fallos): marca **una casilla por pregunta**; si eliges «Otra» (o «Que la fábrica siga»), escribe un comentario tuyo con lo que quieres (una línea `D-nn: ...` por duda); cuando acabes, **mueve la tarjeta a Respondido**. Desaparece la alternativa «con Claude».

La ronda del tope la aplica `respuestas-dudas` como cualquier otra: apunta la respuesta en `dudas.md`; «Cambiar el plan» va a `cambios-plan.md`; «Cerrarlo sin fusionar» devuelve `Cerrar` (descarte).

Los textos de todos los comentarios que cambian respecto a hoy (rondas sin la alternativa con Claude, ronda de conflicto con git a mano y sus casillas, «Respuesta no recogida», ronda `fallos`) se redactan en el diseño del Engine y los revisa la persona.

#### 6.7 Conflicto respondido: comprobación mecánica

Cuando un issue con ronda `conflictos` llega a Respondido, el Engine, sin agente, mira primero las casillas:

- «Cerrarlo sin fusionar» → descarte (6.5).
- Ninguna o las dos → comentario «Falta algo en tu respuesta» y Humano con la misma ronda (como en `fallos`, 6.9).
- «Ya está resuelto» → la comprobación:

1. `fetch` de `issue-N`.
2. Comprueba que `issue-N` es descendiente del `<SHA issue>` de la marca (la persona no ha reescrito la rama), que contiene el `<SHA rama>` de la marca (si la rama de desarrollo ha avanzado después, lo trae la vuelta siguiente como siempre, con o sin conflicto) y que no quedan **bloques de conflicto** en los ficheros que cambian entre `<SHA issue>` y el HEAD de `issue-N`. Un bloque de conflicto es una línea que empieza por `<<<<<<< `, después una `=======` y después una que empieza por `>>>>>>> `, en ese orden; una línea `=======` suelta (un subrayado de Markdown, por ejemplo) no lo es. No compila: lo hará Depurando.
3. Si está bien: comentario de que se ha recogido y el issue a **Pendiente**; la vuelta siguiente irá a Depurando (`decidir-fase` trata un merge de la rama de desarrollo como código sin probar).
4. Si no: comentario que dice qué falta y el issue vuelve a **Humano** con la misma ronda.

#### 6.8 Tope de vueltas

- `tope_vueltas` (30) vueltas en el bucle de un issue → ronda de tope (6.6) y Humano.
- Se mira después de traer la rama (6.2, paso 7), para que la marca lleve el SHA actual de `issue-N`. La fase y el motivo que cita el texto salen del último comentario `### Fase` de la fábrica. Esa vuelta escribe la línea final `normal`/`bien` (ha hecho lo que tocaba: abrir la ronda).
- Se cuenta con la **telemetría del issue** (sobrevive a un reinicio y no depende de qué otros issues se cojan entre medias): las líneas de vuelta (9.3) de tipo `normal` con resultado `bien` desde la última línea de tipo `respuesta` con resultado `bien` (o desde el principio si no hay ninguna). Así la cuenta vuelve a cero cada vez que la persona responde una ronda, también la del propio tope («seguir otras `tope_vueltas` vueltas»). No cuentan las vueltas que fallan ni las cortadas.

#### 6.9 Fallos y reintentos

**Fallo de una vuelta en un issue**: lo que es culpa del issue y no de la máquina: la sesión del agente se pasa de tiempo, Claude sale con código ≠ 0, su salida no cumple el esquema, `decidir-fase` devuelve `Error`, sus commits tocan lo que no debe o reescriben la historia (4.7), la sesión deja un estado de git inválido (4.7), hay más de una carpeta de planes del issue (4.5; no en la vuelta de respuesta a una ronda `fallos`, 6.3; *cambiado en la fase 2 por decisión de la persona*), el push de `issue-N` rechazado (8.4; sus commits se descartan), un push rechazado por una protección de rama o un hook (con el mensaje de GitHub; no se reintenta), tres pushes rechazados en el cierre (6.5), nada que fusionar en el cierre, el sandbox del issue o de la red de seguridad no se puede crear o ha desaparecido mientras sbx funciona (abajo), y la vuelta cortada por una caída del Engine (9.3).

**Regla general**: una vez elegido el issue (6.2, paso 5), **todo error que no sea de infraestructura conocida** (abajo), cuota de Claude o parada es un fallo de la vuelta de ese issue, aunque no esté en la lista: un error inesperado de git en el host (por ejemplo, un merge que falla aunque se sabía limpio, o leer una carpeta), un dato que no cuadra... Así ningún error deja el issue repitiéndose para siempre sin pasar por la cuenta de fallos. Entonces:

- La vuelta **no cuenta** para el tope y se reintenta en la vuelta siguiente.
- Commits: los de una sesión de `fase` o de `fusionar` se traen y se suben igual (con `[<Fase>] restos sin commit` si quedan cambios, pero sin el commit vacío `[<Fase>] sin commits`, que solo va tras una sesión que ha ido bien; *cambiado en la tarea 27 por decisión de la persona*), **sin informe**: la vuelta siguiente verá commits sin informe y los volverá a comprobar (regla de `decidir-fase`). Los de cualquier otro caso se descartan (4.7).
- No se comenta cada fallo en el issue: queda en el log y en la telemetría (línea de vuelta con resultado `fallo` y el motivo).
- Los fallos se **cuentan con la telemetría del issue** (sobrevive a un reinicio): las líneas de vuelta con resultado `fallo` desde la última con resultado `bien`, más las vueltas cortadas por una caída (una `iniciada` sin línea final, 9.3); las de resultado `cuota` o `cortada` no cuentan ni cortan la cuenta. Con `fallos_max` (3) seguidos, **ronda `fallos`** (6.6) y Humano. El Engine la aplica sin agente, en una vuelta de respuesta: «Reintentar» → Pendiente (la línea de esa vuelta es `bien`, así que la cuenta empieza de cero), salvo que debajo haya un cierre o descarte cortado, que se termina antes (6.3 paso 1; *cambiado en la tarea 32 por decisión de la persona*); «Cerrarlo sin fusionar» → descarte (6.5); ninguna o las dos → comentario «Falta algo en tu respuesta» y Humano con la misma ronda.

**Fallo de infraestructura** (no es de ningún issue): los errores de la API de GitHub, de git contra GitHub (red, autenticación), de sbx y de docker, salvo los que esta sección da como fallo del issue (push rechazado, errores que repetir no arregla, sandbox que no se crea o no existe con sbx vivo). **Se reintenta la misma operación**, dentro de la vuelta, sin contarlo en ningún issue y **sin parar el Engine** (hoy se para). Esperas: 1, 2, 5 y 10 minutos y después cada 10; con el cupo de GitHub agotado, hasta la hora que dé GitHub (`Retry-After` o `X-RateLimit-Reset`). Mientras espera no tiene cogido el cerrojo de sbx (8.6). Como la operación se repite hasta que sale, lo que sigue en la vuelta (subir, después comentar) mantiene su orden: no hay vueltas perdidas ni comentarios pendientes que guardar.

- **Crear el sandbox del issue**: si falla, el Engine prueba sbx con una orden que no depende del issue (`sbx ls`). Si esa también falla, es infraestructura (reintenta); si sbx responde, es un fallo de la vuelta del issue. Así un issue que no consigue su sandbox acaba en la ronda `fallos` y no deja parados a los demás, sin que el Engine tenga que recordar nada.
- **sbx no puede lanzar una orden en el sandbox** (código 125, por ejemplo porque alguien lo ha borrado a mano): se mira con `sbx ls` si el sandbox existe. Si sbx responde y el sandbox no está, es un fallo de la vuelta del issue (la vuelta siguiente lo crea de nuevo); si sbx no responde, es infraestructura.
- **Errores de GitHub que repetir no arregla** (un 422 por un texto o un dato no válido, un 404 de algo del issue que debía existir): son un fallo de la vuelta del issue, no de infraestructura, para no quedarse reintentando para siempre. Los 5xx, los de red y los de cupo sí son de infraestructura; un 401 se reintenta y se dice en el log que el token no es válido. Un 404 al preguntar si existe una rama es «no existe», y al pedir el permiso de una cuenta es «sin permiso»: no son errores.
- **Tablero o columna borrados con el Engine en marcha**: si GitHub dice que no existe el tablero (o que no existe una opción de `Status`), se vuelve a preparar el tablero como al arrancar (6.1, paso 7) en la misma vuelta y se repite la operación una vez. Si sigue fallando, es infraestructura y el log dice claramente qué falta.
- **Cuota de Claude agotada** (se reconoce en el JSON de salida): la sesión acaba, sus commits siguen la regla de los fallos (arriba), la línea de vuelta es `cuota` (contarla mandaría el issue a Humano sin culpa) y el Engine espera con las mismas esperas antes de la vuelta siguiente.

Lo que termina el proceso: configuración ilegible, cerrojo ocupado, las comprobaciones de 6.1 paso 3 (Brain inválido incluido), un clon propio de otro repositorio o roto que no se puede rehacer (6.1 paso 4), la señal de parada y, con `--run-once`, el final de la vuelta o lo que la haría esperar (2.1). *Cambiado en la tarea 24 por decisión de la persona*: añadido el clon.

#### 6.10 Parada limpia por señal

Con SIGTERM o SIGINT:

- No coge trabajo nuevo.
- Mata a todos sus procesos hijos (el grupo de procesos entero: un `kill` solo al padre deja vivos los hijos).
- Si hay un agente corriendo en un sandbox, para ese sandbox (lo que corre dentro no muere al matar `sbx exec`).
- No sube nada de la vuelta cortada (4.7, caso 4). Escribe su línea final con resultado `cortada`, que no cuenta para el tope ni para los fallos ni corta sus cuentas (9.3): una parada limpia no es culpa del issue. Lo mismo hace `--run-once` cuando sale porque tendría que esperar.
- Si estaba en medio de un cierre y el squash no se ha subido, deja la rama de desarrollo local como `origin/<rama>`.
- Quita la etiqueta `agente trabajando` del issue en curso y suelta los cerrojos.
- Sale con 0. Lo que quede a medias lo recoge la limpieza del arranque siguiente (6.1, paso 10).

### 7. GitHub

Todo con la API directa (go-github para REST y githubv4 para GraphQL) y el token de la configuración. Ni `gh` ni `node` en el host.

**Lee**:

- El repositorio (dueño, nombre, `planningStatuses` para los ids del issue status) y la cuenta del token.
- Los issues abiertos con su autor (REST, paginado, sin pull requests); título, cuerpo y estado de uno.
- Los comentarios de un issue (**siempre paginados**: sin paginar solo llegan los 30 primeros); las ediciones de un comentario (`userContentEdits`, GraphQL; una cuenta borrada sale como `ghost`).
- El permiso de una cuenta en el repositorio (`write` o `admin` = tiene permiso), con caché **por vuelta**: retirar el permiso a alguien surte efecto enseguida.
- Los bloqueos: `issue_dependencies_summary.blocked_by` (REST) cuenta los abiertos.
- El issue status (REST `status.name`).
- El tablero: **una consulta propia por vuelta**, paginada de 100 en 100, con `fieldValueByName(name:"Status")` (2–4 puntos). Nunca el equivalente de `gh project item-list` (~1186 puntos: agotó el cupo de 5000 por hora en una hora). El cupo se comparte con todo lo que use esa cuenta; se miran las cabeceras `X-RateLimit-*`, no la consulta `rateLimit`.

**Escribe**:

- Comentarios de la fábrica: empiezan por la marca `<!-- factory -->` y son de la cuenta del token (las dos cosas; 2.2). Los textos se manejan siempre sin marcas. **Todo texto que no escribe el Engine** se publica sin `<!--` y recortado, para que nunca pueda parecer una marca: lo que viene de un agente (campos del informe, dudas, comentario de respuesta), la salida de `proyecto.sh` en `### Verificación`, lo último de la salida de una sesión en la ronda `fallos`, los asuntos de los commits, los nombres de fichero del `diff --stat` y los mensajes de error de GitHub.
- Rondas (6.6), «Respuesta no recogida», «Falta algo en tu respuesta» de `fallos` y `conflictos`, `### Fase`, informes, `### Verificación`, `### Cerrado`, `### Cerrado sin fusionar`, la recogida de un conflicto.
- Siempre **después del push** de los commits que citan: GitHub solo enlaza un SHA si el commit ya está en el remoto al crear el comentario y no lo corrige después.
- Tamaño: un comentario no pasa de 65 536 caracteres; el bloque de telemetría ocupa como mucho 60 000 bytes (si no cabe, el JSON va sin sesiones y después la tabla por sesión pierde sus primeras filas).
- La etiqueta `agente trabajando`: crear, poner, quitar.
- El issue status con la mutación `setIssueStatus` (ids de `planningStatuses`), solo si cambia y **nunca a un issue cerrado**.
- El tablero: crear proyecto, enlazarlo, opciones de `Status` (`updateProjectV2Field` con la lista completa, conservando ids), vista, añadir tarjeta (idempotente) y poner su columna.
- Cerrar un issue como completado o not planned.
- git: push de `issue-N` y de la rama de desarrollo (solo de avance rápido; nunca forzado), borrar la rama remota (solo si sigue en el SHA comprobado, 6.5). Un push puede rechazarse por no ser de avance rápido (alguien ha subido antes) o por una protección de rama o un hook del repositorio: el segundo es un fallo de la vuelta con el mensaje de GitHub y no se reintenta (6.9).

Los formatos que no cambian están hoy en `formatos.md` («Los comentarios de Humano», «Responder desde GitHub», «La verificación», «Telemetría»); pasan al Brain, salvo los que escribe el Engine, que se documentan con el Engine.

### 8. Sandboxes

#### 8.1 Nombres

- Dueño y repositorio se sanean: minúsculas, y lo que no sea `[a-z0-9-]` pasa a `-`. Al sanear, dos repositorios distintos pueden dar el mismo nombre (`a-b/c` y `a/b-c` dan `a-b-c`; `my.repo` y `my-repo`, igual), así que el prefijo lleva **siempre** 6 hexadecimales del SHA-256 de `dueño/repo`: `<dueño>-<repo>-<hash>-`. El cerrojo de la factoría usa el mismo nombre (6.1, paso 2).
- Del issue: `<dueño>-<repo>-<hash>-issue-N`, único en la máquina.
- Red de seguridad: `<dueño>-<repo>-<hash>-verificar-<rama saneada>`.
- Límite de longitud de los nombres de sbx: 63 caracteres (medido con sbx 0.55). La parte `<dueño>-<repo>` se recorta **siempre** a 30 caracteres, una sola vez en el prefijo (el hash se queda, así que sigue siendo único), para que todos los sandboxes de una factoría tengan el mismo prefijo y quepan `issue-` y cualquier número; en el de verificación, si aun así pasa de 63, se corta el final de la rama. *Cambiado en la tarea 20 por decisión de la persona*: antes se recortaba solo si un nombre pasaba del límite.
- sbx no tiene etiquetas: un sandbox es de una factoría si su nombre lleva su prefijo **y** su workspace es el clon de esa factoría. Los demás no se tocan nunca.

#### 8.2 Creación

- `sbx --no-input create --clone --skills off --name <nombre> -t <plantilla> --pull never --no-progress claude <clon del Engine>`. Si ya existe, `create` falla: se mira antes con `sbx ls`. **`--skills off`** es lo que hace cierto que dentro no hay skills personales salvo los que se copian (8.3): sin la opción, sbx 0.55 monta en `~/.claude/skills` un almacén de skills compartido de solo lectura, donde no se pueden poner los del Brain y se verían los de la persona, que ganarían por nombre (medido: `touch` da «Read-only file system» y `rm -rf` «busy»). *Cambiado en la tarea 21 por decisión de la persona.*
- El clon del sandbox está en la misma ruta que el clon del Engine, parte de su rama activa y solo ve lo que tiene commit. Su `origin` es `/run/sandbox/source`, el clon del Engine montado de solo lectura, no GitHub: sus `origin/*` son las ramas locales del clon del Engine, y dentro no hay ningún token (medido con sbx 0.55). *Corregido en la tarea 21 por decisión de la persona*: antes decía que su `origin` era GitHub.
- Identidad de git: `git config --global user.name factory` y `user.email factory@localhost` (esos commits no llegan a la rama de desarrollo tal cual: el squash los junta).
- Red: los hosts de `red` con reglas **solo para ese sandbox** (`sbx policy allow network --sandbox <nombre> <host>`); la política global no se toca. Los que ya tiene no se repiten. Si el sandbox ya existía, no se crea: se le vuelven a poner la red, la identidad de git y las denegaciones de GitHub (así un cambio de `red` llega sin borrar nada, y un sandbox que una caída dejó a medias queda completo; quitar un host no se lo quita a los que ya existen).
- **GitHub queda fuera** aunque `red` lo pida (`**` incluido): el Engine añade reglas de denegación de GitHub por sandbox, para que el agente no lea el issue sin filtrar ni haga `fetch` del remoto. sbx 0.55 lo admite (`sbx policy deny network --sandbox`, y la denegación por sandbox gana a un permiso global). Si al implementarlo fallara, la alternativa elegida es avisar al arrancar cuando `red` incluye GitHub o `**`.
- Todo o nada: un sandbox nuevo que se queda a medias (sin red o sin identidad) se borra.

#### 8.3 Qué se copia dentro

Antes de cada sesión de agente, fuera del clon:

- El Brain: skills en `~/.claude/skills/` y subagentes en `~/.claude/agents/` del usuario del sandbox (Claude Code los ve como personales), con `formatos.md` y `contrato.md` dentro de un skill común.
- `~/factory/entrada.json` y los esquemas de salida en `~/factory/esquemas/` (4.5).

Se copian con `sbx exec` y un tar por la entrada estándar (nunca la terminal), o con `sbx cp` si sirve con carpetas.

#### 8.4 Ramas entre el host y el sandbox

- **En el host** solo hay una rama local, la de desarrollo: `issue-N` se trabaja sobre `origin/issue-N` sin rama local (el merge, en HEAD separado, se sube directamente a `issue-N`). Así nunca queda una `issue-N` local atrasada o a medias que solo se arreglaría forzando.
- **Del host al sandbox**: el clon del Engine está montado de solo lectura y al día en `/run/sandbox/source`. Dentro, antes de la primera sesión de cada vuelta: `git fetch /run/sandbox/source refs/remotes/origin/issue-N` y el clon se deja **exactamente** en ese commit, en la rama `issue-N`: se cancela cualquier rebase, merge o cherry-pick a medias, `reset --hard` y `clean -dx` (también lo que ignora git dentro del clon, como `node_modules` o `target/`: ningún resto de una vuelta anterior puede dar un fallo espurio; las cachés fuera del clon se quedan). No se usa `merge --ff-only`: si la persona ha borrado o rehecho `issue-N`, el sandbox quedaría desfasado y fallaría en cada vuelta sin culpa del issue. Lo que hubiera en el sandbox es de una vuelta cortada y nunca se sube (8.8). Para la red de seguridad, una copia nueva de la rama (aunque no esté en GitHub). La rama de desarrollo, para el merge con conflicto, también llega así.
- **Del sandbox al host**: el remoto `sandbox-<nombre>` que sbx crea en el clon del Engine (solo admite fetch). **Solo existe mientras el sandbox está en marcha** (sbx lo quita al pararse y los sandboxes se paran solos cuando nadie los usa): antes se arranca con `sbx exec <nombre> true`.
- **Push lo hace el Engine**: trae la rama (solo a `FETCH_HEAD`, sin actualizar ninguna ref del clon), la sube a GitHub (solo de avance rápido: si no lo es respecto de `origin/issue-N`, GitHub la rechaza; entonces se descartan los commits de esa sesión y es un fallo de la vuelta, 6.9; igual si la rechaza una protección o un hook) y después publica los comentarios.

#### 8.5 Tiempos y ejecución

- El límite va **dentro**: `sbx exec -w <clon> <nombre> timeout <límite> <orden>`. Un timeout solo en el host no mata lo de dentro.
- En el host, un límite de `<límite> + 300 s`, con SIGKILL 60 s después si sbx no acaba (sbx captura SIGTERM).
- Código 124: timeout. **137 solo es timeout si ha pasado el límite del host**: un proceso matado con SIGKILL dentro también da 137.
- Con timeout, se para el sandbox (`sbx stop`).
- **Nunca se le da la terminal a sbx como entrada** y se usa `--no-input`: tras una actualización, sbx pregunta en la terminal si reinicia el daemon y el proceso se queda esperando sin que se vea. Con un timeout, además, sbx en un grupo de procesos de fondo que lee la terminal se queda parado para siempre (SIGTTIN).

#### 8.6 El daemon de sbx

Cuando sbx se actualiza, su daemon sigue con la versión vieja y **todas** las órdenes fallan («needs to restart», «sbx daemon restart») hasta reiniciarlo. Reiniciarlo para los sandboxes de **todas** las factorías de la máquina, así que se coordina con un **cerrojo de máquina** en `/run/lock`: cada Engine lo coge compartido durante la parte de la vuelta que usa sandboxes (así un reinicio nunca para a medias una sesión de agente ni deja un sandbox entre dos órdenes que dependen una de otra) y **lo suelta durante las esperas** de infraestructura; el reinicio lo coge exclusivo, así que espera a que las demás factorías acaben esa parte de su vuelta o se pongan a esperar; con el exclusivo cogido vuelve a mirar si el daemon sigue pidiendo reinicio (otra factoría puede haberlo reiniciado mientras esperaba), para no reiniciarlo dos veces seguidas. Al empezar cada vuelta, sin ninguna orden de sbx en marcha (no tiene el compartido), el Engine comprueba el daemon y, si hace falta, lo reinicia (`sbx --no-input daemon restart`) con ese cerrojo y lo apunta. Una orden que falla porque el daemon pide reinicio es de infraestructura: el Engine suelta el compartido, y antes de reintentarla comprueba el daemon y, si hace falta, lo reinicia él con el exclusivo. Los sandboxes conservados arrancan solos con el siguiente `sbx exec`.

#### 8.7 Red de seguridad

- Un sandbox **nuevo** cada vez (si queda uno con ese nombre de una verificación cortada, se tira), con la plantilla, identidad y red.
- Trae la rama a verificar del clon del Engine (`origin/issue-N`, o la rama de desarrollo local con el squash sin subir).
- Lanza `sh .claude/skills/do-proyecto/proyecto.sh verificar` con `verificar_timeout_s` dentro (con `sh`, para no depender del bit de ejecución). Sin Claude.
- Guarda la salida en `issues/<N>/verificar.log` de la factoría; sale bien solo con 0.
- Se borra siempre al acabar.

#### 8.8 Vida, parada y borrado

- El sandbox del issue vive mientras el issue está **en el bucle** (se conserva entre vueltas, con sus dependencias de Maven y npm ya descargadas). Se borra al abrir una ronda (Humano), al cerrar o descartar, y en la limpieza. Para una vuelta de respuesta se crea uno nuevo y se borra después si el resultado no es `Pendiente` o si la sesión falla.
- Cada vuelta sube lo que vale de su sandbox antes de acabar, así que fuera de una vuelta un sandbox no tiene nada pendiente: lo que haya sin subir es de una vuelta cortada y **nunca se sube** (4.7, caso 4). Por eso cada vuelta empieza dejando el sandbox en `origin/issue-N` (8.4).
- Borrar un sandbox: **primero sus reglas de red** (se quitan una a una por id, sin pregunta de confirmación; con sbx 0.55 `sbx rm` ya las borra y no se pueden añadir a un sandbox que no existe, pero versiones anteriores las guardaban aunque el sandbox ya no existiera, así que el Engine las quita igual por si vuelve a pasar. *Corregido en la tarea 20 por decisión de la persona*, con lo medido) y después `sbx rm`, también sin confirmación.

#### 8.9 Plantilla

- Una por Brain, **compartida** por las factorías de la máquina que usan ese Brain: `software-factory-<brain>:<hash corto>`, con el hash del `Dockerfile` y de todo su contexto de construcción.
- La construye el Engine (Docker Engine, sin Docker Desktop): `docker build --pull --no-cache`, `docker image save` y `sbx template load` (sbx no ve las imágenes del Docker del host); se usa con `--pull never`. Un cerrojo de máquina en `/run/lock` impide que dos Engines la construyan a la vez; quien lo consigue vuelve a mirar si sigue haciendo falta (si la etiqueta existe **y** no es vieja), porque otro Engine puede haberla construido mientras esperaba.
- Se construye si no existe, si ha cambiado el hash o si tiene **más de 7 días** (para traer el Claude Code del día). Se mira al arrancar y al empezar cada vuelta (6.2), cuando ese Engine no tiene ningún agente en marcha; los de otras factorías no estorban, porque los sandboxes que ya existen siguen con la versión con la que se crearon. Si la construcción falla, es de infraestructura, pero si ya hay una plantilla anterior se sigue usando esa y solo se apunta en el log: una plantilla vieja no es motivo para parar.
- Sin secretos dentro: las credenciales van en sbx.
- El login de Claude sigue siendo una orden única de sbx, documentada, que no lanza el Engine: en un sandbox de usar y tirar sobre una carpeta **vacía** (sin `--clone` sbx monta la carpeta con escritura), `/login` y salir. Queda en sbx (`anthropic`) para todos los sandboxes del usuario; `sbx reset` lo borra.

### 9. Telemetría y logs

#### 9.1 Carpeta de trabajo

Por factoría, en `carpeta_trabajo`:

```
<carpeta_trabajo>/
├── clon/                    clon propio; workspace de los sandboxes; sin secretos
├── logs/engine.log          log del Engine, rotado por día
└── issues/<N>/
    ├── telemetria.jsonl
    ├── verificar.log        salida de la última red de seguridad
    └── sesiones/            <ts>-<tipo>.entrada.json, .json, .err y .txt de cada agente
```

`issues/<N>/` no se borra al cerrar (si se reabre, la numeración de vueltas sigue), como hoy `.factory/issue-N/`. El token no sale nunca: el Engine filtra lo que escribe.

#### 9.2 Logs

- **Log del Engine**: una línea por suceso, `fecha hora [factory|issue-N] mensaje`: arranque y su motivo, limpieza, issue elegido o que no hay, issues saltados y por qué, fase y motivo, agente lanzado, final de cada agente con su código y duración, commits traídos y subidos, rondas, cierres, fallos, esperas y su motivo. También a la salida estándar.
- **Sesiones**: por cada agente, en `issues/<N>/sesiones/`, la `entrada.json` que se le dio, el `.json` (todo lo que devuelve claude, por si mañana hace falta otro campo), `.err` y `.txt` (el texto final). El log solo apunta su ruta.

#### 9.3 Telemetría por issue (`telemetria.jsonl`)

El mismo formato de hoy (`formatos.md`, «Telemetría», versión 1), con estos cambios:

- **Una línea por sesión de agente**, escrita al acabar cada una, también las que fallan, en cuanto el Engine ha comprobado sus commits (4.7) y antes de subirlos: así una respuesta `Humano` o `Cerrar` con commits ya sale como `sin esquema`. `sesion` = el tipo de agente (`decidir-fase`, `fusionar`, `respuestas-dudas`, `respuestas-cerrar`) o el skill de la fase (`do-factory-fase-implementando`...). `donde` = `sandbox`.
- **Una línea por red de seguridad**: `sesion: "red de seguridad"`, `donde: "verificar"`, `resultado: "bien"|"mal"`. `dentro_de_sesion` se conserva y va siempre a `false` (ninguna red corre ya dentro de una sesión).
- **Dos líneas por vuelta** (nuevas), con `sesion: "vuelta"`, el mismo `vuelta` y `tipo` `normal` o `respuesta` (6.3, también la que aplica el Engine sin agente). Con ellas se cuentan el tope (6.8) y los fallos (6.9):
  - al empezar, con el issue ya elegido: `resultado: "iniciada"`;
  - al acabar, también la que falla, la **línea final**: `resultado` `bien`, `fallo` (con `motivo`), `cuota` (cuota de Claude agotada, que no cuenta) o `cortada` (parada limpia por señal o `--run-once` que tendría que esperar, 6.10; no cuenta).
  - Una `iniciada` sin línea final con su mismo `vuelta` (el Engine se cayó a mitad) cuenta como `fallo` con motivo `vuelta cortada`, en el sitio del fichero donde está la `iniciada`. La `iniciada` de la vuelta en curso, que es la última del fichero, no cuenta.
  - `cuota` y `cortada` no cuentan para el tope ni para los fallos, ni cortan sus cuentas.
  - Las tablas de «Cerrado» no las cuentan como sesión.
- `resultado`, en este orden: `timeout` (124), `sin JSON`, el `subtype` si no es `success`, `sin esquema` (la salida no cumple el esquema; sustituye a `sin FASE`/`sin HUMANO`), `success`.
- Lo demás igual: `vuelta` = 1 + la mayor del jsonl, calculada al empezar la vuelta; `fecha` e `inicio_ms` de la misma lectura del reloj; tokens de todos los modelos; coste de lista (`total_cost_usd`, no lo que se paga con suscripción); lo que no se sabe, `null`; las líneas rotas se saltan.
- **La fábrica no hace commits de telemetría en `issue-N`** (las rondas van atadas a su HEAD y `decidir-fase` interpreta cada commit): entra en git una sola vez, en el commit del squash.

#### 9.4 Bloque de «Cerrado»

Las mismas tres tablas (por sesión, por fase, por modelo), la nota del coste y el JSON plegado, con la marca `<!-- factory:telemetria -->` y el límite de 60 000 bytes. Como el cierre lo hace el Engine **después** de que acabe la sesión de respuesta y de la red de seguridad del cierre, el bloque ya las incluye: no hace falta editar «Cerrado» después.

### 10. Qué cambia respecto a la versión en bash

| Tema | Antes (bash) | Ahora (Go) |
| --- | --- | --- |
| Dónde vive la fábrica | `factory/`, skills `do-factory-*` y clave `factory` en cada proyecto | Engine en `agent-kit/software-factory/engine/`; Brains embebidos; el proyecto no sabe nada |
| Configuración | `agents.config.js` del proyecto (`factory.*`), leído con `node` | JSON propio por factoría, fuera del proyecto; token dentro |
| Lanzamiento | `factory/factory.sh [--run-once\|--dry-run] [--sleep MIN] [-i]` | `software-factory --config F [--brain D] [--run-once] [-i]`; sin `--dry-run`; espera en la configuración |
| Número del tablero | `factory.tablero`, escrito por `tablero.sh` | Se busca por el nombre del repositorio |
| Claude en el host | `siguiente-fase` y `--respuestas`, con listas de permisos | Ninguno: todo agente corre en un sandbox; el Engine comprueba qué ficheros tocan |
| GitHub desde el sandbox | Token de permisos finos (`sbx secret set github`): push y comentarios | Sin acceso ni token; GitHub denegado en la red; el Engine sube y comenta |
| Leer el issue | `issue_manager.sh leer/comentarios` | `entrada.json` preparado y filtrado por el Engine |
| Salida de los agentes | Líneas `FASE:/MOTIVO:`, `HUMANO:`, comentarios publicados por el skill | JSON tipado por tipo de agente (`--json-schema`), validado |
| Informe de vuelta | Lo escribe y publica el skill | Lo compone el Engine con los campos del agente y los SHA |
| Push y comentarios | El skill hace `git push` y `issue_manager.sh comentar` | El Engine trae la rama, la sube y después comenta |
| GitHub desde el host | `gh` (CLI) | API directa (go-github, githubv4) |
| Fallos | Cualquier fallo para el bucle | Fallo de issue: se reintenta; 3 seguidos → ronda `fallos`. Infraestructura: se reintenta la misma operación con esperas. Cuota: espera, no cuenta. Lo de una vuelta cortada nunca se sube; una vuelta cortada por una caída cuenta como fallo |
| Tope de vueltas | Contador del bucle | Telemetría del issue: vueltas buenas desde la última respuesta |
| Conflictos sin resolver | `/do-factory-conflictos` con Claude en el worktree | La persona resuelve a mano, push de `issue-N`, «Ya está resuelto» y Respondido; el Engine lo comprueba sin agente. O «Cerrarlo sin fusionar» |
| Responder a Humano | Desde GitHub o con Claude (`/do-factory-dudas`, `/do-factory-cerrar`) | Solo desde GitHub |
| Ronda del tope | El bucle escribe la duda en `dudas.md` | La duda `D-tope` va solo en la ronda; la apunta `respuestas-dudas` |
| SHA de la ronda de cierre | Exactamente HEAD | HEAD o un descendiente (también en la ronda `fallos`) |
| Marca de la ronda de conflicto | SHA de `issue-N` | SHA de `issue-N` y SHA de la rama de desarrollo |
| Worktrees | Carpeta principal en la rama de desarrollo + un worktree por issue para la persona | Clon propio del Engine; ningún worktree para la persona |
| Plantilla | `factory/sandbox/Dockerfile` del proyecto, `construir.sh` a mano | `plantilla/Dockerfile` del Brain; la construye el Engine (falta, cambia o tiene más de 7 días), compartida por Brain |
| Tablero y etiqueta | `tablero.sh` a mano, `--comprobar` al arrancar | El Engine los crea y completa al arrancar |
| Órdenes a mano | `tablero.sh`, `construir.sh`, `cerrar.sh`, `sandbox_manager.sh`, `verificar.sh` | Ninguna: solo el bucle |
| Red de seguridad | `factory.verificar` (órdenes en la configuración) | `proyecto.sh verificar` del skill `do-proyecto` |
| Órdenes de compilar y probar | La página de desarrollo de la wiki | `proyecto.sh compilar` y `proyecto.sh test [filtro]` |
| Varias factorías por máquina | No (un bucle; `pgrep -f factory.sh`) | Sí: una por repositorio, con cerrojo en `/run/lock`, nombres de sandbox únicos y cerrojos de máquina para el daemon y la plantilla |
| Ficheros de intercambio | `.factory/` en el proyecto (en `.gitignore`) | En la carpeta de trabajo de la factoría y fuera del clon del sandbox |
| Logs y sesiones | `~/.local/state/factory/` (uno por máquina) | Por factoría, en su carpeta de trabajo |
| Telemetría de «Cerrado» | `cerrar.sh` la publica y el bucle la edita después con la sesión de respuesta | El Engine la publica ya completa |
| Planes desfasados | `factory/planes-desfasados.sh` en el proyecto | Script del Brain |
| Autor de los commits del host | La identidad git de la persona | `git_autor` (por defecto, la cuenta del token) |

**Se elimina**: `factory.sh`, `cerrar.sh` (`--verificar` incluido), `verificar.sh`, `tablero.sh`, `telemetria.sh`, `planes-desfasados.sh` del proyecto, `lib/` y `util/`; los skills interactivos `do-factory-dudas`, `do-factory-cerrar` y `do-factory-conflictos` en modo interactivo (los dos primeros quedan solo como agentes de respuesta; `conflictos` desaparece); el worktree del host para la persona; `.factory/`; `agents.config.js` `factory.*`; el secreto `github` de sbx; `--dry-run` y `--sleep`; la variable `FACTORY_VUELTA`; `completar_cerrado`.

### 11. Requisitos del host

- Linux con KVM: `/dev/kvm` y el usuario en el grupo `kvm` (si la máquina es virtual, virtualización anidada).
- Docker Engine (para construir la plantilla; el usuario tiene que poder usarlo) y `sbx` (`curl -fsSL https://get.docker.com | sudo SBX=1 sh`); `sbx diagnose` sin fallos; `sbx login`; el login de Claude hecho en sbx; sin secreto `github` en sbx.
- `git` (con `merge-tree --write-tree`, git 2.38 o posterior, si se sigue usando para saber si hay conflicto sin tocar el árbol).
- `/run/lock` escribible para los cerrojos.
- Un usuario del sistema, no root, para todas las factorías de la máquina.
- Ya **no** hacen falta: `gh`, `node`, `claude`, `jq`, `flock` (el binario), `timeout`, `iconv`.
- Un token clásico de GitHub por factoría con `repo`, `project` y `workflow`.

## Decisiones

Todas tomadas por el usuario. Las 33–38 y los cambios en las 7, 9, 13, 21, 23, 24, 27 y 31 salen de la revisión de coherencia, con su criterio: que **prime el menor riesgo de fallo** (ante la duda, no se sube nada sin comprobar, no se invalida una ronda y no se arregla nada solo en la rama de desarrollo). Las 40–50 y los cambios en las 5, 9, 13, 15, 18, 19, 24, 27, 30 y 35 salen de la segunda revisión, con el criterio de la persona: **jamás se fuerza nada en git**, y perder código es aceptable, pero romper la coherencia del proceso no (un issue atascado para siempre, una ronda que vale cuando no debe, algo sin comprobar que llega a GitHub o estado solo en memoria).

1. **Tres partes**: Engine (Go, `agent-kit/software-factory/engine/`), Brain por tipo de proyecto (`agent-kit/software-factory/brain/<tipo>/`, el primero `java-angular`) y repositorio del proyecto, que no sabe nada de la factoría.
2. **En el host no hay Claude Code**: todo agente (también el que decide la fase y los que aplican respuestas) corre en un sandbox.
3. **El Engine es la única pieza que toca GitHub** y la que hace git en el host (clonar, traer ramas del sandbox, push, merge de la rama de desarrollo, squash, cierre), sandboxes, red de seguridad, telemetría y logs.
4. **El Brain trae** skills, agentes y subagentes de proceso, su `Dockerfile` y el manifiesto `brain.json` con sus **fases en orden** (que dan las columnas y los nombres de los skills de fase) y con el skill, modelo y tiempo máximo de cada tipo de agente y el de la red de seguridad (3600 s). `formatos.md` y `contrato.md` pasan al Brain. Todos los Brains van **embebidos** (go:embed); la configuración elige cuál; `--brain` usa uno local. El Engine copia el Brain al sandbox antes de cada sesión. Los skills conservan el prefijo `do-factory-*`.
5. **Contrato Brain↔Proyecto**: skill obligatorio **`do-proyecto`** con `SKILL.md` y `proyecto.sh <accion> [args]`, que sale con 0 si va bien; acciones `compilar`, `test [filtro]` y `verificar`. Los agentes lo usan vía skill; el Engine lanza `sh .claude/skills/do-proyecto/proyecto.sh verificar` en un sandbox limpio, sin Claude, para la red de seguridad. Ningún agente puede cambiar `.claude/skills/do-proyecto/` (decisión 43). Si falta en la rama de desarrollo, el Engine no coge issues y espera, sin terminar.
6. **Entrada**: `~/factory/entrada.json` en el sandbox, fuera del clon, con todo el issue (título, cuerpo, comentarios de la fábrica sin marcas, la ronda y sus respuestas, los issues `feat(#M)` que trae la rama de desarrollo para `fusionar`...), ya filtrado por seguridad. El skill se lanza como `/<skill> <ruta de la entrada>`. **El sandbox no tiene acceso a GitHub ni token.**
7. **Salida**: cada tipo de agente devuelve un **resultado de dominio tipado** (JSON con esquema propio y `version`, validado por el Engine), con los esquemas de la sección 4.6, por `--json-schema` y el campo `structured_output` de Claude Code (comprobado al implementar; la alternativa de escribir el JSON en un fichero no hace falta). Las dudas de una ronda llegan en la salida de `decidir-fase`; el Engine no lee `dudas.md`. `Cerrar` significa fusionar o descartar según el tipo de ronda. `Humano` o `Cerrar` con commits es fallo de esquema y esos commits se descartan. El texto que devuelve un agente lo publica el Engine sin `<!--` y recortado. Lo que no cumple el esquema es un fallo de la vuelta. «Desde el sandbox solo se programa, no se gestiona la factoría».
8. **El informe de vuelta lo compone el Engine** con formato fijo a partir de los campos del agente, añadiendo los SHA tras el push.
9. **El Engine comprueba lo que tocan los agentes**: `decidir-fase` solo `<carpeta_issue>/dudas.md`; `respuestas-*` solo `<carpeta_issue>/`; ninguno cambia `.claude/skills/do-proyecto/` ni reescribe la historia; tras cada sesión, el sandbox tiene que estar en `issue-N` sin operaciones de git a medias. Más de una carpeta `<planes>/<N>-*` es un fallo de la vuelta.
10. **Push lo hace el Engine**: el agente solo hace commits en su clon; el Engine trae la rama (remoto `sandbox-<nombre>`), la sube y **después** publica los comentarios.
11. **Los agentes nunca crean issues**: los crea la persona.
12. **Se eliminan los skills interactivos** (`do-factory-dudas`, `-cerrar`, `-conflictos` en modo interactivo) y el worktree del host para la persona. La persona solo responde desde GitHub (casillas, comentarios `D-nn:`, tarjeta a Respondido).
13. **Conflictos que no resuelve `fusionar`**: la persona baja el código, resuelve, push de `issue-N`, marca «Ya está resuelto» y mueve la tarjeta a Respondido (o marca «Cerrarlo sin fusionar», que lo descarta; decisión 48). El Engine comprueba sin agente que `issue-N` desciende del SHA de `issue-N` de la marca, que contiene el commit de la rama de desarrollo que dice la marca y que no quedan marcas de conflicto en los ficheros cambiados; si está bien, a Pendiente (la siguiente vuelta irá a Depurando); si no, vuelve a Humano diciendo qué falta.
14. **Regla del SHA de la ronda**: exacto en `dudas`; el SHA o un descendiente en `cerrar` y en `fallos` (con «Reintentar», la persona puede haber subido un arreglo antes de responder); no se mira el de `issue-N` en `conflictos`.
15. **Configuración** por factoría en un JSON propio del Engine, una por factoría; varios Engines en la misma máquina, cada uno con su repositorio, todos con el mismo usuario no root. Campos obligatorios y opcionales de la sección 2.2 (`espera_min` 5, `tope_vueltas` 30, `fallos_max` 3, `persona` y `git_autor` con la cuenta del token por defecto; aviso al arrancar si `persona` es la cuenta del token, decisión 50). Si no es 600, solo aviso. El token nunca en logs ni telemetría, ni dentro del clon.
16. **Lanzamiento**: `software-factory --config <fichero> [--brain <carpeta>] [--run-once] [-i|--issue-filter N|LOGIN]`. Sin `--dry-run` ni `--sleep`.
17. **GitHub con API directa**: go-github (REST) y githubv4 (GraphQL), sin `gh` ni `node`. Mismas consultas de bajo coste; leer el tablero una vez por vuelta; caché de permisos por vuelta. La cuenta de la fábrica es la del token.
18. **Cerrojo**: un Engine por repositorio y máquina, `flock` en `/run/lock/software-factory-<dueño>-<repo>-<hash>.lock` (decisión 47). Cerrojos de máquina para reiniciar el daemon de sbx (compartido/exclusivo) y para construir la plantilla.
19. **Nombres de sandbox** `<dueño>-<repo>-<hash>-issue-N` y `<dueño>-<repo>-<hash>-verificar-<rama>`, saneados y únicos en la máquina (decisión 47; si pasan el límite de sbx, a comprobar al implementar, se recorta `<dueño>-<repo>` y el hash se queda).
20. **Sin órdenes a mano** además del bucle; el Engine se recupera de los errores. Al arrancar: crea o enlaza el tablero (por el nombre del repositorio; con varios, el enlazado; si es ambiguo, espera), completa las columnas y construye la plantilla. El login de Claude en sbx sigue siendo una orden de sbx documentada. Comprobaciones que paran y que esperan, las de 6.1.
21. **Plantilla** compartida por Brain, `software-factory-<brain>:<hash>` del Dockerfile y su contexto; se reconstruye si falta, cambia o tiene más de 7 días; se mira al arrancar y en cada vuelta; si falla y hay una anterior, se sigue con ella.
22. **Red**: GitHub se deniega por sandbox aunque `red` lo pida (sbx 0.55 lo admite; si fallara al implementarlo, aviso al arrancar). Aviso si existe el secreto `github` en sbx.
23. **Vida del sandbox del issue**: mientras el issue está en el bucle; se borra al abrir una ronda, al cerrar o descartar y en la limpieza, que se hace al arrancar **y en cada vuelta** y **nunca sube nada** (lo que quede sin subir es de una vuelta cortada). Al arrancar, los que se conservan se devuelven a `origin/issue-N`.
24. **Fallos**: una vuelta que falla (timeout, código ≠ 0, salida sin esquema, `Error`, ficheros prohibidos o historia reescrita, estado de git inválido, varias carpetas de planes, sandbox que no se crea o no existe mientras sbx funciona, error de GitHub que repetir no arregla, push de `issue-N` rechazado, push rechazado por una protección o un hook, tres pushes rechazados al cerrar, nada que fusionar, vuelta cortada por una caída del Engine, y en general cualquier error con el issue elegido que no sea infraestructura, cuota ni parada; decisión 41) no cuenta para el tope y se reintenta en la vuelta siguiente; solo los commits de `fase` y `fusionar` se suben sin informe, los demás se descartan (decisión 31); no se comenta cada fallo. Se cuentan con la telemetría del issue (líneas `fallo` desde la última `bien`); tras `fallos_max` (3), ronda `fallos` («Reintentar» / «Cerrarlo sin fusionar») que aplica el Engine sin agente. Fallos de infraestructura (GitHub 5xx, red o cupo, git contra GitHub, sbx, docker): se reintenta **la misma operación** con esperas (1, 2, 5, 10 min y cada 10; GitHub hasta la hora que dé, `Retry-After` o `X-RateLimit-Reset`), sin contarlo y sin parar el Engine; así no hay vueltas perdidas ni comentarios pendientes. Cuota de Claude agotada: commits como un fallo, línea `cuota` que no cuenta, y espera.
25. **Ronda del tope**: tipo `dudas`, con la duda fija `D-tope` solo en el comentario; la aplica `respuestas-dudas`.
26. **Planes desfasados** (`revisado-contra`): los calcula el Brain dentro del sandbox.
27. **Carpeta de trabajo y telemetría**: la estructura de 9.1; telemetría en el mismo formato, versión 1, con los cambios de 9.3 (nombres de sesión por tipo de agente, `donde` = `sandbox`, `dentro_de_sesion` se conserva y va siempre a `false`, `sin esquema`, dos líneas nuevas por vuelta con `sesion: "vuelta"` y `tipo` `normal|respuesta`: `iniciada` al empezar y la final con `resultado` `bien|fallo|cuota|cortada`, que las tablas no cuentan como sesión; una `iniciada` sin final cuenta como fallo, decisión 49).
28. **El Brain** documenta la plantilla de issue como opcional, sigue aceptando el formato antiguo de `Planes` y trae `k-wiki-read`/`k-wiki-update` si los usa.
29. **Textos nuevos o cambiados** de los comentarios: se redactan en el diseño del Engine (diseno §12) y la persona los ha aceptado.
30. **Se mantiene**: tope de 30 vueltas → Humano; rondas con marca y SHA; filtro de autores con permiso y de `userContentEdits`; bloqueos `blocked_by`; issue status como reflejo; columnas Backlog/Pendiente/fases/Hecho/Humano/Respondido; Respondido con preferencia; rondas `dudas`/`cerrar`/`conflictos`; «Acepto cerrar» / «Que la fábrica siga»; cierre = traer desarrollo, squash `feat(#N): título`, red antes del push, push con reintentos, comprobar fusión, «Cerrado», borrar ramas y sandbox, Hecho y cerrar el issue lo último (decisión 46); descarte; telemetría con el mismo formato y tablas.
31. **Commits que se descartan** en vez de subirse (el sandbox se devuelve al HEAD de antes de la sesión o se borra): ficheros prohibidos o historia reescrita (4.7); respuesta `Humano` o `Cerrar` con commits; cualquier fallo de una sesión de `respuestas-*` o de `decidir-fase`; todo lo que quede sin subir de una vuelta cortada; y los de una sesión cuyo push de `issue-N` rechaza GitHub (decisión 39). Solo los commits de una sesión fallida de `fase` o `fusionar` se suben sin informe. Prima el menor riesgo: nada sin comprobar llega a GitHub y ninguna ronda se invalida por un fallo.
32. **Marca de la ronda `conflictos`** con el SHA de la rama de desarrollo: `<!-- factory:humano:conflictos:N:<SHA issue>:<SHA rama> -->`. Es la única fuente fiable para la comprobación de 6.7 sin estado propio del Engine.
33. **Tope contado con la telemetría**: vueltas `normal` buenas desde la última vuelta de `respuesta` buena. Sobrevive a un reinicio, no depende de qué otros issues se cojan y vuelve a cero cuando la persona responde una ronda (también la del tope). El Engine no guarda nada en memoria entre vueltas.
34. **Vuelta de respuesta que falla**: el issue se queda en Respondido con la misma ronda (sigue valiendo porque no se sube nada) y se reintenta; tras `fallos_max`, ronda `fallos`.
35. **Cierre retomable**: si `origin/<rama>` ya tiene un `feat(#N)` posterior a la ronda y ese commit, o `origin/<rama>`, no se diferencia de `issue-N` (*cambiado en la tarea 32 por decisión de la persona*: antes solo `origin/<rama>`), el cierre se cortó después del push y solo se termina el paso 6, que se puede repetir sin daño (lo «ya hecho» solo cuenta si es posterior a la ronda; decisión 46). Si la comprobación de la fusión no cuadra, ronda `fallos` sin arreglos automáticos.
36. **`--run-once`**: lo que en el bucle sería esperar termina con código 1.
37. **Nombres**: `carpeta_trabajo` en la configuración y `carpeta_issue` en la entrada. Las sesiones se guardan en `issues/<N>/sesiones/` con su entrada.
38. **Cerrojo del daemon de sbx**: compartido durante la parte de la vuelta que usa sandboxes y suelto durante las esperas de infraestructura; quien encuentra el daemon desfasado lo reinicia con el exclusivo antes de reintentar.
39. **La historia no se reescribe nunca**: ni el Engine ni los agentes fuerzan nada en git; todo push es de avance rápido. Si algo solo saldría forzando, se descarta ese trabajo: **perder código es aceptable siempre que todo el proceso siga coherente**.
40. **Una ronda solo vale mientras está abierta**: después de ella la fábrica no ha publicado nada salvo «Respuesta no recogida», «Falta algo en tu respuesta» o «Falta algo en tu conflicto». Una ronda ya aplicada no vuelve a valer aunque la tarjeta vuelva a Respondido («Respuesta no recogida: la última ronda ya se aplicó»). La marca de ronda solo se busca en la segunda línea del comentario. El comentario `Humano` de `respuestas-*` empieza siempre por `### Falta algo en tu respuesta`, y el de `Pendiente` nunca.
41. **Con el issue elegido, todo error es del issue** salvo la infraestructura conocida, la cuota de Claude y la parada: pasa por la línea de vuelta `fallo` y la cuenta de `fallos_max`. Ningún error deja un issue repitiéndose para siempre.
42. **El sandbox del issue empieza cada vuelta exactamente en `origin/issue-N`** (`reset --hard` y `clean -dx`, también lo que ignora git dentro del clon; las cachés de fuera se quedan), sin `merge --ff-only`; si ya existía, se le vuelven a poner red, identidad y denegaciones. Tras cada sesión se comprueba que está en `issue-N` sin operaciones de git a medias; los cambios sin commit de `decidir-fase` y `respuestas-*` se tiran después de traer sus commits, y los de `fusionar` resuelto van a `[Fusionando] restos sin commit`. Un sandbox que desaparece con sbx vivo es fallo del issue.
43. **`.claude/skills/do-proyecto/` es intocable para los agentes**: es la red de seguridad. El Engine lo lanza con `sh`.
44. **Todo texto que no escribe el Engine se sanea** antes de publicarlo (sin `<!--` y recortado): lo de los agentes, la salida de `proyecto.sh`, la de las sesiones, asuntos de commit, nombres de fichero y mensajes de GitHub.
45. **Push rechazado por una protección de rama o un hook**: fallo de la vuelta con el mensaje de GitHub, sin reintentar (los commits de la sesión se descartan, como con un push que no es de avance rápido). El token necesita también el scope `workflow` (comprobación que para al arrancar), para que un cambio en `.github/workflows/` no se rechace por eso.
46. **Final del cierre y del descarte con el issue cerrado lo último**: comentario, rama remota (solo si sigue en el SHA comprobado; si no, se conserva y se dice), sandbox, Hecho y cerrar. Una caída deja el issue abierto y la vuelta siguiente lo termina; un issue abierto en Hecho con «Cerrado» como último comentario de la fábrica lo cierra la limpieza. Lo «ya hecho» (comentario «Cerrado», `feat(#N)` en la rama de desarrollo) solo cuenta si es posterior a la ronda que se aplica, por los issues reabiertos. Un squash vacío con un `feat(#N)` posterior a la ronda es un cierre cortado.
47. **El prefijo de los sandboxes y el nombre del cerrojo llevan siempre 6 hexadecimales del SHA-256 de `dueño/repo`**: al sanear, dos repositorios distintos pueden dar el mismo nombre.
48. **La ronda `conflictos` tiene casillas**: «Ya está resuelto» (comprobación mecánica) y «Cerrarlo sin fusionar» (descarte); ninguna o las dos → «Falta algo en tu respuesta». Un bloque de conflicto es `<<<<<<< `, `=======` y `>>>>>>> ` en ese orden, no una línea `=======` suelta. Al cerrar, como no hay agente `fusionar`, la ronda lista los ficheros en conflicto.
49. **Vuelta iniciada**: cada vuelta escribe `iniciada` al elegir el issue y una línea final al acabar. Una `iniciada` sin final (el Engine se cayó) cuenta como fallo, para que una vuelta que tumba el Engine acabe en la ronda `fallos`; una parada limpia escribe `cortada`, que no cuenta.
50. **Comentarios de la cuenta del token**: un comentario es de la fábrica solo si es de esa cuenta **y** empieza por la marca; los demás de esa cuenta son de la persona y se cogen como respuestas. Si `persona` es la cuenta del token, aviso al arrancar (las menciones no le notifican).

## Documentación

`agent-kit` tiene wiki en `/agents_wiki/` (campo `wiki` de `agents.config.json`); lo de la Software Factory va en `/agents_wiki/software-factory/` y sus decisiones en `/agents_wiki/software-factory/ADR.md`. Esta especificación no escribe nada en ella: la wiki se va rellenando al implementar, con lo que no se vea en el código (ver `orquestador.md`).

## Dudas pendientes

Ninguna.

## Descartado

- **Que los agentes devuelvan acciones de GitHub genéricas** (comentar, mover, abrir ronda): el agente volvería a gestionar la fábrica; se devuelve un resultado de dominio y decide el Engine.
- **Claude Code en el host con listas cerradas de permisos**: frágiles (permisos denegados al encadenar órdenes) y obligan a escribir los skills de forma artificial.
- **Token de GitHub en el sandbox** (`sbx secret set github`): el agente podía escribir en GitHub; ahora sube y comenta solo el Engine.
- **`gh` y `node` en el host**: dependencias innecesarias; API directa.
- **Skills interactivos para la persona y worktree del issue en el host**: la persona solo responde desde GitHub; los conflictos los resuelve con su git.
- **Número del tablero en la configuración**: se busca por el nombre del repositorio.
- **Subcomandos a mano** (`tablero`, `sandbox`, `plantilla`, `cerrar`): el Engine hace todo solo y se recupera.
- **Pararse ante cualquier fallo**: se reintenta y, en un issue, los fallos seguidos llevan a una ronda.
- **Tokens de permisos finos**: no pueden usar Projects v2 de una cuenta de usuario.
- **`gh project item-list`** o consultas equivalentes: ~1186 puntos de GraphQL por llamada.
- **`--dry-run`**: decidir la fase exige ahora crear un sandbox y lanzar Claude, que es lo que evitaba.
- **Leer `dudas.md` desde el Engine** y **escribir en él la duda del tope**: el formato es del Brain.
- **Que el agente componga el informe de vuelta**: el Engine tiene que añadir los SHA después del push y el formato tiene que ser estable.
- **Leer el JSON de `result` (el texto final del agente)**: tan frágil como hoy `FASE:`; se usa `structured_output`, ya validado.
- **Calcular los planes desfasados en el Engine**: lo ataría al formato de los planes del Brain.
- **Comentar cada fallo en el issue**: ruido; solo la ronda `fallos`.
- **Guardar comentarios pendientes en disco**: sería estado propio.
- **Subir siempre los commits de una vuelta fallida**: con ficheros prohibidos anularía la comprobación, y con `Humano` invalidaría la ronda.
- **Guardar en disco el SHA de la rama de desarrollo de una ronda `conflictos`**: sería estado propio; va en la marca.
- **Contar el tope en memoria**: se perdía al reiniciar y se ponía a cero con cualquier otro issue que se cogiera entre medias, o no se ponía a cero tras la ronda del tope.
- **Subir en la limpieza lo que quede en un sandbox**: no se sabe de qué sesión es ni si pasa la comprobación de 4.7, y podría invalidar una ronda.
- **Dar por perdida una vuelta si no se puede comentar**: dejaba commits sin informe; se reintenta la operación hasta que sale.
- **Decidir si un fallo al crear el sandbox es del issue mirando a los demás issues**: exigía recordar entre vueltas y, al coger siempre el más antiguo, podía no cumplirse nunca; se prueba sbx con `sbx ls`.
- **Que la última ronda valga siempre**: una ronda ya aplicada (por ejemplo, «Acepto cerrar» con la red del cierre fallida) volvería a valer al mover la tarjeta a Respondido y se fusionaría código que nadie ha revisado.
- **Poner al día el sandbox con `merge --ff-only`**: si la persona borra o rehace `issue-N`, fallaría en cada vuelta sin culpa del issue.
- **Conservar lo ignorado en el sandbox (`clean` sin `-x`)**: más rápido, pero un resto de una compilación anterior podría dar un fallo espurio u ocultar uno real; prima la seguridad.
- **Reintentar para siempre un error que no es de infraestructura**: dejaba el issue repitiéndose sin pasar por la ronda `fallos`.
- **Que una vuelta cortada por una caída no cuente**: una vuelta que tumba el Engine se repetiría para siempre.
- **Cerrar el issue antes de terminar el resto del cierre**: una caída dejaría tareas sin hacer en un issue cerrado, que la fábrica ya no coge.
- **Ronda `conflictos` sin casillas**: no había forma de descartar el issue desde ella ni de saber que la persona da el conflicto por resuelto.

## Fuera de alcance

- Del PDF: instalación como servicio de systemd y los subcomandos `install`, `uninstall`, `list`; autoactualización; reclamaciones y logs en la rama `factory-logs`; varias máquinas sobre el mismo proyecto; interruptor de parada remota; patrón «mejor de n»; paralelismo de varios issues dentro de un Engine.
- Agentes que crean issues.
- El diseño del Engine en Go (paquetes, interfaces, tests): es de `diseno.md`.
- Reescribir los skills del Brain `java-angular`: aquí solo se fija su contrato con el Engine y el proyecto.
- Las mejoras de `prd2.md` que no se han decidido aquí (plantilla con dependencias descargadas, e2e con Playwright, fases Refactorizando y Revisión, tipo del commit de fusión, comentarios más ricos, GitHub Actions).
