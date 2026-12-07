---
description: Fases (1 a 9) para construir el back NestJS de human-markdown y adaptar el front, cada una un plan con tareas independientes que se programan y prueban solas, con check de fase y de tarea.
sources:
  - resource: back.md
---

# Fases del back NestJS de human-markdown

Parte [back.md](back.md) en 9 fases ordenadas por dependencias. Cada fase es un plan (`fases-00N.md`) con tareas
(`fases-00N-MMM.md`) que se programan y se prueban cada una por separado.

## Intención

- **Por qué.** `back.md` describe el back entero, pero es demasiado grande para hacerlo de una vez y sin control. Se
  parte en fases pequeñas, y cada fase en tareas que se pueden **programar y probar solas** (un endpoint, un servicio, un
  comando), para que cada paso acabe con algo que funciona y tiene tests.
- **Orden.** Las fases y las tareas están ordenadas para que ninguna dependa de algo que se hace después: primero el
  andamio y las utilidades, luego la conversión (`build`), la lectura, la escritura de `vista`, el agente, la seguridad y
  el front estático, el ciclo de vida (`start`/`stop`), la adaptación del front y, al final, el skill para Claude.
- **Al acabar.** Lo mismo que dice la Intención de `back.md`.

## Contexto

- Diseño completo, endpoints, estructura de carpetas y decisiones: [back.md](back.md). Todo lo que no diga este
  fichero sigue valiendo como está allí.
- Prototipo del que se porta el conversor: `/home/logongas/Documentos/desarrollo/human-spec/prototipos/`
  (`src/hs-core.js`: helpers 13-135, `parsers` 137-267, `parseSpec` 269-311, `indexModel` 314-406, `migrarVista`
  485-489; `md2json.mjs`; `FORMATOS.md`; `spec.schema.json`). Caso de oro:
  `/home/logongas/Documentos/desarrollo/human-spec/examples/banco-cuentas/spec/spec.md` y `spec.json` (único ejemplo;
  el prototipo no tiene tests).
- herdr 0.9.5 en `~/.local/bin/herdr`: `herdr agent prompt <panel> <texto>` (rechaza con `agent_blocked` si el agente
  espera un permiso); `herdr agent get <panel>` devuelve JSON con `result.agent.agent` (p. ej. `"claude"`) y
  `result.agent.agent_status`; un panel sin agente o inexistente sale con código 1 y `agent_not_found` por stderr. Ver Contexto de [fases-005.md](fases-005.md).
- Node 24.22, npm 11.19. `@nestjs/cli` no está global: se usa `npx @nestjs/cli`.
- Skills de Nest del proyecto: `/.claude/skills/nestjs*` (ESM, Vitest, Zod con `StandardSchemaValidationPipe`,
  globales con `APP_*`, e2e con `Test.createTestingModule` + supertest, `configureApp` en `src/app.setup.ts`).
- Front: ver Contexto de [fases-008.md](fases-008.md).

## Cómo se trabaja con estos planes

- **Ficheros.** `fases.md` (este) → partes `fases-001.md` … `fases-009.md` (una por fase, cada una es un plan) → partes
  de cada fase `fases-00N-001.md`, `fases-00N-002.md`… (una por tarea, solo el texto de la tarea).
- **Checks.** Cada estado está en un solo sitio, en la línea del fichero padre:
  - el de cada **fase**, en la lista de abajo de este fichero;
  - el de cada **tarea**, en la lista «Tareas» de su `fases-00N.md`;
  - los ficheros de tarea no tienen check.
- **Quién marca.** Siempre el que lanza el trabajo, nunca quien lo hace:
  - `/do-plan-aplicar fases.md` lanza cada fase y marca su check aquí;
  - cada fase se aplica con `/do-plan-aplicar fases-00N.md`, que lanza cada tarea con `/do-programar fases-00N-MMM.md`
    y marca el check de la tarea en `fases-00N.md`;
  - `/do-programar` no marca nada.
