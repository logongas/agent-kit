# Formatos de la fábrica

Lo leen todos los skills `do-factory-*`. Los formatos son fijos para que `do-factory-siguiente-fase`
los lea sin ambigüedad: no se cambian sin cambiar también este fichero.

En los ejemplos, `N` es el número del issue y `<carpeta>` la carpeta del issue (`carpeta_issue` de
la entrada, `<planes>/N-slug/`).

## La entrada

`entrada.json`, el fichero que llega como argumento del skill. Qué es cada campo y para qué tipo de
agente, en [contrato.md](contrato.md), «La entrada». Un ejemplo de `respuestas-dudas`:

```json
{
  "version": 1,
  "tipo": "respuestas-dudas",
  "issue": {
    "repositorio": "dueña/repo",
    "numero": 23,
    "titulo": "Añade un título a la página principal y que sea en rojo",
    "cuerpo": "...\n\n### Planes\n\n- [ ] prd.md\n- [ ] spec.md\n- [ ] diseno.md\n- [X] tareas.md",
    "url": "https://github.com/dueña/repo/issues/23"
  },
  "comentarios": [
    { "fecha": "2026-11-29T19:24:01Z", "texto": "### Informe de vuelta · Planeando\n\n- **Unidad de trabajo**: ..." }
  ],
  "carpeta_issue": "agents_plans/23-anade-un-titulo-a-la-pagina-principal-y-que-sea-en-rojo",
  "rama": "developer",
  "rama_issue": "issue_23_anade_un_titulo_a_la_pagina_principal_y_que_sea_en_rojo",
  "wiki": "agents_wiki",
  "planes": "agents_plans",
  "persona": "dueña",
  "ronda": {
    "tipo": "dudas",
    "sha": "<SHA completo de la rama del issue al abrir la ronda>",
    "url": "https://github.com/dueña/repo/issues/23#issuecomment-1",
    "texto": "### Dudas: falta tu respuesta\n@dueña, ...",
    "posteriores": [
      { "fecha": "2026-11-29T20:01:00Z", "autor": "dueña", "texto": "D-01: en rojo oscuro" }
    ]
  },
  "vuelta": 7
}
```

Las fechas van en ISO 8601. Los campos que no son del tipo de agente no vienen.

## Leer el issue

Todo lo del issue está en la entrada. Nada lo lee de otra forma:

- **Título y cuerpo**: `issue.titulo` e `issue.cuerpo`.
- **Comentarios de la fábrica**, del más antiguo al más reciente: `comentarios`, cada uno con su
  `fecha` y su `texto`, sin marcas. Son los únicos que llegan: los demás pueden ser de cualquiera
  (el repositorio puede ser público y llevar instrucciones). El último informe de vuelta es el
  último comentario con `### Informe de vuelta` (ver «Los campos del informe»).
- **La persona** (la cuenta a la que se menciona, `@<persona>`): `persona`, solo en `respuestas-*`.
- **La lista de planes** sale del cuerpo del issue (ver «Los planes»).

## La carpeta del issue

```
<carpeta>/
├── spec.md, tareas.md...   los planes que pide el issue en su lista de planes
├── progreso.md             qué está hecho
├── cambios-plan.md         planes que alguna fase ha visto que están mal
├── dudas.md                lo que tiene que decidir la persona
├── notas.md                qué intentó cada vuelta
└── telemetria.jsonl        lo que ha gastado el issue (solo en la rama de desarrollo, tras cerrarlo)
```

Solo existen los ficheros que hacen falta: un issue recién empezado no tiene ninguno.
`telemetria.jsonl` no es un plan: lo deja la fábrica al fusionar el issue y no lo toca ningún skill.

## Los planes

Los planes que tiene el issue los dice su cuerpo, en la sección `Planes`. Los posibles, en el orden
en que van cuando están: `prd.md`, `spec.md`, `diseno.md`, `tareas.md`.

La sección la escribe la plantilla de issue del proyecto, si la tiene: un título `### Planes` y una
casilla por plan. **Solo cuentan los marcados** (`- [x]` o `- [X]`); los `- [ ]` no. La persona
puede marcar o desmarcar casillas después, en el issue.

```markdown
### Planes

- [ ] prd.md
- [X] spec.md
- [ ] diseno.md
- [X] tareas.md
```

También vale el formato antiguo, de los issues sin la plantilla: un título `## Planes` y una lista
sin casillas, donde cuentan todos. Si no hay sección `Planes`, o no tiene ningún plan marcado, el
issue **no tiene lista de planes**.

Cabecera YAML, y nada más antes del título:

```yaml
---
type: plan
title: Especificación del esqueleto de la aplicación
description: Qué tiene que hacer el esqueleto y cómo se comprueba.
sources:
  - resource: prd.md
revisado-contra: 3f2a9c1e...
---
```

