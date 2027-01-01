---
description: Por qué todo el resumen de aplicar un plan (tiempos, gasto y tests) va a su .aplicado.json y no a un registro de ejecuciones ni a un comentario del issue, por qué un plan está aplicado cuando acaban bien todas sus tareas, lo comprueba planes.py y los tests son un dato aparte, por qué aplicar un plan y reparar sus tests son dos pasos con agentes distintos en la misma máquina, por qué se repara en 3 vueltas como mucho y qué no se reintenta, por qué se reparan los tests y no solo el código, pero borrarlos solo se propone, por qué el sitio donde se aplica un plan se elige en /do-plan-aplicar, por qué en el sandbox el agente trabaja solo y no con --terminal y por qué pensar y planificar son dos skills, y lo pensado se pasa en un prompt y no en un fichero.
---

# Decisiones de los planes

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Todo el resumen de un plan va a su `.aplicado.json`

**Contexto:** un plan se puede aplicar en local, en agent-sandbox o en agent-cloud, y se quiere saber cuánto tardó,
cuánto gastó y cómo quedaron los tests. El gasto es para verlo, no para analizarlo.
**Decisión:** el único resumen de un plan es su `.aplicado.json`, con el mismo formato para los tres sitios: una sesión
por ejecución, con su tiempo, su gasto por modelo y sus tests. Siempre está junto al plan y va en su mismo commit.
**Alternativas descartadas:**
- *Guardar solo los tiempos*: el gasto habría que buscarlo en un lugar distinto según dónde se aplicó.
- *Un registro de todas las ejecuciones o un panel*: mucho mantenimiento para datos que nadie usaría.
- *Repetir el resumen en un comentario del issue*: dos sitios para lo mismo, y en local no hay por qué tener issue.

