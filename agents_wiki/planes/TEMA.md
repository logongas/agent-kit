---
description: Cómo se aplica un plan con /do-plan-aplicar (en local, en el sandbox o en cloud, cómo se elige y en qué se diferencian, el camino entero del sandbox con sandbox.py y el de cloud con agent-cloud.sh, AGENT_KIT_SITIO, sesiones, fases, aplicar una sola fase y cuándo queda aplicado), qué tests se pasan en cada tarea, en cada fase y al acabar el plan, qué hace la reparación (do-test-reparar y do-test-revisar), cuántas vueltas da, cuándo se para y cómo deshace un arreglo, el formato completo del .aplicado.json (tipo, sitio, gasto por modelo, tests) y quién rellena cada campo en cada sitio, las órdenes de planes.py, cómo se calculan los tokens en local y por qué son aproximados, la regla de solo-md y cómo se prueba.
---

# Aplicar un plan

- [Decisiones](ADR.md): por qué todo el resumen de un plan va a su `.aplicado.json`, por qué que esté aplicado lo
  comprueba `planes.py`, por qué aplicar y reparar son dos pasos, por qué se repara en 3 vueltas como mucho, por qué se
  reparan los tests y no solo el código, por qué el sitio se elige en `/do-plan-aplicar`, por qué en el sandbox el agente
  trabaja solo y por qué pensar y planificar son dos skills.

Un plan se escribe con `/do-plan` y se aplica con `/do-plan-aplicar`: un agente hace sus tareas, una a una, y las marca
en el propio fichero. Al acabar el plan, otro agente pasa todos los tests y repara lo que falle. Lo que ha
costado queda en un JSON junto al plan. Antes, si aún no se sabe qué hacer, `/do-pensar` ayuda a encontrarlo y da el prompt
para `/do-plan` ([ADR-07](ADR.md)). Qué es un plan, una parte y un anexo, en
[`/skills/global/do-plan/SKILL.md`](/skills/global/do-plan/SKILL.md); los pasos de aplicarlo, en
[`/skills/global/do-plan-aplicar/SKILL.md`](/skills/global/do-plan-aplicar/SKILL.md).

El código está en `/skills/global/`. El Python solo usa la biblioteca estándar:

| Fichero | Qué hace |
|---|---|
| `do-plan/planes.py` | Busca los planes y su cadena, y escribe el `.aplicado.json`. Su docstring es la referencia de las órdenes |
| `do-plan/tokens.py` | Calcula los tokens de una sesión en local. Lo carga `planes.py` |
| `do-plan-aplicar/sandbox.py` | Aplica un plan en agent-sandbox: comprueba si se puede, abre la ventana y guarda el gasto. Corre en el ordenador, no en la VM. Su docstring es la referencia de las órdenes |
| `do-test-reparar/copias.sh` | Guarda cómo está el repositorio al empezar cada vuelta de la reparación y antes de cada e2e, para poder deshacer un arreglo |

## Dónde se aplica

`/do-plan-aplicar` pregunta el sitio ([ADR-05](ADR.md)). Solo ofrece los que se pueden usar, y si solo se puede local, no
pregunta. Tampoco pregunta si el sitio se dice al lanzarlo («aplica el plan en el sandbox»), ni si lo lanza otro agente:
entonces es local.