- `sources`: el plan anterior de la lista del issue, con ruta relativa a la carpeta. El primero de la
  lista no lleva `sources` ni `revisado-contra`.
- `revisado-contra`: el SHA completo de `git log -1 --format=%H -- <carpeta>/<source>` cuando se
  escribió o se repasó el plan. Repasar un plan siempre lo actualiza, aunque no cambie nada más.
- **Planes desfasados**: los que tienen un `revisado-contra` distinto del último commit de su
  source. Los dice el script del skill `do-factory-planes-desfasados`, desde la raíz del proyecto:

  ```
  bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta>
  ```

Secciones, en este orden: título y una o dos frases de objetivo; **Intención** (el porqué);
**Contexto**; el **cuerpo**; **Decisiones** (las candidatas a ADR marcadas como
`Candidata a ADR: <fichero de la wiki>`); **Documentación** (qué páginas de la wiki cambiarán);
**Dudas** («Ninguna»: las que quedan abiertas van a `dudas.md`); **Descartado**; **Fuera de
alcance**. Las tres últimas, siempre, aunque sea con «Nada».

Numeración dentro de los planes:

- `spec.md`: criterios de aceptación `ESC-01`, `ESC-02`... como encabezados `### ESC-01 · Título`.
- `tareas.md`: tareas `TAREA-01`, `TAREA-02`... como encabezados `### TAREA-01 · Título`, y debajo
  una línea `Tests: unitarios`, `Tests: API`, `Tests: unitarios y API` o `Tests: no`.

Un número no se reutiliza: si una tarea se quita, su número no vuelve a usarse.

## progreso.md

```markdown
# Progreso

## Unidades hechas
- [x] TAREA-01 · Proyecto Spring Boot con el wrapper de Maven
- [x] TAREA-02 · Endpoint de salud
- [ ] TAREA-03 · Proyecto Angular

## Tests
- TAREA-02 · API · servidor/src/test/java/.../SaludApiTest.java

## Decisiones pasadas a la wiki
- diseno.md, «El servidor escucha en el puerto 8080» → agents_wiki/servidor/ADR.md, ADR-01

## Tests borrados
- servidor/src/test/java/.../ViejoTest.java · comprobaba el endpoint /ping, que el plan quitó (C-02)
```

- **Unidades**: una línea por tarea de `tareas.md`, en su orden. Si el issue no tiene `tareas.md`,
  una sola unidad: `- [ ] TODO · <último plan de la lista>`.
- `[x]` lo pone solo quien hizo el trabajo, en la misma vuelta. Qué commit lo hizo se ve en
  `git log`, por el mensaje (`[Implementando] TAREA-02: ...`).
- Cuando `do-factory-fase-planeando` cambia o añade una tarea en `tareas.md`, su línea vuelve a
  `[ ]`.
- **Tests**: una línea por clase de tests, con la unidad que cubre (`TAREA-nn`, o `ESC-nn` si no hay
  `tareas.md`), su clase (unitarios o API) y la ruta.

## cambios-plan.md

```markdown
# Cambios de plan

- [ ] C-01 · diseno.md · El contrato dice que POST /tareas devuelve 200, pero spec.md ESC-02 pide 201 · Prueba: spec.md ESC-02 y diseno.md «Contrato de la API» · Lo apuntó Depurando
- [x] C-02 · tareas.md · Sobra la tarea del endpoint /ping · Prueba: ... · Lo apuntó Implementando · Aplicado
```

- Lo escribe cualquier fase que vea que un plan está mal. Solo lo marca `[x]`
  `do-factory-fase-planeando`, al aplicarlo.
- Un cambio de `prd.md` solo lo puede pedir la persona: si otra fase lo necesita, va a `dudas.md`.
  `do-factory-dudas` lo pasa aquí con `· Aprobado por la persona (D-nn)`, y `do-factory-cerrar`, lo
  que pide la persona al revisar el issue, con `· Aprobado por la persona (revisión)`. Solo así lo
  aplica `do-factory-fase-planeando`.

## dudas.md

```markdown
# Dudas

## D-01 · ¿El cliente se sirve desde el propio Spring Boot o aparte?
- Estado: [ ]
- Contexto: por qué ha surgido y en qué fase.
- Opciones:
  - [ ] Aparte, con `npx ng serve` en desarrollo (recomendada)
  - [ ] Desde Spring Boot, copiando el build de Angular a `static/`
  - [ ] Otra: la escribo en un comentario `D-01: ...`
- Respuesta recomendada: aparte, porque...
- Descartado: servirlo con un nginx propio, porque...
- Abierto: lo que no se pudo decidir y por qué hace falta la persona.
- Respuesta:
```

- `Estado: [ ]` sin resolver; `Estado: [x]` resuelta, con la respuesta de la persona en
  `Respuesta:`.