- **Al aplicar `fases.md` solo cuentan sus checks de fase**, no los de las tareas de cada `fases-00N.md` (aunque por el
  nombre sean partes suyas). Cada check de fase se hace en un subagente que aplica `/do-plan-aplicar` sobre su
  `fases-00N.md`, y ese es el que hace y marca las tareas de la fase.
- **Tareas que no son de programar** (lo dicen en su texto: 8.9 y 9.1): las hace directamente el subagente que lanza
  `/do-plan-aplicar`, sin `/do-programar`.
- **Documentación.** La actualiza el `/do-plan-aplicar` de cada fase al acabarla (paso 4 del skill), con lo que dice
  la sección «Documentación» de esa fase.

## Reglas para todas las fases y tareas

Valen para planificar, aplicar y programar cualquier fase o tarea, y mandan sobre lo que diga una en concreto.

- **Preguntas: siempre la respuesta recomendada.** Si al aplicar o al programar surge una duda que normalmente se le
  preguntaría al usuario, **no se pregunta**: se toma la respuesta recomendada (la que uno mismo marcaría como
  «Recomendado»), se sigue y se apunta en el resumen final la pregunta y lo que se eligió. Así el usuario no tiene que
  contestar preguntas cuya respuesta siempre es la recomendada.
- **Cualquier tarea puede modificar código de cualquier sitio** (back, front, tests de fases anteriores): lo hecho antes
  puede quedarse corto o estar mal; se arregla donde está, sin duplicarlo ni rodearlo con un parche. Los tests se
  actualizan, **nunca se debilitan**.
- **Cualquier tarea puede modificar cualquier plan** (`back.md`, este fichero, las fases y las tareas, hechas o no) si
  hace falta para que el plan cuente lo que hay que hacer o lo que se hizo. Lo que cambie se dice en su resumen.
- **Cada tarea acaba con sus tests pasando**: `cd back && npm run build && npm test && npm run test:e2e` en el back, y
  `cd front && npx ng build --configuration development && npx ng test --watch=false` cuando toque el front.
- **Mandan los skills `nestjs*` del proyecto** para el back, `angular-developer` y `angular-material-developer` para el
  front, y el skill `k-wiki` con la wiki (`/agents_wiki/human-markdown/`) para carpetas, nombres e imports.
- **Fixtures**: el caso de oro se copia una vez (tarea 2.1) a `back/test/fixtures/banco-cuentas/`; ningún test usa
  rutas fuera del repo.
- **herdr en los tests**: nunca se mandan prompts reales. En unitarios y e2e de Nest, `HerdrService` se sustituye; en
  las pruebas del CLI, un `herdr` falso (`back/test/fixtures/bin/herdr`) va el primero en el `PATH`.

## Fases

- [✅] [Fase 1 · Andamio](fases-001.md): proyecto Nest, errores `{mensajes}`, escritura atómica con lock, configuración de arranque.
- [✅] [Fase 2 · Conversión](fases-002.md): schema y validador, parser portado, `mdToJson` con la prueba de oro, validaciones y comando `build`.
- [✅] [Fase 3 · Lectura](fases-003.md): lectura tolerante de `spec.json`, `GET /api/spec.json` y `GET /api/spec/version`.
- [✅] [Fase 4 · Vista](fases-004.md): fusión de `vista` bajo lock y `PATCH /api/vista`.
- [✅] [Fase 5 · Agente](fases-005.md): `HerdrService`, `POST /api/Peticion` y `GET /api/Agente`.
- [✅] [Fase 6 · Seguridad y front estático](fases-006.md): token, `Origin`/`Host` y servir el front con el token inyectado.
- [✅] [Fase 7 · Ciclo de vida](fases-007.md): comandos `start` y `stop` y prueba de extremo a extremo del CLI.
- [✅] [Fase 8 · Adaptar el front](fases-008.md): token, APIs nuevas, polling, `vista` por el back, diálogo sin panel, sin mock, prueba en el navegador.
- [✅] [Fase 9 · Skill para Claude](fases-009.md): `SKILL.md` versionado en el repo y enlazado en `~/.claude/skills`.

