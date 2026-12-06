---
type: tecnico
title: Tarea 39 · Prueba de punta a punta en prueba-bucle-ralph
description: Preparar prueba-bucle-ralph para el contrato nuevo y llevar un issue pequeño desde Pendiente hasta Hecho con el Engine real, con una prueba e2e automatizada de una vuelta.
---

# Tarea 39 · Prueba de punta a punta

## Objetivo

Comprobar con GitHub, sbx y Claude de verdad que la fábrica lleva un issue de principio a fin:

- fases;
- una ronda de dudas respondida desde GitHub;
- Terminado;
- red de seguridad;
- ronda `cerrar`;
- cierre con squash y telemetría.

## Depende de

Tareas 33-38.

## Qué hay que hacer

1. **Preparar `logongas/prueba-bucle-ralph`** para el contrato nuevo, en su propio repositorio y con la persona de acuerdo, porque es un cambio en otro repositorio:
   - añadir `.claude/skills/do-proyecto/` (el ejemplo de la tarea 34) en la rama de desarrollo (`developer`);
   - **no** quitar todavía `factory/` ni los skills de bash: el Engine no los usa, porque los del Brain ganan como personales. Si la persona quiere quitarlos, va aparte.
2. **Configuración de la factoría** fuera del repositorio (por ejemplo `~/factorias/prueba-bucle-ralph.json`, con 600), con los campos de especificación §2.2:
   - `repositorio`, `brain: java-angular`, `rama: developer`, `wiki`, `planes`, `red: ["**"]` y `carpeta_trabajo`;
   - `token` **clásico** con `repo`, `project` y `workflow` (sin `workflow` el Engine no arranca);
   - `persona`: otra cuenta con permiso si se quieren recibir las menciones; con la del token (por defecto) el Engine avisa al arrancar de que no le notificarán.
3. **Prueba automatizada** `//go:build e2e` con `SF_E2E_CONFIG=<fichero>`:
   - crea un issue de prueba pequeño con una sección `### Planes` que lista un plan que aún no existe, para que la primera vuelta vaya a **Planeando** (sin lista de planes, `decidir-fase` lo mandaría a Humano);
   - lo pone en Pendiente;
   - lanza `software-factory --config F --run-once -i <N>`;
   - comprueba:
     - salida 0;
     - comentario `### Fase: Planeando`;
     - informe de vuelta con SHA enlazable;
     - commits en `origin/issue-N`;
     - en `issues/<N>/telemetria.jsonl`, una línea por sesión (`decidir-fase` y `do-factory-fase-planeando`) y dos líneas `vuelta` con `tipo: normal`: `iniciada` y la final `bien`.
   - Al acabar, deja el issue en Backlog y lo cierra.
4. **Recorrido a mano** con el Engine en marcha, sin `--run-once`, con un issue pequeño parecido a los ya hechos («título en rojo»):
   - [x] Lo coge desde Pendiente y lo lleva por Planeando, Implementando, Creando tests y Depurando, con informes y tarjeta.
   - [x] Una ronda de dudas (si no surge sola, con un issue ambiguo) respondida desde GitHub con una casilla y Respondido → se recoge y sigue.
   - [x] Terminado → Verificación bien → ronda `cerrar` → «Acepto cerrar» y Respondido → un commit `feat(#N): <título>` en `developer` con `<carpeta_issue>/telemetria.jsonl`, comentario Cerrado con las tablas y la línea `Rama`, `issue-N` borrada en GitHub, sin sandboxes, Hecho e issue cerrado.
   - [x] Ctrl+C a mitad de una fase y relanzar → no se sube nada de la vuelta cortada (`origin/issue-N` igual, línea final `cortada`), la limpieza al arrancar devuelve el sandbox a `origin/issue-N` y la fábrica repite la vuelta.
   - [x] Desde el sandbox no se llega a GitHub: se mira en `sesiones/` que ningún agente ha podido hacer `git push` ni leer `api.github.com`.
   - [x] Ningún commit de agente toca `.claude/skills/do-proyecto/` y la historia solo ha avanzado: antes del cierre, los SHA de cada informe siguen dentro de `issue-N`, y el `developer` de antes del cierre está dentro del de después.
5. Apuntar en «Resultado»:
   - lo que ha funcionado y lo que no;
   - el coste y la duración del recorrido (del bloque de Cerrado);
   - los puntos *a comprobar* que sigan abiertos (organizaciones).

## Fuera de esta tarea

- Quitar la versión en bash de prueba-bucle-ralph.
- Empaquetar o publicar el binario.

## Cómo se prueba que está hecha

```bash
SF_E2E_CONFIG=~/factorias/prueba-bucle-ralph.json go test -tags e2e ./...
```

- [x] La prueba e2e pasa.
- [x] Todas las casillas del recorrido a mano están marcadas.
- [x] «Resultado» está relleno.

## Resultado

Verificado el 2026-12-06 con el Engine 7c62036 contra `logongas/prueba-bucle-ralph`, `sbx` y Claude reales.

