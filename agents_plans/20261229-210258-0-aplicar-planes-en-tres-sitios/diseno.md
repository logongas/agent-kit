---
description: Diseño para que /do-plan-aplicar aplique un plan en local, en agent-sandbox o en agent-cloud con el mismo principio y el mismo final - elegir el sitio, reparar los tests al acabar con do-test-reparar y guardar el gasto de IA en el .aplicado.json del plan.
---

# Aplicar un plan en local, en el sandbox o en la nube

Que `/do-plan-aplicar` deje elegir dónde se aplica un plan y que, se aplique
donde se aplique, el final sea el mismo: los tests pasados (y reparados si hace
falta) y el gasto de IA en el `.aplicado.json`, junto al plan.

## Intención

Hoy hay tres formas de aplicar un plan y cada una es un mundo: se lanza de forma
distinta, acaba de forma distinta y deja la información en un sitio distinto.

- **Local**: un skill. No guarda tokens, solo tiempos.
- **Sandbox** (`agent-sandbox.sh`): una orden con una carpeta de resultados que
  hay que indicar. Guarda mucho más de lo que se usa.
- **Cloud** (`agent-cloud.sh`): crea su propio issue, aunque ya se esté en la
  rama de otro, y deja el gasto en un comentario.

Lo que se quiere al acabar:

- **Un solo hábito**: `/do-plan-aplicar`, y ahí se elige el sitio.
- **Un solo lugar donde mirar**: el `.aplicado.json`, siempre junto al plan.
- **Un trabajo, un issue**: si ya se está en la rama de uno, se usa ese.
- **Que al acabar un plan los tests funcionen**, reparando el código o los tests.
- **Menos código**: se guarda solo la telemetría de uso de la IA (por modelo y
  totales) y si pasan los tests. El resto de lo que genera agent-sandbox se
  elimina.

No se busca un registro para analizar: el gasto es para verlo y poco más.

## Contexto

Averiguado leyendo el código, la wiki e internet. No se ha ejecutado nada en una
VM ni en GitHub Actions.

### Cómo está hoy

- **La unificación ya estaba prevista**: el plan
  `agents_plans/20261223-104636-0-agent-cloud/tareas.md` la anuncia y la deja
  para otro plan.
- **`.aplicado.json`**: lista de `sesiones` (`inicio`, `fin`, `duracion`) y
  `duracion` total. Lo escribe `skills/global/do-plan/planes.py` con
  `sesion-inicio` y `sesion-fin`. Nada analiza esos datos: solo se mira si existe
  (para no volver a proponer el plan) y, si se pide de nuevo, cuándo acabó y
  cuánto tardó.
- **Tests**: `/do-plan-aplicar` no pasa ninguno por sí mismo, depende de lo que
  digan las tareas. Cloud pasa siempre `build`, `test-offline-fast`, `start` y
  `test-online-slow` en una máquina limpia, después de subir los commits
  (`.github/workflows/agent-cloud-ejecutar.yml`, job `comprobar`).
- **Gasto**: sandbox lo deja en `result.json` (`models`, `tokens`, `cost_usd`) y
  cloud en `gasto.json` (`modelUsage`, `total_cost_usd`). Los dos salen de los
  mismos datos de Claude; `models_from_usage`, en
  `agent-sandbox/lib/agent_sandbox/result.py`, ya traduce de uno a otro. Cuidado:
  `duration_ms` es la del agente en cloud y la de toda la ejecución en sandbox.
- **Cloud desde la rama principal** sube hoy los commits directamente a ella, y
  por eso cierra su issue al acabar bien.
- **agent-kit no tiene `justfile`.**

### Límites que condicionan el diseño

- **La herramienta Bash de Claude corta a los 10 minutos** en primer plano, y hay
  planes que han durado más de 8 horas. La sesión que lanza no puede esperar.
- **El progreso del sandbox y sus preguntas necesitan una terminal**, que la
  herramienta Bash no da. Hay que abrir una ventana, como ya hace
  `agent-progress/lib/ventana.py`.
- **Cerrar esa ventana a medias deja la ejecución huérfana**, porque
  agent-sandbox no trata SIGHUP (`agents_wiki/agent-sandbox/ADR.md`).
- **agent-progress lee ficheros locales.** Con el sandbox debería funcionar en la
  máquina real, porque el proyecto está montado en vivo (sin probar). Con cloud no
  puede: los checks no llegan a la rama hasta el final.
