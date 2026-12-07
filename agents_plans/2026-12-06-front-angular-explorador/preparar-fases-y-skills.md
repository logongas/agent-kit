---
description: Crear fases.md (fases y tareas con check del front Angular) y los dos skills do-planificar-siguiente-fase y do-implementar-fase que planifican e implementan cada fase por separado.
sources:
  - resource: tareas.md
---

# Preparar las fases y los skills para construir el front Angular

Este plan **no construye el front**: prepara la maquinaria para construirlo por fases. Crea (1) `fases.md`, que parte
`tareas.md` en fases con check y las describe con algo de detalle, y (2) dos skills de proyecto, manuales, que el usuario
lanza fase a fase: `do-planificar-siguiente-fase` (planifica la siguiente fase en tareas) y `do-implementar-fase` (la
implementa con subagentes y un bucle de verificación y tests).

## Intención

- **Por qué**: `tareas.md` es una lista larga y heterogénea (shared, features, páginas, diálogos, estética, calidad). Hacerla de
  golpe obliga a planificar a ciegas fases que dependen de cómo quede el código de las anteriores (contratos de
  `mlt-diagrama`, nombres de inputs, rutas reales...). El usuario quiere **planificar cada fase solo cuando la anterior está
  terminada**, para ver cómo ha quedado el código, y quiere lanzar él cada paso (planificar fase N, implementar fase N).
- **Situación de partida**: el marco (cabecera, pie, menú lateral) y la base `api/` + `core/` están hechos; todo lo demás está
  pendiente en `tareas.md`. No hay `fases.md` ni skills de proyecto para esto (en `.claude/skills/` solo hay los de NestJS).
- **Al acabar**: existe `fases.md` con las fases 0 (hecha) a 6; existen los dos skills; y el usuario puede encadenar
  `/do-planificar-siguiente-fase` → `/do-implementar-fase` → (repetir) hasta tener el front terminado. Este plan no planifica
  ni implementa ninguna fase: eso lo harán los skills cuando el usuario los lance.

## Contexto

- Plan base: `tareas.md` (esta misma carpeta). Describe el estado real de `/human-markdown/front`, las decisiones de arquitectura, las 12
  vistas, los componentes de cada feature, el reparto en subagentes A-D y las 4 dudas pendientes. **Lo que no cambie este plan
  sigue valiendo tal como está en `tareas.md`**.
- Sale de `/home/logongas/Documentos/desarrollo/human-spec/prototipos/A-explorador.html` (+ `src/hs-core.js`, `src/hs-core.css`).
- Convenciones del usuario para planes: `<planes>` = `agents_plans`, `<wiki>` = `agents_wiki`
  (`agents.config.json`). Un `.md` directamente en `agents_plans/2026-12-06-front-angular-explorador/` es un plan; uno en
  una subcarpeta es un anexo. Helper: `python3 "$HOME/.claude/skills/do-plan/planes.py" cadena <ruta>`.
- Skills existentes como modelo de formato: `~/.claude/skills/do-plan-aplicar/SKILL.md` (frontmatter `name`, `description`,
  `argument-hint`, `disable-model-invocation: true`; secciones numeradas). Los skills de proyecto van en
  `/home/logongas/Documentos/desarrollo/human-markdown/.claude/skills/<nombre>/SKILL.md`.
- Front: Angular 22.2 + Material 22.3, prefijo `mlt`, Vitest como runner. Comandos de comprobación:
  `cd front && npx ng build --configuration development` y `npx ng test --watch=false`. Arquitectura y reglas en
  `agents_wiki/front/` (`arquitectura.md`, `ADR.md`, `glosario.md`, `dialogo/`, `sistema-diseno/`); se consulta con el skill
  `k-wiki`.
- Estado actual de `front/src/app`: `api/`, `core/{spec,revision,peticion,vista}`, `features/` (vacía), `shared/{common,ui}`.

## Cuerpo

### 1. Crear `fases.md`