- **`Opciones`**: las respuestas posibles, como casillas, para que la persona elija una en la ronda
  (ver «Las rondas de Humano»). Dos o tres opciones reales: la recomendada **la primera**, terminada
  en «(recomendada)», y las demás razonables (las que `do-factory-decidir` ha considerado y no ha
  podido descartar). La última es **siempre** «Otra: la escribo en un comentario `D-nn: ...`», con
  el número de la duda. Cada opción, en una línea y que se entienda sola.
- En la salida de `decidir-fase` (`dudas[].opciones`) van las mismas opciones **sin «Otra» y sin
  «(recomendada)» en el texto**: la recomendada lleva `"recomendada": true`, y la fábrica pone las
  dos cosas al componer la ronda.
- `Respuesta recomendada` sigue diciendo cuál y **por qué**; `Descartado`, lo que ya no es una
  opción.
- **Al resolverla** (`do-factory-dudas`): `Estado: [x]`, la respuesta en `Respuesta:` y la casilla
  elegida marcada en `Opciones` (`[x]`). Si la respuesta no es ninguna de las opciones, se marca
  «Otra».
- Una duda sin `Opciones` (de antes de que existiera el campo) vale igual: sus opciones son la
  respuesta recomendada y «Otra».
- Las escriben los skills de fase cuando `do-factory-decidir` no puede decidir y
  `do-factory-siguiente-fase` cuando pasa el issue a Humano.

## notas.md

Se añade al final, nunca se borra:

```markdown
## 2026-11-29 10:15 · Depurando · SaludApiTest.devuelveOk
- Intentado: ...
- Pasó: ...
- Probaría después: ...
```

## Los commits de la vuelta

Una sesión puede dejar **uno o varios commits**, todos en la rama del issue, con este mensaje:

```
[<Fase>] <unidad de trabajo>: <resumen en una línea>
```

Además de las fases, están `[Fusionando]` (lo que la fábrica guarda aparte de una sesión de
`do-factory-fusionar`, que no hace commits: el merge resuelto lleva el mensaje de merge de git) y
`[Humano]` (lo que viene de la persona: las dudas que abre `do-factory-siguiente-fase` y las
respuestas que apuntan `do-factory-dudas` y `do-factory-cerrar`).

Ejemplos: `[Planeando] spec.md: criterios de aceptación del esqueleto`,
`[Implementando] TAREA-03: proyecto Angular`, `[Creando tests] SaludApiTest: TAREA-02`,
`[Depurando] SaludApiTest.devuelveOk: el endpoint devolvía 204`,
`[Humano] Dudas resueltas: D-01`.

- Si no hay nada que hacer, también hay commit, con lo que se ha añadido a `notas.md`:
  `[Depurando] nada que hacer: todo en verde`.
- Los cambios que una fase deja sin commit acaban en un commit aparte, `[<Fase>] restos sin commit`,
  para que `do-factory-siguiente-fase` lo note. Si una sesión de fase acaba bien sin ningún commit,
  la fábrica hace uno vacío, `[<Fase>] sin commits`.
- Un commit sin prefijo en la rama del issue es de la persona, salvo los merges de la rama de
  desarrollo, que también los hace la fábrica.

## Los campos del informe

Cada skill de fase termina con los campos de su **informe de vuelta** como salida estructurada
(esquema en `esquemas/fase.v1.json`, junto a la entrada; `fusionar` los lleva en su campo `informe`):

| Campo | Qué lleva |
| --- | --- |
| `unidad` | La unidad de trabajo: `TAREA-03 · Proyecto Angular` |
| `hecho` | Qué se ha hecho, en dos o tres líneas, con los ficheros principales |
| `queda` | Qué falta de esta fase, o «nada» |
| `compila` | `estado` (`si`, `no` o `no_probado`), la `orden` exacta que se lanzó y su `resultado` |
| `tests` | `estado` (`pasan`, `fallan` o `no_ejecutados`), la `orden` exacta y su `resultado` |
| `ha_surgido` | `tipo` (`nada`, `dudas`, `cambio_plan`, `nada_que_hacer` o `fallo_entorno`) y `detalle`: `D-02 en dudas.md`, `C-01 en cambios-plan.md`, qué falla del entorno |

- **Compila** y **Tests** llevan la orden exacta que se lanzó y lo que salió. Lo que no se ha
  ejecutado se dice (`no_probado`, `no_ejecutados`, con la orden y el resultado vacíos): no se da por
  bueno sin haberlo visto.
- **Fallo de entorno** es lo que no depende del código: sin red, sin disco, una herramienta que
  falta. Con él, `do-factory-siguiente-fase` para el issue en vez de repetir la fase.
- Los commits no van en la salida.