| | Local | Sandbox | Cloud |
|---|---|---|---|
| Dónde trabaja el agente | En la sesión actual | En una VM de agent-sandbox, sobre la misma carpeta | En GitHub Actions, en la rama de un issue |
| La sesión que lo lanza | Aplica el plan | Termina en cuanto se abre la ventana | Termina en cuanto da la URL del issue |
| Modelo | El de la sesión. Si no es Sonnet, se pregunta | Sonnet, salvo que se diga otro al lanzar | Igual que en el sandbox |
| Preguntas del agente | En la sesión | En la ventana | No hay: decide él y lo cuenta |
| Progreso | agent-progress | agent-progress | Un comentario del issue |
| La reparación | Un subagente | Un segundo prompt en la misma VM | Un segundo agente en la misma máquina |
| Los cambios | Sin commitear en la carpeta | Sin commitear en la carpeta | Commits en la rama del issue, en `origin` |
| Gasto | Tokens aproximados, sin coste | Tokens y coste, los que da Claude | Tokens y coste, los que da el agente |
| Cuándo se puede | Siempre | Si `sandbox.py comprobar` dice que sí: Linux x86_64, con agent-sandbox instalado y preparado | Si `agent-cloud.sh --check` dice que sí: proyecto de GitHub con agent-cloud instalado, y en la rama principal o en la de un issue |

Los sitios que no se pueden usar no son opciones: la pregunta los nombra, con el motivo.

Antes de elegir el sitio se mira, en el ordenador, si el plan se puede aplicar: que no tenga ningún ❌, si ya está aplicado y
si le quedan dudas pendientes. Lo que se contesta se le pasa al agente del sandbox o de cloud, que no ve esa conversación.

## Aplicar en el sandbox

```
/do-plan-aplicar ──► sandbox.py lanzar ──► ventana nueva: sandbox.py ejecutar
                                              │
                                              ├─► agent-sandbox.sh run   (una VM)
                                              │     1. /do-plan-aplicar <plan o fase>
                                              │     2. /do-test-reparar <plan>       (--then-prompt)
                                              │
                                              └─► gasto de result.json ──► planes.py sesion-datos
```

1. **`lanzar`** abre la ventana con `ventana.abrir_orden`, de
   [agent-progress](/agents_wiki/agent-progress/arquitectura.md), y vuelve en unos segundos: un plan puede durar horas y la
   herramienta Bash de Claude corta a los 10 minutos. Sin entorno gráfico no lanza nada: escribe la orden para hacerlo a mano
   en una terminal y sale con 1.