Fichero `agents_plans/2026-12-06-front-angular-explorador/fases.md`, con cabecera YAML
(`description`, `sources: - resource: tareas.md`), título, una introducción de 2-3 frases, una **leyenda** y una lista resumen
y luego una sección por fase.

**Formato de checks** (lo leen y lo escriben los dos skills, así que se respeta literalmente):

- Resumen al principio: `- [ ] Fase 1 · Componentes de shared` (el check de la fase se marca `[x]` solo cuando está
  **implementada**).
- En cada sección de fase, justo bajo el título, dos líneas:
  - `- [ ] Planificada` (la marca `do-planificar-siguiente-fase` al crear `tareas_faseN/`).
  - `- [ ] Implementada` (la marca `do-implementar-fase` al terminar con todo en verde).
- Tras ellas: `Carpeta de tareas: tareas_faseN/` (sin crear aún), y los apartados **Qué hay que hacer**, **Depende de**,
  **Dudas que se resuelven al planificarla** y **Cómo se comprueba**.
- La Fase 0 va con ambos checks en `[x]` y sin carpeta de tareas.

**Contenido de cada fase** (se desarrolla en `fases.md` con el detalle de `tareas.md`, citando secciones y líneas de
`hs-core.js` donde ya las da; aquí va el esqueleto que no se puede perder):

- **Fase 0 · Marco (hecha)**: cabecera, pie, menú lateral, `main-layout`, `revision-check`, `revision-progreso`, `api/`,
  `core/spec`, `core/revision`, `shared/ui/componentes/{cargando,recurso}`. Solo compila, no probada en navegador.
- **Fase 1 · Componentes de `shared`** (carpeta `tareas_fase1`):
  - `shared/ui/componentes/`: **`diagrama`** (`mlt-diagrama`, el componente clave; port de `layeredGraph()` de `hs-core.js`
    635-924; cajas proyectadas con `ng-template`; cálculo puro en `diagrama-layout.ts` **con tests**), `dialogo` (copiar la
    plantilla de `agents_wiki/front/dialogo/templates/`), `vista-partida` + `vista-partida-item`, `tarjeta`, `titulo`,
    `pestanas`, `tabla` + `columna`, `chip-boton`, `aviso`/`nota`, `texto`, `mensajes`.
  - `shared/common/`: `texto-enlazado` (usa `partirTexto()`) y `ref` (chip de referencia **sin** popover; el popover es de la
    Fase 2 porque necesita el wireframe).
  - Sin `.scss` propio (la estética es de la Fase 5), con clases BEM `c-*` en las plantillas y `data-ask` donde el robot lo
    necesitará.
  - Depende de: Fase 0.
  - Dudas que se resuelven al planificarla: dónde viven `texto-enlazado`/`ref`/`ref-popover` (¿`shared/common` o
    `features/referencia`?, ver «Dudas pendientes» de `tareas.md`).
  - Cómo se comprueba: `ng build`, tests de `diagrama-layout` y `.spec.ts` «se crea» por componente; sin navegador (todavía no
    hay vistas).
- **Fase 2 · Componentes de cada feature** (`tareas_fase2`): todo lo del apartado 3 de `tareas.md`: `regla` (`regla-fila`,
  `grupo-reglas`), `entidad` (`operacion`, `ficha-entidad`), `pantalla` (`wireframe` con sus `wf-*`, `tarjeta-pantalla`,
  `ficha-pantalla`), `diagrama-entidad`, `diagrama-pantalla`, `estado` (`diagrama-estados`), `caso-uso` (`caso-arbol`,
  `escenario`, `caso-pane`), `progreso` (`rueda-progreso`, `progreso-grupo`, barra total, exportar), `requisito`,
  `pendiente`, el **popover de referencias** (`ref-popover`), `core/vista/posiciones.service.ts`, la parte de `core/peticion`
  que construye el texto. Primero hacer a mano `regla-fila`, `operacion` y `wireframe` para que los demás no se bloqueen;
  luego reparto en paralelo A-D como propone `tareas.md`.
  - Depende de: Fase 1.
  - Dudas: nombres de las features de diagrama (`diagrama-entidad`, `diagrama-pantalla`) y de la de referencia; conservar o
    no las marcas de `vista.revisado` del `spec.json` de ejemplo; si el «Enviar» del robot es simulado o define ya
    `POST /api/Peticion` con su `PeticionApi` (esta última puede dejarse para la Fase 4).
  - Comprobación: `ng build`, `.spec.ts` por componente, tests de lógica (`Especificacion`, `RevisionService`,
    `partirTexto`, `huella`, `posiciones`), sin navegador.