## Decisiones

Tomadas con el usuario en esta sesión (las de `back.md` siguen valiendo):

1. **Estructura de ficheros y checks** como dice «Cómo se trabaja con estos planes»: check en la línea del padre;
   marca quien lanza; `/do-plan-aplicar` por fase y `/do-programar` por tarea.
2. **Cada `fases-00N.md` lleva `sources: fases.md`** para que `planes.py cadena` dé el contexto completo al aplicar
   una fase. Consecuencia aceptada: el proyecto no tiene hoja y a `/do-plan-aplicar` siempre hay que pasarle la ruta.
3. **Preguntas: siempre la recomendada**, sin preguntar al usuario (ver Reglas).
4. **Cualquier tarea puede modificar código de cualquier sitio y cualquier plan.**
5. **Tareas que no son de programar** (el skill para Claude) las hace el subagente de `/do-plan-aplicar` sin `/do-programar`.
6. **El orden y el reparto** de fases y tareas de este plan.
7. **El conversor emite siempre** `estados`, `supuestos`, `preguntas`, `actores`, `requisitos` (`[]`) y `resumen`,
   `problema` (`''`) aunque estén vacíos; el schema se queda estricto. *Candidata a ADR* (dentro de ADR-04).
8. **No se emite `$schema`** en `spec.json`; `build` valida con `back/schema/spec.schema.json`.
9. **Puerto por defecto 3000**, `--port` lo cambia y `start` falla si está ocupado.
10. **Un atributo de regla desconocido es un error de `build`** con su línea. *Candidata a ADR* (dentro de ADR-04).
11. **Token**: `<meta name="hm-token" content="…">` en el `index.html`; el front lo manda en la cabecera `X-HM-Token`.
12. **`start` comprueba con `herdr agent get <panel>`** que en el panel hay un agente `claude`; si no, falla.
13. **El skill de Claude se versiona en el repo** (`skill/human-markdown/SKILL.md`) y se enlaza en
    `~/.claude/skills/human-markdown`; llama al CLI por su ruta absoluta.
14. **El back sirve el front desde `back/public/browser`**: `angular.json` pone `outputPath` en `../back/public`
    (ignorado por git), así `ng build` y `ng build --watch` lo dejan donde lo sirve el back.
15. **Desarrollo del front**: `ng build --watch` + el back; se borra el mock `front/public/api/spec.json`; sin proxy.
16. **Errores de validación de Zod**: uno por campo en `mensajes` (`ruta.del.campo: mensaje`).
17. **La fecha de una marca de revisado la pone el back** al guardarla (`AAAA-MM-DD`); el front solo manda la huella.
18. **No se migra** lo que haya en `localStorage`.
19. **Errores de herdr**: `agent_blocked` → 409; cualquier otro fallo → 502 con el texto de herdr en `mensajes`.
20. **`aviso`** de `POST /api/Peticion` es la salida (stdout) de herdr, si trae algo.
21. **Tests de herdr**: mocks en Nest y un `herdr` falso en el `PATH` para el CLI.

### Resueltas con la respuesta recomendada (no preguntadas)

Aplicando la decisión 3 al planificar; cualquier tarea puede cambiarlas si choca con la realidad:

- Un bloque `regla` suelto (fuera de entidad, acción o wireframe) es un error de `build`, como un bloque desconocido.
- Si `spec.json` no se puede leer y no hay una versión buena anterior, `GET /api/spec.json` y `/api/spec/version`
  responden 503 con `{mensajes}`.
- El proceso que lanza `start` escribe su salida en `.human-markdown.log`, junto al `spec.json`.
- `stop` sin servidor arrancado avisa y sale con código 0.
- La prueba en el navegador (8.9) no es de programar: se hace con el skill `playwright-cli` sin dejar tests nuevos.
- El lock es `<spec.json>.lock`, guarda el PID de quien lo tiene y se roba si ese proceso ya no existe.