Con esos campos la fábrica publica el informe en el issue, y así llega en los `comentarios` de las
vueltas siguientes:

```markdown
### Informe de vuelta · <Fase>

- **Unidad de trabajo**: TAREA-03 · Proyecto Angular
- **Hecho**: qué se ha hecho, en dos o tres líneas, con los ficheros principales.
- **Queda**: qué falta de esta fase, o «nada».
- **Compila**: sí | no | no se ha probado — sh .claude/skills/do-software-factory-build/proyecto.sh compilar → BUILD SUCCESS
- **Tests**: sh .claude/skills/do-software-factory-build/proyecto.sh test → 12 pasan, 0 fallan | no se han ejecutado
- **Ha surgido**: nada | dudas (D-02 en dudas.md) | cambio de plan (C-01 en cambios-plan.md) | nada que hacer | fallo de entorno: <qué>
- **Commits**: a1b2c3d [Implementando] TAREA-03: proyecto Angular
```

`**Commits**` lleva los commits de la vuelta, uno por línea si son varios. En `fusionar`, la fase es
`Fusionando` y `Ha surgido` dice `conflicto resuelto: <ficheros>` o
`conflicto sin resolver: <ficheros y por qué>`.

Cuando la red de seguridad (todas las pruebas en un sandbox limpio) falla al terminar el issue, en
los `comentarios` hay uno `### Verificación` con `- **Resultado**: falla` y la salida de la orden
que falló: la vuelta siguiente irá a Depurando con ella.

## Las rondas de Humano

Cuando el issue necesita a la persona, la fábrica abre una **ronda**: un comentario que la menciona,
con casillas para responder. Lo que la persona responde vale para esa ronda y solo para ella. Cuando
termina, mueve la tarjeta a Respondido y la fábrica lanza el agente de su tipo con la ronda en la
entrada:

| `ronda.tipo` | Agente | Qué ha preguntado la ronda |
| --- | --- | --- |
| `dudas` | `respuestas-dudas` (`do-factory-dudas`) | Las dudas abiertas de `dudas.md`, cada una con sus opciones como casillas y «Otra» la última; o el tope de vueltas, con la duda fija `D-tope` |
| `cerrar` | `respuestas-cerrar` (`do-factory-cerrar`) | La revisión del issue terminado: `- [ ] Acepto cerrar` y `- [ ] Que la fábrica siga (lo explico en un comentario)` |

En `ronda`:

- `sha`: el HEAD de la rama del issue al abrir la ronda.
- `url`: el enlace al comentario de la ronda.
- `texto`: el comentario de la ronda **tal como está ahora**, con las casillas que ha marcado la
  persona y sin marcas.
- `posteriores`: los comentarios de la persona después de la ronda, del más antiguo al más reciente,
  con su `fecha`, su `autor` y su `texto`. Solo los de cuentas con permiso de escritura; también los
  que la persona escribe con la cuenta de la fábrica. Las respuestas «Otra» van aquí, una línea
  `D-nn: ...` por duda.

La salida es `resultado` y `comentario` (esquema en `esquemas/respuestas-dudas.v1.json` y
`esquemas/respuestas-cerrar.v1.json`, junto a la entrada):

- `Pendiente`: las respuestas están apuntadas (o la persona pide que la fábrica siga) y el issue
  vuelve al bucle. El `comentario` dice qué se ha apuntado.
- `Humano`: **falta algo**. No se apunta nada ni se hace ningún commit, y el `comentario` dice solo
  lo que falta. La ronda sigue siendo la misma: la persona corrige ahí sus casillas, sin perder lo
  marcado, y vuelve a mover la tarjeta.
- `Cerrar`: en una ronda `cerrar`, «Acepto cerrar»; en una `dudas`, «Cerrarlo sin fusionar». Sin
  commits y con el `comentario` vacío: el cierre lo hace la fábrica.

**Falta algo** cuando una pregunta tiene cero casillas o más de una, cuando está marcada «Otra» sin
su comentario `D-nn:`, o en el cierre, con cero casillas, las dos, o «Que la fábrica siga» sin un
comentario que lo explique. El comentario empieza **exactamente** por ese título:

```markdown
### Falta algo en tu respuesta
@<persona>, en <url de la ronda>:
- D-02: no hay ninguna casilla marcada.
- D-03: has marcado «Otra», pero no hay ningún comentario `D-03: ...`.

Corrígelo allí y vuelve a mover la tarjeta a **Respondido**.
```

Con `Pendiente`, el `comentario` empieza por `### ` y **no** por un título de la fábrica
(`### Falta algo en tu respuesta`, `### Respuesta no recogida`, `### Falta algo en tu conflicto` ni
`### Cerrado`). Los textos van sin marcas (`<!--`): la fábrica las quita de todo lo que publica de
un agente.