- **El mismo skill se ejecuta dentro** de la VM y de la nube: ahí no puede volver
  a preguntar el sitio ni ofrecer agent-progress. Cloud ya le dice al agente que no
  pregunte (`agent-cloud/lib/ejecutar-agente.sh`); sandbox no.
- **Tokens en local**: se pueden sacar de los `.jsonl` de `~/.claude/projects`
  (`claude_metrics.py` no depende de la VM), pero sin coste hasta que se cierra la
  sesión, por debajo del consumo real y mezclados con lo demás que se haya hecho
  en ella si no se corta por hora.
- **El resultado de `agent-sandbox.sh exec`** lo lee
  `git-manager/tests/e2e.sh` (el campo `command_exit_code`): no se puede romper.

### Qué hace la gente

- Las herramientas parecidas (Claude Code, Codex, Cursor, Copilot) eligen el sitio
  al lanzar, y lo que vuelve de la nube es una rama de git. Para ir a la nube, lo
  fiable es tenerlo todo commiteado y subido.
- No se han encontrado casos sólidos de desarrolladores solos que tomen decisiones
  con un registro detallado de ejecuciones.
- Es habitual pasar los tests de lo tocado en cada tarea, los rápidos en cada fase
  y todos al final.

## Diseño

### 1. Lanzar

`/do-plan-aplicar` hace, en este orden:

1. **Elegir el plan**, como ahora.
2. **Preguntar el sitio**: local, sandbox o cloud. Los que no se puedan usar se
   enseñan con el motivo (sandbox fuera de Linux x86_64 o sin preparar; cloud en
   GitLab o sin instalar en el proyecto).
3. **Modelo**:
   - Local: como ahora, si no es Sonnet se pregunta si se sigue.
   - Sandbox y cloud: no se pregunta. Es Sonnet, salvo que se haya indicado otro
     al lanzar `/do-plan-aplicar`.
4. **agent-progress**, solo en local y sandbox: se pregunta si se abre, en la
   máquina real.

El sitio se pregunta antes que el modelo porque el de la sesión que lanza da igual
si el plan se aplica fuera. Solo se pregunta el sitio cuando lo lanza una persona:
ni dentro de la VM o de la nube, ni cuando lo lanza otro skill
(`do-test-e2e-reparar-todos`).

| | Local | Sandbox | Cloud |
|---|---|---|---|
| Dónde trabaja | En la sesión actual | En una VM, en una ventana nueva | En GitHub Actions |
| La sesión que lanza | Aplica el plan | Termina, diciendo dónde mirar | Termina, dando la URL del issue |
| Preguntas del agente | En la sesión | En la ventana | No hay: decide él |
| Progreso | agent-progress | agent-progress | Comentario del issue, en vivo |
| Cambios | Sin commitear en tu carpeta | Sin commitear en tu carpeta | Commits en la rama del issue |

**Sandbox**: el agente trabaja solo (`run` con prompt, no `--terminal`). La ventana
enseña lo que va haciendo y no se cierra al acabar sin que se vea el final. Sin
entorno gráfico, el skill escribe la orden para lanzarla a mano.

### 2. Cloud: un trabajo, un issue

- **Todo commiteado y subido.** Si lo único pendiente es el plan, el skill ofrece
  commitearlo y subirlo; si se dice que no, o si hay más cambios pendientes, para y
  lo dice.
- **En la rama de un issue**: usa ese issue y esa rama.
- **En la rama principal**: crea el issue y su rama, y trabaja en ella. No se sube
  nada a la rama principal.
- **Nunca cierra el issue**, tampoco el que ha creado. Se revisa y se cierra con
  `/do-git-issue-close`, que lleva el trabajo a la rama principal.
- El formulario de la web sigue valiendo: el issue que crea es el del trabajo.

### 3. Tests al acabar

| Momento | Qué se pasa |
|---|---|
| Cada tarea | Los tests de lo que toca |
| Cada fase | `just build` y `just test-offline-fast` |
| Al acabar el plan | `do-test-reparar`: además, `just test-online-slow` |

- **Un plan queda aplicado cuando acaban bien sus tareas.** Que pasen los tests es
  un dato aparte.
- **Un plan no deja nada roto a propósito.** Si un cambio obliga a romper algo a
  medias, romperlo y arreglarlo van en el mismo plan, en fases distintas.
- **Cuándo se pasan**: al acabar el plan se mira qué ficheros han cambiado. Si solo
  son `.md`, no se pasan tests; con cualquier otro, sí. No lo decide la IA.
- **Siempre con `just`.** Si no hay `justfile`, se avisa al empezar sin impedir que
  se aplique, y al final queda «sin comprobar». `/do-plan` pone como primera tarea
  crear el `justfile` en un plan de código de un proyecto que no lo tiene.