- **Fase 3 · Páginas** (`tareas_fase3`): las 12 vistas de la tabla de `tareas.md` en `features/<f>/paginas/<nombre>/` con
  `<f>.routes.ts` y `loadComponent`, `loadChildren` en `app.routes.ts` como hijos de `main-layout`, textos de cabecera de
  `RENDER` (`A-explorador.html` 798-1020), helper `core/` que traduce un id de referencia a su ruta y el destacado temporal
  (`flash`). Las páginas solo colocan componentes. En los diagramas, pulsar una caja navega a la URL del detalle
  (`queryParam`/ruta hija) **sin** abrir aún el diálogo.
  - Depende de: Fases 1 y 2.
  - Dudas: las que no se resolvieron antes y afecten a las rutas.
  - Comprobación: `ng build`, tests de rutas/helper de enlaces y un `.spec.ts` por página; **en navegador**, vista a vista
    contra `A-explorador.html` y `prototipos/capturas/A-explorador_*.png`.
- **Fase 4 · Diálogos** (`tareas_fase4`): `dialogo-entidad` y `dialogo-pantalla` (ficha en grande, 1280 px) abiertos desde
  su servicio (ADR-03: nadie inyecta `MatDialog`) a partir de la URL de las páginas de diagramas (al cerrar vuelve a la
  vista), y `dialogo-peticion` + servicio, `robot` (hover + botón fijo) en `main-layout` y el cableado completo de
  `core/peticion` (incluido el endpoint o el portapapeles según se decida).
  - Depende de: Fase 3.
  - Comprobación: `ng build`, tests de los servicios de diálogo; **en navegador** apertura/cierre y vuelta a la vista.
- **Fase 5 · Estilo visual** (`tareas_fase5`): `.scss` BEM de cada componente con tokens de diseño y estado privado
  (`--<componente>-*`) según `agents_wiki/front/sistema-diseno/`, portando los estilos de `hs-core.css` y del `<style>` de
  `A-explorador.html` (wireframes `wf-*`, chips `ref`, grafo `hs-*`, ficha, árbol `cut-*`, rueda, robot);
  `s02_vendor/material/*-overrides` (sidenav, toolbar, list, tabs, button, icon...); botón propio (ADR-04) si se mantiene;
  aspecto del prototipo (menú oscuro `#151a2d`, acento `#4f46e5`, fondo `#f6f7fb`).
  - Depende de: Fase 4 (toda la funcionalidad hecha).
  - Dudas: si el botón propio de ADR-04 se aplica a todos los botones o solo se usa Material.
  - Comprobación: `ng build`, tests existentes siguen en verde; **en navegador** comparación visual con las capturas por
    cada vista.
- **Fase 6 · Cierre** (`tareas_fase6`): comparar vista a vista con el prototipo y corregir diferencias, cubrir huecos de
  tests (los de lógica de la lista de «Calidad y cierre» de `tareas.md`), **actualizar la wiki** (`agents_wiki/front/`
  `arquitectura.md`, `glosario.md`, `ADR.md`, `index.md`, con lo que cada fase dejó anotado en «Qué documentar») con un solo
  subagente que siga `k-wiki` como describe `do-plan-aplicar` (paso «Actualizar la documentación»), y, opcional, un script
  que regenere `vista.revisado` del `spec.json` de ejemplo.
  - Depende de: Fase 5.
  - Comprobación: build, tests, navegador, y repaso del `git diff` de la wiki.

### 2. Crear el skill `do-planificar-siguiente-fase`

Fichero `.claude/skills/do-planificar-siguiente-fase/SKILL.md`, con cabecera:

```yaml
---
name: do-planificar-siguiente-fase
description: <una frase: planifica la siguiente fase de fases.md creando tareas_faseN/ con sus tareas, solo cuando la anterior está implementada>
argument-hint: "[número de fase, opcional]"
disable-model-invocation: true
---
```

Qué hace, en orden:

1. **Localizar y comprobar**: leer `fases.md` de `agents_plans/2026-12-06-front-angular-explorador/` (ruta fija en el skill).
   La fase a planificar es la primera con `Implementada` sin marcar (o la del argumento). Condiciones, si no se cumplen **se
   para y se explica** (no se fuerza):
   - La fase anterior está `Implementada` (la 1 depende de la 0, que lo está).
   - La fase pedida no está ya `Planificada`; si lo está, preguntar con `AskUserQuestion` si se vuelve a planificar
     (sobreescribiendo `tareas_faseN/`) o se cancela; **nunca** sobreescribir sin preguntar.
2. **Leer lo necesario**: `fases.md` entero, `tareas.md` (el apartado de esa fase), el `tareas_faseK/tareas.md` de las fases
   anteriores (en especial su sección «Cómo ha quedado», ver skill 2), el skill `k-wiki` y las páginas de `agents_wiki/front/`
   que afecten a la fase (arquitectura, ADR, `dialogo/`, `sistema-diseno/`).
3. **Analizar el código tal como ha quedado** con subagentes `Explore` (`model: "sonnet"`, solo lectura; uno por cuestión
   independiente): API real de los componentes ya hechos (inputs/outputs, selectores, nombres de ficheros), convenciones
   (BEM, `data-ask`, imports permitidos entre `shared`/`core`/`features`), tests existentes. Deben devolver ficheros y
   líneas.
4. **Preguntar las dudas** que `fases.md` asigna a esa fase, y cualquier decisión nueva que surja, con `AskUserQuestion`,
   respuesta recomendada la primera, sin suponer nada (misma regla que `/do-plan`).
5. **Escribir `tareas_faseN/`** (junto a `fases.md`, en `agents_plans/2026-12-06-front-angular-explorador/tareas_faseN/`):
   - `tareas.md`, con cabecera YAML (`description`) y: objetivo de la fase, decisiones tomadas en la sesión, lista de tareas
     con check (`- [ ] 01 · nombre → 01-nombre.md · depende de: — · grupo: A`), el **orden** y qué tareas pueden ir en paralelo
     (mismo grupo = paralelo; los grupos se ejecutan en orden), los comandos de comprobación de la fase, si la fase requiere
     comparación en navegador (3, 4, 5, 6) y una sección vacía **«Cómo ha quedado»** (la rellena el otro skill) y otra
     **«Qué documentar en la wiki»** (la rellena el otro skill).
   - Un `NN-nombre.md` por tarea, con cabecera YAML (`description`) y: **objetivo**, **ficheros a crear o modificar** (rutas
     exactas), **contrato** (inputs/outputs/selector/servicios que expone o consume, apoyándose en el código real),
     **referencia del prototipo** (ficheros y líneas), **criterios de aceptación** comprobables, **tests esperados**
     (`.spec.ts` y lógica pura) y **fuera de alcance de la tarea**. Debe poder ejecutarse leyendo solo ese fichero y
     las reglas generales de la fase.
   - Tamaño de tarea: lo que cabe en un subagente (un componente o un grupo de componentes muy ligados).
6. **Marcar `Planificada`** en `fases.md` (`- [x] Planificada`) y decir la ruta. **No implementa nada** ni toca código, wiki
   ni los planes anteriores. Terminar sugiriendo `/do-implementar-fase`.

Los skills de proyecto escriben solo en `agents_plans/.../` (`fases.md` para el check y `tareas_faseN/`).

### 3. Crear el skill `do-implementar-fase`

Fichero `.claude/skills/do-implementar-fase/SKILL.md`, cabecera con `argument-hint: "[número de fase, opcional]"` y
`disable-model-invocation: true`. Qué hace:

1. **Elegir y comprobar**: la fase es la del argumento o la primera `Planificada` y no `Implementada`. Se para si no está
   `Planificada` (decir que primero se lance `/do-planificar-siguiente-fase`) o si la anterior no está `Implementada`.
2. **Leer**: `fases.md`, `tareas_faseN/tareas.md`, todos los `NN-nombre.md`, el skill `k-wiki` y la arquitectura del
   front. Comprobar que el código base compila (`ng build`) antes de empezar; si no, parar.
3. **Bucle, máximo 3 vueltas.** En cada vuelta, por este orden (cada paso, con subagentes, que no ven esta conversación, así
   que el prompt lleva todo lo que necesitan: ruta de la tarea, reglas del front, qué no tocar, y, desde la vuelta 2, la lista
   de fallos de la anterior):
   1. **Implementar**: un subagente `general-purpose` por tarea, lanzando en paralelo las del mismo grupo y respetando el
      orden de los grupos de `tareas.md`. Cada uno solo toca los ficheros de su tarea, sigue las convenciones de la wiki, no
      hace commits y no escribe tests (de eso se ocupa el paso 3). En la vuelta 2 o 3 solo se relanzan las tareas con fallos.
   2. **Verificar**: un subagente `general-purpose` **de solo lectura** (se le dice que no modifique nada) comprueba, tarea
      por tarea, los criterios de aceptación y las reglas de arquitectura (carpetas, imports permitidos entre
      `shared`/`core`/`features`, clases BEM `c-*`, `mlt-*`, nada de `innerHTML` ni HTML vanilla en páginas y diálogos,
      sin `MatDialog` fuera de su servicio...). Devuelve OK/KO por tarea con ficheros y líneas. **Si hay KO se pasa
      directamente a la vuelta siguiente** (no se gastan tests en código que se va a cambiar).
   3. **Tests**: un subagente `general-purpose` escribe los `.spec.ts` y tests de lógica que pide cada tarea (mínimo «se
      crea» con `setInput` en cada componente). Nunca se borran ni se debilitan tests para que pasen.
   4. **Ejecutar**: un subagente `general-purpose` lanza `cd front && npx ng build --configuration development` y
      `npx ng test --watch=false` y devuelve un resumen de los fallos (mensaje, fichero, línea). En las fases con navegador
      (3, 4, 5 y 6) además levanta `npx ng serve` en segundo plano, abre la app con las herramientas de navegador
      disponibles (skills `anthropic-skills:chrome-browser` o `anthropic-skills:built-in-browser`), compara cada vista
      afectada con `human-spec/prototipos/A-explorador.html` y sus capturas `prototipos/capturas/A-explorador_*.png`, y
      apaga el servidor. Si no hay herramientas de navegador, lo dice (no lo da por bueno).
   5. Si hay **cualquier** fallo (build, tests, navegador): vuelta siguiente, solo con esos fallos como entrada para los
      implementadores (el fallo puede estar en el código o en un test mal escrito; se arregla lo que esté mal).
4. **Si tras 3 vueltas sigue fallando**: parar, **no marcar nada**, no commitear, y contar al usuario qué falla, qué se
   probó y qué recomienda.
5. **Si todo pasa**: marcar los checks de cada tarea en `tareas_faseN/tareas.md` y `- [x] Implementada` (y el check del
   resumen) en `fases.md`; rellenar en `tareas_faseN/tareas.md` las secciones **«Cómo ha quedado»** (ficheros y APIs reales
   creados, desvíos respecto a lo planificado y por qué) y **«Qué documentar en la wiki»** (para la Fase 6). **No se toca la
   wiki** salvo que la fase sea la 6.
6. **Commit**: invocar el skill `do-git-commit` con un texto que describa la fase.
7. **Resumen final**: qué se hizo, vueltas necesarias, qué falló por el camino, lo que se haya visto fuera de alcance y
   sugerencia de lanzar `/do-planificar-siguiente-fase`.

### 4. Orden al aplicar este plan