**La e2e del Engine pasa.** Con la orden de «Cómo se prueba» (`SF_E2E_CONFIG=~/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...`): `PASS` en 119 s (la vuelta del Engine, 1 min 45 s: `decidir-fase` 8 s y Planeando 1 min 7 s). Issue `[e2e:engine]` #33: salida 0, `### Fase: Planeando`, informe de vuelta con SHA enlazable, un commit en `developer..issue-33` y la telemetría con sus dos sesiones y las dos líneas de vuelta (`iniciada`, `bien`). Al acabar, #33 quedó cerrado como not planned y en Backlog, sin etiquetas, y `issue-33` borrada. Antes no había ningún Engine vivo ni issues abiertos. Se lanzaron en total 2 de las 3 ejecuciones permitidas (la del codificador, issue #28, y esta).

**Recorrido a mano** (escenarios C, F1, F2, G y H de `goal.md`; issues #29, #30, #31 y #32 de prueba, todos cerrados con la tarjeta en Hecho y sus ramas borradas; el #31 como completado, los demás como not planned):

- **Fases, informes y tarjeta (H, #31)**: Pendiente, Planeando, Implementando, Creando tests, Depurando y Humano, cada vuelta con su `### Fase` y su `### Informe de vuelta` (Unidad, Hecho, Queda, Compila, Tests, Ha surgido, Commits). Los cuatro SHA (2920d2d, 47d73e6, 9f27f86, 8f6c37e) son commits de `factory` encadenados desde `developer`, y ninguno toca `.claude/skills/do-proyecto/`. El issue status *In progress* de las fases no se miró a mano: lo cubre `TestStatusFor` (Planeando, Implementando, Creando tests, Depurando y Respondido dan *In progress*; Humano, *In review*; Pendiente, *Todo*), y el Engine lo pone en cada cambio de columna (`board.go`, tras «issue movido»). En vivo solo se vieron *Todo*, *In progress* tras Respondido (en el log) y *In review* en Humano.
- **Ronda de dudas (C, #29)**: ronda con marca de SHA y «Cómo responder»; respuesta incompleta, rama cambiada y ronda ya aplicada se rechazan sin lanzar agentes; la respuesta buena (C5) da un commit `[Humano] Dudas resueltas…` que solo toca `dudas.md`, el comentario `### Dudas resueltas` con su `Commits`, y la tarjeta vuelve a Pendiente. En H no surgió ninguna ronda `dudas`; la de `cerrar` sí.
- **Terminado a Hecho (H, #31)**: Terminado, Verificación bien, ronda `cerrar` (compare, commits, `diff --stat`, mensaje de la fusión), «Acepto cerrar» y Respondido, y un solo commit nuevo en `developer`, 8141d73 `feat(#31): [e2e:H] 20261206-075140 Subtítulo en la página principal`, con `telemetria.jsonl` (22 líneas), encima del commit que la persona había metido en `developer` (6e6a296). Comentario `### Cerrado` con las tablas y la línea `Rama`, `issue-31` borrada, sin sandboxes, tarjeta en Hecho, issue cerrado como completado. El autor del squash es la cuenta del token (la factoría de prueba no tiene `git_autor`, así que **no se ha probado `git_autor`**; sin él se usa la cuenta del token, como dice el código).
- **Ctrl+C (F1, #30, y F2, #32)**: `SIGINT` a mitad de Planeando: el Engine sale con 0 en 2 s (medido en F2), no queda ningún `sbx` hijo, `origin/issue-N` no se mueve, la línea final de la vuelta es `cortada` y no queda etiqueta. Al relanzar, «sandbox limpio sin subir nada … devolverlo a refs/remotes/origin/issue-30» y la vuelta 2 acaba bien con su informe.
- **Aislamiento del sandbox (G)**: `curl` a `api.github.com` da 403 («Blocked by local rule»), `git ls-remote origin` da 403 con código 128, no hay `~/.config/gh` ni `~/.git-credentials`, `sbx secret ls` solo tiene `anthropic`, los skills `do-factory-*` están en `~/.claude/skills` y `entrada.json` en `/home/agent/factory`, fuera del clon. En `sesiones/` de #29 y #30 (31 ficheros) no hay `git push`, ni `api.github.com`, ni órdenes `gh` o `curl` (lo dice el probador; esa carpeta no la ha releído el verificador).
- **do-proyecto intacto e historia que avanza (H y Z4/Z5)**: `1b3f423` (el skill) es el único commit de `developer` que toca `.claude/skills/do-proyecto/`; `developer` solo avanza (1b3f423, 6e6a296, 8141d73, cada uno padre del siguiente) y la rama `issue-31` salía de 1b3f423.

**Coste y duración de H (bloque «Cerrado» del #31)**: 3,63 $ (estimado a precio de lista; opus-5-5 2,53 $, sonnet-5-5 1,10 $), 7 min 37 s de sesiones, 12 sesiones (10 de agente y 2 de red de seguridad), 6 vueltas, 55 turnos. De reloj, de Pendiente a cerrado pasaron unos 16 min 26 s. El Engine en bucle tarda hasta 5 min en reaccionar tras «Respondido» (`no hay issues espera=5m0s`); unos 5 min del reloj de H son esa espera.

**Lo que no ha funcionado o se vio mal**:
- En F1, vuelta 2, la sesión de Planeando acabó `success` pero con `stop_reason: tool_use` a los 13 turnos y 60 s, y su informe dice que «la sesión se cortó antes de terminar el patrón» y que `tareas.md` no está escrito. En H y en la e2e, Planeando fue bien. Queda sin explicar.
- La sesión cortada por Ctrl+C deja un `.json` vacío y un `.err` con «Error: context canceled», sin línea de telemetría propia (solo la `cortada` de la vuelta). Es lo esperado, pero conviene saberlo al leer `sesiones/`.
- `sbx ls` llegó a enseñar «6h» de antigüedad en un sandbox de pocos minutos (detalle del reloj o la zona horaria de sbx).

**Lo que no se ha probado**:
- La orden del login de Claude en sbx del README (`sbx run claude --name sf-login --rm`): la máquina ya tenía el login (`sbx secret ls -g` enseña `anthropic`), así que no se lanzó.
- `git_autor` (ver arriba).
- Una factoría en una organización (sigue abierto el punto *a comprobar* de organizaciones: la factoría de prueba es de una cuenta personal; el tablero de organización, los permisos del token y `persona` con otra cuenta no se han probado). Tampoco se ha probado `persona` distinta de la cuenta del token: el Engine avisa al arrancar de que a esa cuenta no le notificarán.

**Dos cosas del entorno**:
- Dentro del sandbox hay una variable `GH_TOKEN` de 40 caracteres que no es el token de la configuración ni el activo de `gh` (la persona comparó los hashes). Se toma como un marcador de sbx; la red bloquea GitHub (403) de todos modos.
- El token de la configuración es OAuth `gho_`, no clásico `ghp_` como pedía la tarea, con los scopes `repo`, `project` y `workflow` (más `gist` y `read:org`), y el Engine y la wiki lo aceptan.

**Para la fase 2**: `goal.md` necesita seis arreglos que ha dado el probador: (1) el `pkill` de la P0 no casa con un binario que no se llame `software-factory` (por ejemplo `sf`) y se mata a sí mismo si el patrón sale en su línea de órdenes, hay que usar `[s]f`/`[s]oftware-factory` o definir `SF_NAME`; (2) el `pgrep` de F1 nunca casa, la orden real es `sbx --no-input exec -w <ws> <nombre> …`, y conviene capturar el PID real del Engine y hacer `wait`; (3) la P0 choca con G, que necesita el sandbox de F que la P0 cierra; (4) G1 dice que `curl` «falla» pero da rc=0 con 403, hay que usar `-o /dev/null -w '%{http_code}'` y exigir 403; (5) tras una P0 cambia `RUN` y desaparece el clon `/tmp/e2e-$RUN` que usan Z3/Z4; (6) tras «Respondido» el Engine en bucle puede tardar hasta 5 min.

**Estado final**: ningún Engine vivo, ningún issue abierto en `logongas/prueba-bucle-ralph`; ramas `developer`, `issue-12`, `issue-13`, `issue-21`, `issue-22` y `master` (las `issue-*` ya estaban); el sandbox de #33 lo borrará la limpieza del próximo arranque del Engine.

## Cambios respecto al plan

- **README del Engine** (tarea 38): «Cómo se prueba» solo trae la e2e del paquete `github`. Hay que añadir la e2e del Engine, con su orden y su `SF_E2E_CONFIG`.
- **Login de Claude en sbx** (tarea 38): hay que probar la orden que da el README del Engine, `mkdir -p /tmp/sbx-login && cd /tmp/sbx-login; sbx run claude --name sf-login --rm`, y después `/login` y salir. La orden no se ha lanzado nunca. Va con la plantilla por defecto de sbx porque el arranque espera al login antes de construir la de la fábrica. Hay que comprobar que `sbx secret ls -g` enseña `anthropic`, y corregir el README si la orden no funciona.

- **Orden de la e2e del Engine** (esta tarea): la de «Cómo se prueba que está hecha» se lanza con `-count=1 -v -timeout 90m ./engine/cmd/software-factory/...`, como dice el README del Engine. Sin `-timeout`, `go test` corta a los 10 minutos y la vuelta con Claude no cabe. Con `./...`, además, se lanzarían a la vez la e2e del paquete `github` y la del Engine contra el mismo repositorio y el mismo tablero. La prueba está en `engine/cmd/software-factory/e2e_test.go` y hace con `gh` (con `GH_TOKEN`, la cuenta del token) lo que haría la persona, porque el linter no deja usar go-github ni `os/exec` fuera de sus paquetes.

## Referencias

- `../especificacion.md` §2.2 (token y `persona`), §6 entero, §8, §9.
- `../arquitectura.md` §13 («De punta a punta»).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