- Cloud vuelve a comprobarlo todo en su máquina limpia después de reparar, y ese es
  el resultado de los tests que se guarda.

### 4. `do-test-reparar`

Skill nuevo y genérico. Se lanza como un prompt nuevo al acabar el plan, siempre y
en los tres sitios, o suelto cuando se quiera. Primera versión sencilla:

1. Pasa `build`, `test-offline-fast` y `test-online-slow`. Si todo va bien, acaba.
2. Hace **una sola pasada** por lo que falla, decidiendo en cada caso por la
   intención de los cambios (el plan recién aplicado, `git diff`):

   | Qué ha pasado | Qué hace |
   |---|---|
   | Se ha roto algo que debía seguir igual | Arregla el código |
   | El comportamiento cambió a propósito | Actualiza el test |
   | El test es demasiado estricto | Lo relaja, sin dejar de comprobar lo importante |
   | El test es tautológico (copia el código) | Lo reescribe para que compruebe el comportamiento |
   | El test no aporta nada | **Propone** borrarlo; no lo borra |
   | No está claro | No toca nada y lo cuenta |

3. Para cada e2e que falla usa `/do-test-e2e-reparar`. Los demás los repara él. De
   momento no comparten nada más.
4. Los cambios en los tests los revisa otro agente con el skill `do-test-revisar`.
5. Vuelve a pasarlo todo. Si algo sigue fallando, para y lo cuenta.

Al final dice qué tests ha relajado o reescrito, cuáles propone borrar y por qué.

### 5. `do-test-revisar`

Skill nuevo. Revisa los tests que ha cambiado `do-test-reparar` y comprueba que
siguen verificando lo importante: que no se ha relajado un test que había
encontrado un error de verdad.

### 6. La información: solo el `.aplicado.json`

Es el único resumen, en los tres sitios. Cada elemento de `sesiones` es una
ejecución: una al aplicar y otra al reparar. Forma orientativa, con cifras
inventadas:

```json
{
  "sesiones": [
    {
      "tipo": "aplicar",
      "sitio": "sandbox",
      "inicio": "2026-12-29T18:00:00+01:00",
      "fin": "2026-12-29T18:42:00+01:00",
      "duracion": 2520,
      "modelos": {
        "sonnet": {
          "entrada": 12000,
          "salida": 45000,
          "cache_leida": 2900000,
          "cache_escrita": 150000,
          "coste": 2.1
        }
      },
      "total": { "tokens": 3107000, "coste": 2.1 }
    },
    { "tipo": "reparar", "sitio": "sandbox", "tests": "pasan" }
  ],
  "duracion": 2520
}
```

- **Local**: tokens aproximados, marcados como tales, y sin coste.
- Un dato que no se sabe se deja a `null`, nunca a 0.
- Los `.aplicado.json` que ya existen siguen valiendo.
- **Local y sandbox**: los cambios están sin commitear, así que el JSON entra en el
  commit de la persona.
- **Cloud**: los datos llegan después de subir los cambios, así que hace falta un
  commit más con el JSON. No ensucia: `/do-git-issue-close` junta los de la rama en
  uno.
- En cloud desaparece el comentario final con el gasto. Se mantiene el del
  progreso, que es la única forma de seguirlo.

### 7. Lo que se elimina de agent-sandbox

- La conversación (`transcript.jsonl`), el parche (`changes.patch`) y los datos en
  bruto (`native/`), con el código y los tests que solo sirven para eso.
- **Se queda** lo que hace falta para funcionar: el estado, el código de salida, el
  mensaje de error, las preguntas del agente y la telemetría por modelo.
- `run --terminal` se mantiene, enseñando solo el gasto al salir.

Se acepta lo que se pierde: si algo falla no se podrá ver qué hizo el agente (en
cloud ya es así), y los cambios se ven con `git diff`, mezclados con lo que hubiera
sin commitear.

### 8. `justfile` de agent-kit

El kit no lo tiene y lo necesita para que sus propios planes pasen los tests. Se
crea siguiendo el skill `k-just`.

## Decisiones

- **El sitio se elige en `/do-plan-aplicar`**, para tener un solo hábito.
  Candidata a ADR; no hay página de este tema en la wiki, así que el plan de tareas
  dirá dónde va.
- **En el sandbox el agente trabaja solo**, para que acabe, dé las métricas y borre
  la VM sin tener que salir a mano. Candidata a ADR, con la anterior.
