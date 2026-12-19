---
description: Tareas para construir los tests e2e del kit (quitar el MCP de Playwright, k-test-e2e y los cuatro skills de acción) probando cada pieza en prueba2, con su justfile, Playwright y 5 tests e2e del CRUD de comunidades autónomas creados paso a paso, en 6 fases.
sources:
  - resource: diseno.md
---

# Tests e2e en el agent-kit: tareas

Construir las piezas de [`diseno.md`](diseno.md) y probar cada una enseguida en
el proyecto `prueba2`, hasta tener allí 5 tests e2e creados con los skills del
kit y un ciclo de reparación probado.

## Intención

La de [`diseno.md`](diseno.md): tests e2e de regresión hechos siempre igual en
los proyectos del kit. El diseño está cerrado; falta construirlo. Y como un
skill que nadie ha usado no se sabe si funciona, cada skill se prueba en
cuanto se crea sobre una app real, `prueba2`
(`/home/logongas/Documentos/ensenyament/proyecto/prueba2`), que hoy no tiene
`justfile`, ni Playwright, ni tests e2e. Al acabar:

- el kit solo usa `playwright-cli` (sin el servidor MCP ni los agentes de
  Playwright) y tiene `k-test-e2e`, `do-test-e2e-depurar`, `do-test-e2e-crear`,
  `do-test-e2e-reparar` y `do-test-e2e-reparar-todos`;
- `prueba2` tiene su `justfile`, Playwright preparado, una especificación de
  tests inventada y 5 `.spec.ts` verdes creados por los skills;
- se ha visto a `reparar` arreglar el código de un fallo de la app y a
  `reparar-todos` arreglar los tests que dejó desfasados un cambio
  intencionado.

Lo que no funcione tal como está escrito en un skill se corrige en el skill en
el mismo check en que se ve (ese es el motivo de probar en `prueba2`), y se
dice en el resultado del check.

## Contexto