**Consecuencias:** el formato admite los tres sitios, aunque en cada uno se sepan cosas distintas: lo que no se sabe es
`null`, y las cifras de local van marcadas con `aproximado`. Qué se rellena, en
[TEMA.md](TEMA.md#el-aplicadojson).

## ADR-02 · Un plan está aplicado cuando acaban bien todas sus tareas, y lo comprueba `planes.py`

**Contexto:** se puede aplicar una sola fase de un plan. Si el agente decidiera cuándo está aplicado, una fase acabada
podría dar por hecho el plan entero, que dejaría de proponerse con tareas pendientes.
**Decisión:** el agente lanza siempre `sesion-fin --aplicado` cuando lo pedido acaba bien, y `planes.py` mira los checks
del plan y de todas sus partes: solo queda aplicado si están todos hechos. Que pasen los tests es un dato aparte, el
campo `tests`, que no cambia si el plan está aplicado.
**Alternativas descartadas:**
- *Que lo decida el agente*: puede equivocarse, y contar checks no necesita criterio.
- *Que solo quede aplicado si pasan los tests*: habría que relanzar un plan al que no le queda ninguna tarea.

**Consecuencias:** un plan aplicado puede tener tests que fallan. Un plan sin checks queda aplicado cuando el agente dice
que ha acabado, porque no hay nada que contar.

## ADR-03 · Aplicar y reparar son dos pasos

**Contexto:** al acabar un plan, los tests tienen que funcionar. Pasarlos todos y arreglar lo que falle puede ser largo, y
el agente que ha aplicado el plan llega al final con mucha conversación a cuestas. Además, un plan al que no le queda
ninguna tarea no se puede volver a lanzar para seguir reparando.
**Decisión:** reparar es otro paso, con su propio skill (`/do-test-reparar`) y su propia sesión en el `.aplicado.json`. Se
lanza cuando el plan ya está aplicado, en la misma máquina en la que se aplicó y con un agente nuevo, que empieza con el
contexto limpio y saca la intención del plan y de git: en local es un subagente; en el sandbox, un segundo prompt en la misma
VM (`--then-prompt`), y en cloud, un segundo agente en el mismo job. Diga lo que diga, el plan sigue aplicado.
**Alternativas descartadas:**
- *Que el plan solo quede aplicado si pasan los tests*: habría que relanzar un plan sin nada pendiente (ADR-02).
- *Una última tarea en cada plan que pase la suite y la arregle*: un test que falla dejaría el plan parado en un ❌, y habría
  que acordarse de escribirla en todos.
- *Reparar en una máquina nueva*: habría que volver a instalar las dependencias.
- *Reparar sin límite hasta que todo pase*: puede no acabar nunca. Son 3 vueltas como mucho, y lo que siga fallando lo decide
  la persona.
- *Una sola vuelta*: deja sin arreglar lo que destapa o rompe un arreglo, y hay que volver a lanzarla a mano.

**Consecuencias:** `/do-test-reparar` vale también suelto, sin plan, y se puede repetir sobre un plan aplicado. Un plan
puede quedar aplicado con `tests` en `fallan`. El agente que repara no sabe lo que se habló al aplicar: lo que importe tiene
que estar en el plan. Lo que no está claro y los cambios de tests que rechaza la revisión no se reintentan en otra vuelta:
insistir llevaría a aflojar los tests hasta que pasaran. La revisión compara con el inicio de cada vuelta, así que no ve
juntos los cambios de varias.

## ADR-04 · Se reparan los tests, no solo el código, pero borrarlos solo se propone

**Contexto:** cuando un test falla, la culpa no siempre es del código: el comportamiento puede haber cambiado a propósito, o
el test puede exigir algo que nadie pide o copiar el código en vez de comprobar lo que hace. Pero a un agente le resulta más
fácil cambiar el test que arreglar el error que ha encontrado.
**Decisión:** la reparación puede actualizar, relajar o reescribir un test si puede señalar qué lo justifica. En la duda no
lo toca. Los tests cambiados los juzga otro agente con `/do-test-revisar`, sin que se le explique por qué se cambiaron, y lo
que rechaza se deshace. Borrar un test solo se propone, en el informe.
**Alternativas descartadas:**
- *Arreglar solo el código*: obligaría a adaptar el código a tests desfasados o mal hechos.
- *Que lo juzgue el mismo agente que lo ha cambiado*: daría por buenos sus propios motivos.
- *Borrar los tests que no aportan nada*: es lo único que ya no se vuelve a comprobar, así que lo decide la persona.

**Consecuencias:** al acabar un plan hay que leer qué tests se han cambiado y cuáles se propone borrar. Los tests
tautológicos que pasan no se detectan: solo se mira lo que falla. Cómo se aplica a los e2e, en el ADR-08 de
[las decisiones de los tests e2e](/agents_wiki/test-e2e/ADR.md).

## ADR-05 · El sitio se elige en `/do-plan-aplicar`

**Contexto:** aplicar un plan en local, en agent-sandbox y en agent-cloud son tres herramientas: cada una se lanza de forma
distinta y, por sí sola, acaba de forma distinta y deja la información en un sitio distinto.
**Decisión:** hay una sola forma de aplicar un plan, `/do-plan-aplicar`, que pregunta el sitio. Se elija el que se elija, el
final es el mismo: los tests reparados y todo en el `.aplicado.json`.
**Alternativas descartadas:**
- *Una orden o un skill por sitio*: hay que recordar cuál es cada uno, y cada uno acaba a su manera.
- *Enseñar como opción un sitio que no se puede usar*: solo sirve para equivocarse. Se nombra en la pregunta, con el motivo.

**Consecuencias:** el mismo skill corre en el ordenador, dentro de la VM y en GitHub, así que necesita saber dónde está: se lo dice
`AGENT_KIT_SITIO`. El sitio se pregunta antes que el modelo, porque el de la sesión que lanza da igual si el plan se aplica
fuera.

## ADR-06 · En el sandbox el agente trabaja solo

**Contexto:** agent-sandbox puede lanzar un prompt y vigilar al agente (`run`) o abrir su TUI para que la persona trabaje con él
(`run --terminal`).
**Decisión:** el plan se aplica con `run`, en una ventana que enseña lo que hace el agente. Si tiene que preguntar algo, la
pregunta sale en la ventana.
**Alternativas descartadas:**
- *Aplicarlo con `--terminal`*: el agente no acaba nunca por sí mismo. Habría que salir a mano para reparar los tests, tener el
  gasto y borrar la VM.
- *Que la sesión que lo lanza espere a que acabe*: un plan puede durar horas y la herramienta Bash corta a los 10 minutos.
  Además, no da una terminal en la que contestar.

**Consecuencias:** no se puede hablar con el agente mientras trabaja, solo contestarle o pararlo. Lo que se le quiera decir
tiene que ir en el plan o decirse antes de lanzarlo.

## ADR-07 · Pensar y planificar son dos skills

**Contexto:** `/do-plan` servía también para «simplemente pensar», pero sus reglas (no suponer nada, preguntarlo todo con
opciones cerradas, acabar en un documento) son para cuando ya se sabe qué se quiere. Sin una idea clara, obligan a decidir
demasiado pronto.
**Decisión:** `/do-pensar` busca qué hacer, en una conversación en la que el agente propone, opina y puede suponer. `/do-plan`
decide cómo hacerlo y ya no sirve para pensar. Lo pensado pasa de uno a otro en un prompt que la persona copia, y que separa
lo que ha decidido ella de lo que solo ha propuesto el agente: lo primero no se vuelve a preguntar y lo segundo sí.
**Alternativas descartadas:**
- *Un modo de pensar dentro de `/do-plan`*: sus reglas son las contrarias, y el skill ya es muy largo.
- *Guardar lo pensado en la carpeta de planes*: parecería un plan pendiente de aplicar, y la mayoría de las conversaciones no
  acaban en uno.
- *Que `/do-pensar` pregunte hasta cerrar todas las dudas*: sería repetir `/do-plan`.

**Consecuencias:** `/do-pensar` no es un paso obligatorio. Tiene que seguir siendo corto: si se le añaden tareas, formatos o
preguntas cerradas, vuelve a ser `/do-plan`. Si cambian las secciones del prompt, hay que cambiar los dos `SKILL.md`.