- **Cloud usa el issue de la rama y, desde la principal, crea issue y rama.** Un
  trabajo, un issue. Cambia que solo se entre por un issue nuevo etiquetado.
  Candidata a ADR: `agents_wiki/agent-cloud/ADR.md`.
- **Cloud nunca cierra el issue.** Con rama propia, cerrarlo diría «hecho» sin que
  el cambio esté en la principal. Candidata a ADR: `agents_wiki/agent-cloud/ADR.md`.
- **Cloud exige todo commiteado y subido**: el agente solo ve lo que hay en GitHub.
- **Aplicar y reparar son dos pasos.** Un plan terminado no se puede volver a
  lanzar, así que la reparación es un prompt nuevo y genérico. Candidata a ADR, con
  las primeras.
- **Se pueden reparar los tests, no solo el código**, porque a veces son demasiado
  estrictos o tautológicos, sobre todo los e2e. Borrarlos solo se propone.
- **La reparación se lanza siempre, también en local.**
- **Todo el resumen va al `.aplicado.json`** en los tres sitios: es lo más sencillo
  y siempre está junto al plan. Revisa la decisión del plan
  `20261210-234637-0-planes-aplicados` de guardar solo tiempos. Candidata a ADR, con
  las primeras.
- **Solo se guarda la telemetría de uso de la IA y si pasan los tests**, y se borra
  el código de lo demás. Cambia el contrato de agent-sandbox. Candidata a ADR:
  `agents_wiki/agent-sandbox/ADR.md`.
- **Siempre `just`** para compilar y probar.

## Dudas pendientes

Son de cómo hacerlo, para resolver mirando el código al escribir el plan de tareas:

- **Cómo arranca cloud desde un issue que ya existe.** Hoy arranca al etiquetar un
  issue cuyo cuerpo lleva la petición, y el del trabajo no tiene ese formato. Hay
  que ver también cómo queda el formulario de la web, que ahora pide la rama.
- **Quién crea la rama desde la principal**: si se reutiliza `/do-git-issue-create`,
  que además deja el worktree en tu máquina, y cómo se cierra con
  `/do-git-issue-close` un issue lanzado desde la web, que no lo tiene.
- **Ramas que no son ni la principal ni la de un issue**: qué hace cloud.
- **La reparación en sandbox y cloud**: si va en la misma VM o máquina que el plan,
  y cómo evitar que en cloud se pierda lo aplicado si se pasa de las 6 horas.
- **Quién escribe la telemetría en el JSON** en cada sitio, porque el gasto se sabe
  cuando el agente ya ha acabado.
- **Pedir una sola fase** (`tareas-001.md`): hoy el skill no aclara si el plan
  entero queda como aplicado con fases pendientes.
- **`do-test-e2e-reparar-todos`** aplica un plan: hay que evitar que al acabar se
  lance otra reparación en bucle, y ver si sigue teniendo sentido.
- **Cloud con un plan que solo toca `.md`**: hoy la comprobación se pasa siempre.
- **`do-programar`** deduce las órdenes de compilar y probar, en contra de `k-just`.
  Hay que ver si se corrige aquí.

## Descartado

- **Un registro de todas las ejecuciones o un panel**: mucho mantenimiento para
  datos que nadie usaría.
- **Repetir el resumen en un comentario del issue**: dos sitios para lo mismo.
- **Guardar la conversación, el parche y los logs** del sandbox: no se usan.
- **Aplicar planes en el sandbox de forma interactiva**: habría que salir a mano
  para tener las métricas.
- **Que cloud lleve la rama a la principal y cierre el issue**: entraría código sin
  revisar.
- **Un issue aparte por cada ejecución de cloud**, enlazado o no: dos issues para un
  mismo trabajo.
- **Que el plan solo quede aplicado si pasan los tests**: habría que relanzar un
  plan sin nada pendiente.
- **Planes que declaran que dejan e2e rotos**: se resuelve con fases en el mismo
  plan.
- **Impedir que se aplique un plan sin `justfile`**: dejaría fuera los planes que no
  tocan código.
- **Que `do-test-reparar` y `/do-test-e2e-reparar` compartan piezas desde el
  principio**: se verá con el uso.

## Fuera de alcance

- **OpenCode** al aplicar planes: queda pendiente.
- **Los vídeos, el informe de los e2e y la web de GitHub Pages** de cloud: otro plan.
- **Limpiar los tests tautológicos que pasan siempre**: `do-test-reparar` solo ve
  los que fallan.
- **Mejorar `do-test-reparar`** más allá de la primera versión.