1. Crear `fases.md` (apartado 1), desarrollando cada fase con el detalle de `tareas.md`.
2. Crear los dos `SKILL.md` (apartados 2 y 3).
3. Comprobar que `fases.md` es coherente con `tareas.md` (que no se ha perdido ningún componente de ninguna lista) y que
   `planes.py hojas` muestra bien el proyecto (`fases.md` como hoja).
4. **No planificar ni implementar la Fase 1**: eso lo lanzará el usuario con `/do-planificar-siguiente-fase`.

## Decisiones

(Todas confirmadas por el usuario salvo las marcadas «propuesta mía»)

- **Skills de proyecto** en `.claude/skills/` de este repo, no globales en agent-kit (dependen de este plan y de este front).
- **Manuales** (`disable-model-invocation: true`): los lanza el usuario, uno por fase y paso.
- **`tareas_faseN/`** con `tareas.md` (checklist, orden, paralelismo) + un `NN-nombre.md` por tarea; carpeta junto a `fases.md`.
- **Fases**: 0 marco (hecha) + 1 shared, 2 componentes de features, 3 páginas, 4 diálogos, 5 estilo visual, 6 cierre.
- **Bucle de implementación**: implementar → verificar → tests → ejecutar, máximo **3 vueltas**; si sigue fallando se
  para y se avisa.
- **Navegador**: solo en las fases 3, 4, 5 y 6 (en 1 y 2 basta build + tests).
- **Wiki**: solo se actualiza en la Fase 6; cada fase deja anotado qué documentar.
- **Commits**: `do-implementar-fase` invoca `do-git-commit` al terminar con todo en verde.
- **Dudas de `tareas.md`**: se preguntan en la fase donde importan, no ahora.
- Propuesta mía (confirmada al ver el resumen): si el verificador da KO se salta el paso de tests de esa vuelta.
- Propuesta mía: el verificador es `general-purpose` instruido de solo lectura (el tipo `Explore` está pensado para buscar,
  no para auditar).
- Propuesta mía: dos checks por fase (`Planificada`, `Implementada`) para que cada skill sepa en qué punto está.
- Propuesta mía: `texto-enlazado`/`ref` en Fase 1 y el popover en Fase 2; el robot y `dialogo-peticion` en Fase 4; helper
  de enlaces y rutas en Fase 3.
- Ninguna es candidata a ADR del proyecto (son del proceso de trabajo, no del front).

## Documentación

Nada. Los skills y `fases.md` no cambian cómo es el front. La wiki se actualiza en la Fase 6 (ver `fases.md`).

## Dudas pendientes

Las 4 de `tareas.md` siguen pendientes y quedan asignadas a la fase en que se preguntan (nombres de feature y ubicación de
`referencia` → Fase 1/2; marcas de `vista.revisado` → Fase 2; «Enviar» del robot → Fase 2/4; botón propio ADR-04 → Fase 5).
Ninguna bloquea este plan.

## Descartado

- Skills globales en agent-kit: son específicos de este proyecto.
- Un solo `tareas.md` por fase sin ficheros por tarea: cada subagente cargaría todo el fichero.
- Sin límite de vueltas o con 5: riesgo de bucles largos y gasto de tokens (se eligieron 3).
- Navegador en todas las fases: sin vistas reales en las fases 1 y 2 sería caro y poco útil.
- Actualizar la wiki en cada fase: más reescrituras; se hace una vez con el código estable.
- Resolver ahora las 4 dudas de `tareas.md`: se verán mejor con el código de la fase delante.
- Planificar todas las fases a la vez: es justo lo que se quiere evitar.

## Fuera de alcance

- Planificar o implementar cualquier fase (también la Fase 1): lo lanza el usuario después.
- Cambiar `tareas.md` o cualquier plan anterior (quedan como están, aunque se desfasen).
- Tocar el código de `/human-markdown/front`, la wiki o el skill `do-plan`/`do-plan-aplicar`.
- Crear el back NestJS o el endpoint `POST /api/Peticion`.
- Un skill para planificar e implementar de una vez, o para encadenar fases automáticamente.