## Documentación

Cada fase actualiza la wiki al aplicarse, con lo que dice su propia sección «Documentación». En conjunto, lo previsto en
la sección «Documentación» de [back.md](back.md) (páginas nuevas `comun/api.md`, `back/arquitectura.md`,
`back/glosario.md`, `back/ADR.md` con ADR-01 a ADR-04, y cambios en `index.md`, `comun/arquitectura.md`,
`front/arquitectura.md`, `front/ADR.md`, `dominio/revisado.md` y `dominio/peticion-de-cambio.md`), con estos añadidos:

- **ADR-04** incluye que `build` es estricto: emite siempre las claves obligatorias (decisión 7) y falla ante bloques y
  atributos desconocidos (decisión 10).
- `front/arquitectura.md`: el front se compila en `back/public` y se desarrolla con `ng build --watch` + el back.
- `dominio/peticion-de-cambio.md`: el agente destino lo fija el arranque; la persona lo ve, no lo escribe.

## Dudas pendientes

Ninguna: las que quedan se resuelven con la respuesta recomendada (decisión 3).

### Discrepancias con los planes anteriores

Con [back.md](back.md):

- **Orden de fases**: el skill para Claude pasa al final (fase 9) y la adaptación del front a la 8, para que el skill
  describa el flujo ya terminado.
- **Front servido desde `back/public/browser`** (decisión 14), no desde `front/dist/...`.
- **Fecha de las marcas** la pone el back (decisión 17); en `back.md` era una duda.
- **Dudas pendientes de `back.md`** quedan resueltas por las decisiones 7-18.

Con los skills (no se cambian aquí; las cambia el usuario si quiere):

- **Anidamiento**: aplicar `fases.md` usa tres niveles de subagentes (fase → tarea → subagentes de `/do-programar`),
  justo el máximo por defecto de Claude Code (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`). No cabe ningún nivel más.
- `/do-plan-aplicar` hace como tareas los checks del plan **y de sus partes**: aplicando `fases.md` vería como suyos los
  checks de tarea de cada `fases-00N.md`. Manda lo que dice «Cómo se trabaja con estos planes»: en `fases.md` solo
  cuentan los checks de fase.
- `/do-plan-aplicar` dice que el plan no se modifica salvo los checks; aquí cualquier tarea puede modificar cualquier
  plan (decisión 4).
- `/do-plan-aplicar` y `/do-programar` preguntan las dudas al usuario; aquí se toma la recomendada (decisión 3).

## Descartado

Lo descartado en [back.md](back.md), y además:

- **Un solo fichero de tareas por fase**: se pidió un fichero por tarea para lanzarlo con `/do-programar`.
- **Check también dentro del fichero de la tarea**: el estado estaría en dos sitios.
- **Relajar el schema** para admitir claves vacías: el front recibiría formas distintas.
- **Escribir `$schema` con una ruta o URL**: la ruta del prototipo no existe aquí y no aporta nada.
- **Conservar o ignorar atributos de regla desconocidos**: dejaría pasar lo que el front no sabe enseñar.
- **Token en una variable global** (`window.__HM_TOKEN__`): script inline y variable global.
- **Servir `front/dist` con `--front` o copiarlo con un script**: el watch no actualizaría lo servido, o habría dos rutas.
- **`ng serve` con proxy** y **mantener el mock**: dos procesos o un front que no ve el back.
- **Mensaje genérico para errores de Zod**, **500 genérico para fallos de herdr**.
- **Fecha de la marca obligatoria desde el front** u opcional en el schema.

## Fuera de alcance

Lo fuera de alcance de [back.md](back.md), y además:

- Cambiar los skills `/do-plan-aplicar`, `/do-programar` o `planes.py` para encadenar fases (ver Discrepancias).
- Migrar a `spec.json` lo que haya en `localStorage` (decisión 18).