2. **`ejecutar`** lanza `agent-sandbox.sh run` con los dos prompts y una carpeta de resultados temporal
   (`/tmp/do-plan-aplicar-*`). `--nota` añade al primero las respuestas que ya se han dado. El segundo prompt solo se lanza
   si el primero acaba bien
   ([`--then-prompt`](/agents_wiki/agent-sandbox/contrato.md#run---then-prompt)). Si el plan no ha quedado aplicado (le quedan
   fases, por ejemplo), `/do-test-reparar` acaba sin abrir sesión.
3. **Dentro de la VM** corre otra vez el mismo skill: la persona lo lanza una vez, pero la primera llamada elige y lanza, y
   la segunda aplica. El agente ve `AGENT_KIT_SITIO=sandbox`, que pone agent-sandbox. Con ella, `/do-plan-aplicar` no
   pregunta el sitio ni el modelo, no ofrece agent-progress y no lanza la reparación; lo demás lo hace igual que en local,
   también abrir y cerrar su sesión. `planes.py` escribe ese `sitio`. Lo que no tiene que preguntar ni lanzar se lo repite
   `ejecutar` en el prompt (`AVISO`), porque con la variable sola el agente llegó a ofrecer agent-progress desde la VM y a
   reparar los tests, que se repararon dos veces.
4. **Al acabar**, `ejecutar` guarda el gasto, enseña cómo ha quedado el plan, los tests y el gasto, y espera un Intro para que
   la ventana no se cierre sin verlo.

**A qué sesión va cada gasto.** El agente no sabe lo que gasta: se sabe cuando ya ha acabado. `ejecutar` cuenta las sesiones
del plan antes de lanzarlo, y las que hay de más al acabar son las de esta ejecución. El gasto del primer prompt va a la de
`aplicar` y el del segundo, a la de `reparar`. Si no hay una sesión nueva de ese tipo (Claude no llegó a empezar, con el login
caducado por ejemplo), no se guarda, para no pisar el de una sesión anterior.

**Si se corta:**

- **Cerrar la ventana es parar.** El sistema solo avisa con SIGHUP a `sandbox.py`, que se lo pasa a agent-sandbox (y también
  un SIGTERM), espera a que recoja y borre la VM, y guarda lo que haya. El Ctrl+C no lo pasa, porque llega a los dos.
- **Si la sesión del agente se queda abierta, la cierra `sandbox.py`**: la de `aplicar`, en el temporal, y el plan se puede
  retomar; la de `reparar`, en el definitivo, con `tests` en `sin comprobar`.
- **El gasto del prompt cortado se pierde** (`null`): Claude solo lo da al acabar. El de un primer prompt que sí acabó se
  guarda.
- **La carpeta temporal solo se borra si se ha guardado todo el gasto.** Si no, se dice dónde está.
- Si agent-sandbox no deja `result.json` (otra ejecución ocupa el proyecto, por ejemplo), no se toca ninguna sesión: la que
  esté abierta puede ser de la otra.

## Aplicar en cloud

```
/do-plan-aplicar ──► commit y push del plan ──► agent-cloud.sh ──► issue con la petición y la etiqueta
                                                                      │
   GitHub Actions ◄───────────────────────────────────────────────────┘
     trabajar     1. /do-plan-aplicar <plan o fase>
                  2. /do-test-reparar <plan>, si ha quedado aplicado
     subir        los commits, a la rama del issue
     comprobar    todos los tests, en una máquina limpia
     resultado    gasto y tests ──► planes.py sesion-datos ──► otro commit
```

1. **Antes de lanzar**, el agente de GitHub solo ve lo que hay en `origin`. Si lo único pendiente es la carpeta del plan, el
   skill pregunta si la commitea y la sube; con cualquier otro cambio sin commitear, para. También para si a la rama del issue
   le faltan commits de `origin`: pueden ser de otra ejecución en cloud y haber cambiado el plan.
2. **`agent-cloud.sh`** usa el issue de la rama o, desde la principal, crea uno con su rama
   ([cómo](/agents_wiki/agent-cloud/arquitectura.md#la-orden-agent-cloudsh)). El prompt es `/do-plan-aplicar` con la ruta del
   plan o de la fase, y detrás la nota con lo que se ha contestado. Se queda escrito en el issue.
3. **En GitHub** corre la segunda llamada del skill, la que aplica. El agente ve `AGENT_KIT_SITIO=cloud`: además de lo mismo que
   en el sandbox, no pregunta nada. Que se salte elegir, lanzar y reparar se lo repiten las instrucciones de `ejecutar-agente.sh`, que
   van aparte del prompt porque ese se escribe en el issue. La reparación la
   lanza el workflow, no el agente, y solo si el plan ha quedado aplicado en esa ejecución. Los dos comparten un límite de
   5 h 30 min.
4. **El gasto y los tests** los pone el último job, en otro commit. `tests` es lo que ha visto `comprobar`, que manda sobre lo
   que haya dicho la reparación.
5. **El issue queda abierto.** El trabajo está solo en `origin`: `/do-git-issue-close` crea el worktree si falta y lo lleva a la
   rama principal.

**Para retomar un plan parado** se lanza desde la rama del issue. En la principal, el plan sigue sin aplicar, y lanzarlo desde
allí crearía otro issue.

Cómo están hechos los jobs, en [Arquitectura de agent-cloud](/agents_wiki/agent-cloud/arquitectura.md).

## Sesiones, fases y plan aplicado

Una **sesión** es una ejecución, de aplicar o de reparar: se abre al empezar y se cierra al acabar o al parar.
Para un plan `X.md`, las sesiones se guardan junto a él en dos ficheros con el mismo formato, que
se commitean con el resto del cambio:

- `.X.aplicado.json`, el **temporal**: las sesiones mientras el plan se aplica.
- `X.aplicado.json`, el **definitivo**: el plan está aplicado. Que exista es lo que hace que no se vuelva a proponer.

Las sesiones son del plan, no de cada fase: si se aplican varias fases seguidas, es una sola sesión, y el JSON no dice
qué fases hizo.

- **Pedir el plan** (`tareas.md`) aplica todas las fases pendientes, en orden.
- **Pedir una fase** (`tareas-002.md`) aplica solo sus tareas. La sesión es la del plan que la tiene.

En los dos casos, si lo pedido acaba bien se lanza `sesion-fin --aplicado`, y es `planes.py` quien mira si queda alguna
tarea sin hacer en el plan o en cualquiera de sus partes ([ADR-02](ADR.md)):

- **Queda alguna** (`- [ ]` o `- [❌]`): la sesión se cierra en el temporal, el plan no queda aplicado y se escriben las
  tareas que faltan. No es un error: sale con 0. El plan se sigue proponiendo.
- **No queda ninguna**, o el plan no tiene checks: las sesiones del temporal pasan al definitivo, detrás de las que ya
  tuviera, y el temporal se borra.

**Volver a aplicar un plan ya aplicado** se puede, si la persona lo confirma. Sus checks vuelven a `- [ ]` y las sesiones
nuevas se añaden al definitivo, detrás de las que ya tiene.

Solo cuentan los checks sin sangrar y fuera de los bloques de código. Hechas son las de `✅` y las de `x`.

## Qué tests se pasan y cuándo

Siempre con `just`. Si el proyecto no tiene `justfile`, se avisa al empezar y el plan se aplica igual.

| Cuándo | Qué se pasa | Si falla |
|---|---|---|
| En cada tarea | Los tests de lo que toca. Los pasa el subagente que la hace | La tarea queda en ❌ y el plan se para |
| Al acabar cada fase | `build` y `test-offline-fast`. Los pasa `/do-plan-aplicar` | La última tarea de la fase queda en ❌ y el plan se para |
| Al acabar el plan | `build`, `test-offline-fast`, `test-offline-slow` y `test-online-slow`. Los pasa `/do-test-reparar` | Se repara ([abajo](#la-reparación)). El plan sigue aplicado |

- **La última tarea de una fase no pasa a ✅ hasta que la comprobación de la fase va bien.** Si falla, el ❌ es de la
  comprobación, no de esa tarea: así, al retomar el plan, la fase se vuelve a comprobar.
- **La comprobación de la fase se salta** si solo han cambiado `.md`, si no hay `justfile` o `just`, o si otra tarea de la
  fase ya los ha pasado bien y después solo han cambiado `.md`. Un plan sin fases no la lleva.
- **Lo que el fichero de la fase dice que deja roto a propósito no cuenta como fallo**, ni una receta sin implementar.
  Romperlo y arreglarlo van siempre en el mismo plan, en fases distintas.
- **Ninguna tarea pasa la suite entera**, tampoco la de e2e: la pasa la reparación.

## La reparación

Cuando el plan queda aplicado, un agente nuevo sigue `/do-test-reparar <plan>` ([ADR-03](ADR.md)): en local, un subagente que
lanza `/do-plan-aplicar`; en el sandbox, el segundo prompt; en cloud, un segundo agente que lanza el workflow. Se repara siempre, también si solo han cambiado `.md` (entonces
acaba enseguida), pero no si el plan se ha parado o le quedan fases. También se puede lanzar a mano, con el plan o sin él; sin
plan no escribe ningún `.aplicado.json`. Los pasos están en
[`/skills/global/do-test-reparar/SKILL.md`](/skills/global/do-test-reparar/SKILL.md):

1. Pasa los tests. Si todo va bien, acaba.
2. Si algo falla, repara en un **bucle de hasta 3 vueltas**. Una vuelta son los pasos 2 a 5 de esta lista. Según la
   intención de los cambios (el plan, git), arregla el código, o actualiza, relaja o reescribe el test ([ADR-04](ADR.md)). Lo
   que no está claro no lo toca, y borrar un test solo lo propone. No pregunta nada, porque puede no haber nadie.
3. Cada e2e lo repara `/do-test-e2e-reparar`, en su propio subagente. Si acaba en ❌, se deshace lo que haya tocado. Ese
   skill sí borra el test de una funcionalidad eliminada: `/do-test-reparar` lo restaura y propone borrarlo.
4. Si ha cambiado algún test, otro subagente lo juzga con
   [`/do-test-revisar`](/skills/global/do-test-revisar/SKILL.md), que solo dictamina. Lo que rechaza se deshace, junto con
   el código que se cambió por la misma causa.
5. Lo pasa todo otra vez, desde `build` y con la app reiniciada. Si algo sigue fallando, da otra vuelta, salvo que se cumpla
   una de estas:
   - Era la tercera vuelta.
   - La vuelta no ha dejado ningún cambio: repetir daría lo mismo.
   - Solo falla lo que no se reintenta.

En la vuelta siguiente, cada fallo se trata según lo que pasó con él ([ADR-03](ADR.md)):

- **No se reintenta** lo que no estaba claro, el test cuyo cambio rechazó la revisión (o no se pudo revisar) ni el que se
  propone borrar. Quedan para la persona, en el informe.
- **Se reintenta de otra forma** lo que se intentó y no se consiguió, también los e2e: otro arreglo puede haberlo desbloqueado.
- **Un test que ha roto un arreglo** es un fallo más. Si al final sigue fallando, se cuenta y no se deshace nada.

El informe dice cuántas vueltas ha habido, qué se arregló en cada una y por qué se paró. El `.aplicado.json` no lo guarda.

En local, `/do-plan-aplicar` espera a la reparación 8 horas como mucho, y no 4 como a una tarea, para que quepan 3 vueltas con
tests lentos. En cloud comparte [el límite](#aplicar-en-cloud) con aplicar el plan, y puede cortarse a media vuelta.

No commitea, no cambia el `justfile` ni omite tests, y deja la app como la encontró, arrancada o parada.

**Deshacer sin perder nada**: al reparar suele haber cambios del plan sin commitear, así que no valen `git checkout` ni
`git stash`. `copias.sh` guarda todo el repositorio, menos lo que ignora git, en un índice de git con sus propios objetos,
fuera del repositorio y sin tocar su `.git`. Con él se ve qué ha cambiado desde entonces, cómo era antes (es lo que lee
`/do-test-revisar`) y se restaura fichero a fichero.

Hay una copia por vuelta, y otra antes de cada e2e. Deshacer con la de una vuelta deja el fichero como estaba al empezar esa
vuelta, con lo reparado en las anteriores. Todo lo temporal (copias, informes y logs) lleva el número de su vuelta o de su
pasada: si se repitiera un nombre, `guardar` fallaría y se daría por bueno un informe viejo.

## El `.aplicado.json`

```json
{
  "sesiones": [
    {
      "tipo": "aplicar",
      "sitio": "local",
      "inicio": "2026-12-29T18:00:00+01:00",
      "fin": "2026-12-29T18:42:00+01:00",
      "duracion": 2520,
      "modelos": {
        "claude-sonnet-5-6": {
          "entrada": 12000,
          "salida": 45000,
          "cache_leida": 2900000,
          "cache_escrita": 150000,
          "coste": null
        }
      },
      "total": {"tokens": 3107000, "coste": null},
      "aproximado": true
    }
  ],
  "duracion": 2520
}
```

| Campo | Qué es |
|---|---|
| `tipo` | `aplicar` o `reparar` ([la reparación](#la-reparación)). Sin él, la sesión es de aplicar |
| `sitio` | `local`, `sandbox` o `cloud`. Sale de la variable `AGENT_KIT_SITIO`; sin ella, `local` |
| `inicio`, `fin` | Hora con su zona: la local o, si la escribe el agente del sandbox o de cloud, UTC (`+00:00`), que es la de su máquina. En una sesión cortada en el sandbox, el `inicio` va en UTC y el `fin`, que lo pone `sandbox.py`, en hora local. La duración es correcta igual. Una sesión que se cortó se queda con `fin` y `duracion` a `null` |
| `duracion` | Segundos. La de fuera, solo en el definitivo, suma las de todas las sesiones que la tienen |
| `modelos` | Los tokens y el coste en dólares de cada modelo, con su nombre completo. El coste es a precio de lista de la API, no lo que se paga con la suscripción |
| `total` | `tokens` suma la entrada, la salida y la caché leída y escrita de todos los modelos; `coste`, los costes |
| `aproximado` | `true` si las cifras las ha calculado `sesion-fin` en local. Solo está si hay cifras |
| `tests` | Cómo han quedado los tests (abajo). Solo está si se ha dado: lo dan las sesiones de `reparar`, no las de `aplicar` |

Los valores de `tests`:

| Valor | Cuándo |
|---|---|
| `pasan` | Han pasado todas las recetas implementadas, a la primera o después de reparar |
| `fallan` | Algo sigue fallando. En cloud, cualquier paso de la comprobación, también compilar o arrancar |
| `sin comprobar` | No hay `justfile` o `just`, no hay ninguna receta de tests implementada o se ha cortado antes de saberlo |
| `no hacen falta` | Solo han cambiado ficheros `.md` |

- **Lo que no se sabe es `null`, nunca 0**, y un total al que le falta un sumando también es `null`. Sin ninguna cifra,
  `modelos` y `total` son `null` enteros.
- **Los ficheros con solo `inicio`, `fin` y `duracion` en cada sesión valen**: quien los lea no puede dar por hecho que
  están los demás campos.
- **Un plan aplicado de una vez deja dos sesiones**, una de `aplicar` y otra de `reparar`, y su `duracion` suma
  las dos.
- **En cloud, el gasto y `tests` llegan en el último commit.** Si la reparación no ha llegado a empezar (no quedaba tiempo, por
  ejemplo), no hay sesión `reparar` y tampoco `tests`. Si el prompt no lleva la ruta del `.md`, el workflow no sabe qué plan es:
  no repara y las cifras quedan a `null`.
- **El gasto del sandbox solo llega con `sandbox.py`.** Si se lanza a mano `agent-sandbox.sh run` con `/do-plan-aplicar`, la
  sesión queda como `sandbox` con `modelos` y `total` a `null`, y no se reparan los tests.

## Las órdenes de `planes.py`

| Orden | Qué hace |
|---|---|
| `hojas [--todas] [carpeta]` | Los últimos planes de cada cadena, sin los aplicados (con `--todas`, también) |
| `cadena <plan>` | El plan y sus antecesores, con sus partes |
| `carpetas` | Las carpetas de los planes y de la wiki |
| `nueva <slug>` | La ruta de la carpeta de un proyecto nuevo |
| `sesion-inicio <plan> [--tipo aplicar\|reparar]` | Abre una sesión en el temporal, de `aplicar` si no se dice otra cosa. También en un plan ya aplicado: al cerrarla con `--aplicado` se añade al definitivo |
| `sesion-fin <plan> [--aplicado] [--tests <valor>]` | Cierra la última sesión del temporal, con su duración y su gasto. Sin ninguna abierta, da error |
| `sesion-datos <plan> --tipo aplicar\|reparar` | Pone `modelos`, `tests` o los dos, que lee de un JSON por la entrada estándar, en la última sesión de ese tipo, abierta o cerrada. La busca en el temporal y, si allí no hay, en el definitivo. Calcula `total` y, si pone `modelos`, quita `aproximado` |
| `solo-md` | Dice si solo han cambiado ficheros `.md` ([abajo](#solo-md)) |

Las de sesión reciben siempre el plan (`tareas.md`); con una parte o un anexo dan error. El JSON lo escribe solo
`planes.py`, nunca el modelo.

## Los tokens en local

Al cerrar una sesión de sitio `local`, `sesion-fin` llama a `tokens.py` con el id de la sesión de Claude Code
(`CLAUDE_CODE_SESSION_ID`) y las horas de inicio y fin:

1. Lee `~/.claude/projects/*/<id>.jsonl` y los de sus subagentes (`<id>/subagents/**/agent-*.jsonl`).
2. Cuenta cada mensaje del modelo una vez, aunque salga en varias líneas: con la hora de la primera y el `usage` de la
   última.
3. Suma por modelo los que caen entre el inicio y el fin.

Si algo falla (no hay variable, no está el fichero, ha cambiado el formato), `modelos` y `total` quedan a `null` y la
sesión se cierra igual. En `sandbox` y `cloud` no se calcula nada: quedan a `null` para que los ponga `sesion-datos`.

**Son aproximados**, y por eso la sesión lleva `aproximado`:

- La entrada sale muy por debajo de la real: es la que apunta Claude Code en esos ficheros.
- Se cuenta todo lo que se haga en esa sesión de Claude entre las dos horas, aunque no sea aplicar o reparar el plan:
  también lo de otros agentes que trabajen a la vez en ella.
- Una sesión de pocos segundos puede no tener ningún mensaje entre sus dos horas: sus cifras quedan a `null`.
- No se cuenta el último mensaje, el que lanza `sesion-fin`, ni lo de después (el resumen final).
- Solo se lee la sesión de Claude que lanza `sesion-fin`: si la sesión del plan se abrió en otra, lo gastado en aquella
  no está.
- Solo se mira `~/.claude/projects`: con OpenCode, o con la configuración de Claude en otra carpeta, no hay cifras.
- No hay coste: esos ficheros no lo dan.

## `solo-md`

`planes.py solo-md` escribe `sí` si en todo el repositorio solo han cambiado ficheros `.md`, o no ha cambiado nada, y
`no` en otro caso. Los `*.aplicado.json` no cuentan: los escribe el propio proceso de aplicar, y con ellos nunca diría
que sí. En un renombrado cuentan los dos nombres.

- **Se lee la salida, no el código**: sale con 0 diga `sí` o `no`. Si git falla, da error y no escribe nada; un error no
  se puede tomar como un `sí`.
- **Solo ve lo que está sin commitear**, incluidos los ficheros nuevos que git no ignora. Para que cuente también lo
  commiteado hay que darle en `AGENT_KIT_SHA_BASE` el commit de partida: agent-cloud se lo da al agente. Con la misma regla
  decide si comprueba o no.

## Cómo se prueba

```bash
python3 -m unittest discover -s skills/global/do-plan -p 'test_*.py'
python3 -m unittest discover -s skills/global/do-plan-aplicar
python3 -m unittest discover -s skills/global/do-test-reparar -p 'test_*.py'
```

Van en la receta `just test-offline-fast`. `test_planes.py` lanza `planes.py` sobre carpetas y repositorios temporales, y
`test_tokens.py` usa ficheros `.jsonl` inventados. `test_sandbox.py` lanza `sandbox.py` con un `agent-sandbox.sh` falso, que hace
de agente con el `planes.py` de verdad: qué gasto va a cada sesión, un plan sin acabar, reaplicado o cortado, el gasto que no se
sabe, abrir la ventana con una terminal falsa y, con un pty de verdad, cerrarla y Ctrl+C. No usa ninguna VM. `test_copias.py` comprueba, con repositorios temporales, que `copias.sh`
deshace sin perder lo que había sin commitear y sin tocar el `.git`. Lo que hacen los skills no tiene tests automáticos.