- La cadena: [`lluvia-de-ideas.md`](lluvia-de-ideas.md) →
  [`diseno.md`](diseno.md) (con [`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md)
  y [`diseno/poc-playwright-cli.md`](diseno/poc-playwright-cli.md)) y
  [`use-just.md`](use-just.md). Las secciones citadas (§2, §8...) son las de
  `diseno.md`.
- **Lo de `use-just.md` ya está hecho, sin commitear**: existe
  `skills/global/k-just/` (con la plantilla en `plantilla/`), el instalador
  instala `just` y el Dockerfile de agent-sandbox lo trae. `k-just` aún no está
  enlazado en `~/.claude/skills` (falta lanzar el instalador). En la máquina
  hay `just` 1.59.0, node 24.22.1, Java 21 en el `PATH` y Maven.
- **El kit aún instala el MCP de Playwright**: en `agents/global/` están
  `playwright-test-planner.md`, `-generator.md`, `-healer.md`,
  `playwright-test.instalar.py` y los `playwright-test-*.instalar.py`, y
  `agents/global/AGENTS.md` habla de ellos.
- **La wiki del kit** (`agents_wiki/`) no tiene aún ninguna sección de skills;
  los ADR de e2e van en una nueva, `agents_wiki/test-e2e/ADR.md`, con su
  entrada en `agents_wiki/index.md`.
- **`prueba2`** (analizado, sin tocar):
  - Back en `back/`: Spring Boot 4.2.0, `<java.version>25</java.version>`,
    Maven sin `mvnw`, puerto 8080 (`application.properties`), datos en memoria
    con 19 comunidades (`01 Andalucía` … `19 Melilla`) que se pierden al
    reiniciar, CORS solo para `http://localhost:4200`. Tests: `mvn test` (57).
  - API `/comunidades-autonomas` (GET, GET `/{codigo}`, POST 201, PUT 200,
    DELETE 204). Errores `{"mensajes": ["..."]}`: «El código debe tener
    exactamente 2 dígitos.», «Ya existe una comunidad autónoma con el código
    'XX'.», «El nombre es obligatorio.» (400) y «No existe ninguna comunidad
    autónoma con el código 'XX'.» (404). El PUT solo cambia el nombre.
  - Front en `front/`: Angular 22.3 con Material, tests unitarios con Vitest
    sobre jsdom (`npm test`), `npm run build`, `npm start` en 4200. La URL del
    back está escrita en `front/src/app/api/api.ts`
    (`API_BASE_URL = 'http://localhost:8080'`): cambiar los puertos con `.env`
    no funcionará sin tocar eso y el CORS (se deja como está).
  - UI: sin login. Una página `/comunidades-autonomas` (a la que redirige `/`)
    con `<h1>` «Comunidades autónomas», botón «Nuevo», tabla con columnas
    «Código» y «Nombre», y en cada fila un botón de icono con
    `aria-label="Borrar <nombre>"`. Pulsar una fila abre el diálogo
    «Comunidad autónoma» (lectura, botones «Cerrar» y «Editar»); «Nuevo» abre
    «Nueva comunidad autónoma» en edición (campos «Código» y «Nombre», botones
    «Cancelar» y «Guardar»; el código solo se edita al crear). Los errores
    del back salen en un `ul[role=alert]` del diálogo. Borrar abre un
    `alertdialog` «Borrar comunidad autónoma» con «¿Quieres borrar
    «<nombre>»?» y los botones «Cancelar» y «Aceptar». No hay mensajes de
    éxito: la tabla se recarga.
  - Wiki en `agents_wiki/` (`comun/arrancar.md` dice cómo se arranca a mano;
    no hay nada de e2e), planes en `agents_plans/`, rama `master`, sin
    `justfile`, `playwright.config.*` ni `.mcp.json`. `.gitignore` de la raíz
    solo con `__pycache__/`.
- **Skills recién creados en una sesión abierta**: el instalador
  (`agent-kit-install.sh --solo-global`) los enlaza en `~/.claude/skills`,
  pero la herramienta `Skill` puede no verlos hasta otra sesión. Por eso los
  checks dicen «lanza el skill X; si no está en la lista de skills, lee y
  sigue `~/.claude/skills/X/SKILL.md`».

## Fases

Cada una deja el kit y `prueba2` funcionando; se aplican en orden.

1. [`tareas-001.md`](tareas-001.md) — **Solo `playwright-cli`**: el kit deja
   de instalar el servidor MCP `playwright-test` y sus tres agentes, y lo
   quita de `~/.claude.json`.
2. [`tareas-002.md`](tareas-002.md) — **`k-test-e2e`**: el skill de
   conocimiento, con el formato de los tests, qué lleva cada plan, la
   preparación, el mecanismo de `playwright-cli` y un fichero de reglas por
   papel; enlazado junto con `k-just`.
3. [`tareas-003.md`](tareas-003.md) — **Preparar `prueba2`**: su `justfile`,
   Playwright en `front/`, `seed.spec.ts`, `fixtures.ts` y la especificación
   con los 5 tests inventados; la suite (solo el seed) pasa.
4. [`tareas-004.md`](tareas-004.md) — **Depurar**: el skill
   `do-test-e2e-depurar` y los 5 `.plan.md` de `prueba2`.
5. [`tareas-005.md`](tareas-005.md) — **Crear**: el skill `do-test-e2e-crear`
   y los 5 `.spec.ts` de `prueba2`, verdes.
6. [`tareas-006.md`](tareas-006.md) — **Reparar**: los skills
   `do-test-e2e-reparar` y `do-test-e2e-reparar-todos`, probados en `prueba2`
   con un fallo de la app y un cambio intencionado; README del kit con el
   flujo.

### Los 5 tests de `prueba2`

Los escribe el agente de la fase 3 en el anexo, con las reglas de la
especificación de `k-test-e2e`; aquí solo se dice qué prueba cada uno y cómo
se llamará en el proyecto (carpeta `front/e2e/comunidades-autonomas/`):

| Anexo | Qué prueba | En el proyecto |
|---|---|---|
| Test 001 | Alta de una comunidad (antes no está; después de recargar, sí) | `test-001-alta` |
| Test 002 | Editar el nombre desde el detalle (persiste el nuevo, no el antiguo) | `test-002-editar-nombre` |
| Test 003 | Borrar con confirmación: «Cancelar» no borra, «Aceptar» sí (tras recargar ya no está) | `test-003-borrar` |
| Test 004 | Código mal formado: sale «El código debe tener exactamente 2 dígitos.» y no se crea (un 400 provocado) | `test-004-codigo-mal-formado` |
| Test 005 | Código repetido: sale «Ya existe una comunidad autónoma con el código '…'.» y no se crea (un 400 provocado) | `test-005-codigo-repetido` |

## Decisiones

Todas las ha dicho o confirmado el usuario.

- **Seis fases**, cada una construye una pieza y la prueba en `prueba2`.
- **Se prueba todo en `prueba2`**, aplicando el plan desde el kit sobre su
  ruta absoluta.
- **Los tests de `prueba2` van en un plan nuevo de `prueba2`**
  (`agents_plans/<AAAAMMDD-HHMMSS>-0-test-e2e-comunidades/spec.md`, con el
  anexo `spec/spec.test-e2e.md`), para probar el camino «plan que no se
  aplica → tests en su anexo».
- **5 tests** (alta, editar, borrar con cancelar, código mal formado, código
  repetido), que **escribe el agente de la fase 3** siguiendo `k-test-e2e`,
  para probar también las reglas de la especificación.
- **Los e2e de `prueba2` van en `front/`**: `playwright.config.ts` y
  `@playwright/test` en `front/`, `seed.spec.ts` y `fixtures.ts` en
  `front/e2e/` y los tests en `front/e2e/comunidades-autonomas/`.
- **Datos únicos con un código de 2 dígitos**: el test elige un código libre
  del 20 al 99 (que no esté en la tabla) y pone al nombre un timestamp; y
  limpia lo que crea. En `k-test-e2e` la regla queda como «todo nombre o
  código que crea el test lleva timestamp; si el campo no lo admite, se elige
  un valor libre».
- **Recetas de `prueba2`**: `build`, `start`, `stop`, `info`,
  `test-online-slow` y además `test-offline-fast` (`mvn test` y `npm test`),
  que usa el check de comprobar de la fase de depurar. Servicios `back` y
  `front`, sin `db`.
- **Reparar se prueba con un fallo de la app y un cambio intencionado, en
  commits locales de `prueba2`** (sin push): primero se commitea lo de las
  fases 3 a 5; después un commit `refactor` que rompe que el PUT guarde el
  nombre y `do-test-e2e-reparar` sobre el 002 (debe arreglar el código); y
  después un commit `feat` que cambia el botón «Nuevo» por «Nueva comunidad»
  y `do-test-e2e-reparar-todos` (debe arreglar los 5 tests). Van en ese orden
  porque el cambio del botón rompe los 5 tests (todos empiezan creando).
- **Skills nuevos en la sesión abierta**: tras crearlos se lanza el
  instalador, y los checks que los usan los leen de su `SKILL.md` si la
  herramienta `Skill` no los ve.

## Documentación

Al acabar cada fase:

1. Kit: crear `agents_wiki/test-e2e/ADR.md` con el ADR de `playwright-cli` y
   su entrada en `agents_wiki/index.md`. Revisar que ninguna página hable del
   servidor MCP `playwright-test` ni de sus agentes.

   > **Los tests e2e se hacen con `playwright-cli` y no con el servidor MCP
   > `playwright-test` ni sus agentes**, que el kit no instala. El seed lo
   > lanza el agente con `--debug=cli`, con la URL de la app y desde la
   > carpeta del config; los papeles son subagentes `general-purpose` que
   > cargan `k-test-e2e`, y no hace falta abrir otra sesión tras preparar un
   > proyecto. Descartado: el servidor MCP (arranca con la sesión, sin la URL
   > y buscando el config en la raíz) y sus agentes (no se pueden editar ni
   > cargar skills).
2. Kit: en `agents_wiki/test-e2e/ADR.md`, el ADR de `just` (texto en
   [`use-just.md`](use-just.md), «Documentación») y lo que se haya corregido
   de `k-test-e2e` que sea una regla.
3. `prueba2`: `agents_wiki/comun/arrancar.md` pasa a contar el `justfile`
   (las recetas, `.run/`, que los puertos del `.env` no valen sin cambiar
   `API_BASE_URL` y el CORS); una página nueva (`agents_wiki/front/test-e2e.md`
   o la que diga `k-wiki`) con dónde están los e2e, el config, la variable de
   la URL, el seed y el fixture de errores, enlazada desde
   `agents_wiki/index.md`. Kit: lo aprendido.
4. Kit: lo aprendido al depurar que sea una regla (en `k-test-e2e`, y en
   `agents_wiki/test-e2e/ADR.md` si es una decisión). `prueba2`: los
   `aria-label` o cambios que haya hecho el corrector, si tocan su wiki.
5. Kit: lo aprendido al crear. `prueba2`: la página de e2e con los tests que
   hay.
6. Kit: en `agents_wiki/test-e2e/ADR.md`, el ADR de `reparar-todos`:

   > **`do-test-e2e-reparar-todos` escribe un `tareas.md` con un check por
   > test que falla y lo aplica con `/do-plan-aplicar`**, para tener
   > progreso, ✅/❌, tiempos y agent-progress como en cualquier plan.
   > Descartado: que reparar lleve su propia lista de checks fuera de un plan.

   `prueba2`: lo que haya cambiado (el botón «Nueva comunidad» en la página
   de dominio).

## Dudas pendientes

Nada.

### Discrepancias con los planes anteriores

Con [`diseno.md`](diseno.md) (§9 y
[`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md)):

- **Datos únicos**: «todo nombre o código que crea un test lleva un
  timestamp» no cabe en un código de 2 dígitos. Se amplía: si el campo no
  admite un timestamp, se elige un valor libre (que no esté en la app) y el
  resto de datos llevan timestamp.

## Descartado

- **Escribir ahora los 5 tests como anexo de este plan**: no probaría las
  reglas de la especificación de `k-test-e2e`.
- **Poner los tests en el anexo del plan del CRUD de `prueba2`** o en un
  fichero suelto: no prueba el camino de un plan nuevo.
- **Los e2e en una carpeta `e2e/` de la raíz de `prueba2`** con su
  `package.json`: el front ya tiene node.
- **Código fijo por test**: falla si una ejecución anterior se quedó a medias
  sin limpiar.
- **Dejar `test-offline-fast` sin implementar en `prueba2`**: el check de
  comprobar de la fase de depurar se la saltaría.
- **Probar reparar solo con el cambio intencionado**, **sin commits** o
  **dejar `reparar-todos` para la persona**: el analizador necesita `git log`
  y hay que ver los dos caminos (test y código).
- **Abrir una sesión nueva tras crear cada skill**: rompería aplicar las fases
  seguidas.
- **Lo descartado en la cadena** sigue descartado.

## Fuera de alcance

- Arreglar en `prueba2` la URL escrita del back y el CORS para que los
  puertos del `.env` funcionen.
- Hacer push de `prueba2` o commitear en el kit (lo decide la persona).
- La Software Factory y el paso de `proyecto.sh` a `just` (su propio plan).
- Implementar en `prueba2` las demás recetas (`test-offline-slow`,
  `-long-running`, `test-online-fast`, `-long-running`) y Bombadil
  ([`bombadil.md`](bombadil.md)).
- Probar en un proyecto real (después de `prueba2`) y pasar
  `secretaria-virtual` a los skills del kit.
- Que el plan siga con los demás tests cuando uno no sale.
