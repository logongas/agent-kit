---
description: Fase 2 - planes.py guarda en cada sesión del .aplicado.json su tipo, su sitio, el gasto por modelo y los tests, calcula los tokens en local, deja aplicar una sola fase y dice si solo han cambiado ficheros .md.
---

# Fase 2 · El `.aplicado.json` con el gasto

Al acabar, aplicar un plan en local deja en su `.aplicado.json` los tokens
aproximados por modelo, y se puede aplicar una sola fase sin que el plan entero
quede como aplicado.

En toda la fase, `sesion-inicio <plan>` y `sesion-fin <plan> [--aplicado]` sin más
opciones siguen funcionando: los usa la sesión que está aplicando este plan.

- [✅] Guardar tipo, sitio, gasto y tests en cada sesión
  En `skills/global/do-plan/planes.py`, pasando su despacho final a `argparse` si
  simplifica:
  - `sesion-inicio <plan> [--tipo aplicar|reparar]` (por defecto `aplicar`): la
    sesión lleva `tipo` y `sitio`. El sitio sale de la variable `AGENT_KIT_SITIO`
    (`sandbox` o `cloud`); sin ella, `local`.
  - `sesion-fin <plan> [--aplicado] [--tests <valor>]`, con `pasan`, `fallan`,
    `sin comprobar` o `no hacen falta`.
  - `sesion-datos <plan> --tipo aplicar|reparar`, orden nueva: lee por la entrada
    estándar un JSON con `modelos`, `tests` o los dos, y los pone en la última
    sesión de ese tipo, la busque en el temporal o en el definitivo. Calcula
    `total`. Da error si no hay ninguna sesión de ese tipo.
  - Forma de `modelos` y `total`: la de la sección 6 de `diseno.md`, con el nombre
    completo del modelo. `total.tokens` suma entrada, salida, caché leída y caché
    escrita de todos los modelos; `total.coste`, los costes. Lo que no se sabe es
    `null`, nunca 0, y un total con un coste desconocido es `null`.
  - Los JSON que ya hay en `agents_plans/`, sin estos campos, siguen valiendo; una
    sesión sin `tipo` cuenta como `aplicar`.
  Actualizar el docstring y `skills/global/do-plan/test_planes.py`, con casos para
  cada orden, un JSON antiguo y una sesión `reparar` añadida a un plan ya aplicado.
  Se sabe que está hecho cuando pasan esos tests.
- [✅] Calcular los tokens de una sesión en local
  Crear `skills/global/do-plan/tokens.py`, solo con la biblioteca estándar, Python
  3.8 y sin importar nada de `agent-sandbox`. Dados el id de la sesión de Claude,
  un inicio y un fin, da `modelos` con la forma de la tarea anterior:
  1. Busca `~/.claude/projects/*/<id>.jsonl` y sus subagentes, en
     `<id>/subagents/**/agent-*.jsonl`.
  2. Lee las líneas `type: "assistant"`, sin las de modelo `<synthetic>`, y cuenta
     cada `message.id` una sola vez: la hora de su primera línea y el `usage` de la
     última. Una línea que no es JSON válido se salta.
  3. Se queda con las que caen entre el inicio y el fin. Las horas del `.jsonl` van
     en UTC con `Z`, que `fromisoformat` no entiende antes de Python 3.11, y las de
     `planes.py`, en hora local con zona.
  4. Suma por `message.model`: `input_tokens` en `entrada`, `output_tokens` en
     `salida`, `cache_read_input_tokens` en `cache_leida` y
     `cache_creation_input_tokens` en `cache_escrita`. `coste`, siempre `null`.
  `sesion-fin` lo usa solo en local, con el id de `CLAUDE_CODE_SESSION_ID`, y
  añade a la sesión `"aproximado": true`. Sin la variable, sin el fichero o con
  cualquier fallo al leer, `modelos` y `total` quedan a `null` y la sesión se cierra
  igual. En el sandbox y en la nube no calcula nada: lo pone quien lanza.
  Tests en `skills/global/do-plan/test_tokens.py`, con ficheros inventados:
  mensajes repetidos, subagentes, fuera de la franja, varios modelos y sin fichero.
- [✅] Aplicar una sola fase sin dar el plan por aplicado
  - En `planes.py`, `sesion-fin --aplicado` cuenta los checks del plan y de todas
    sus partes. Si alguno no está en `✅` o `x`, cierra la sesión en el temporal, no
    crea el definitivo y lo dice con las tareas que quedan, saliendo con 0. Un plan
    sin checks queda aplicado como hasta ahora. No cuentan los `- [ ]` de dentro de
    un bloque de código.
  - En `skills/global/do-plan-aplicar/SKILL.md`: pedir una parte (`tareas-001.md`)
    aplica solo sus tareas; la sesión es la del plan que la tiene. Al acabar se
    lanza siempre `sesion-fin --aplicado`, y es `planes.py` quien dice si el plan ha
    quedado aplicado; si no, el resumen nombra lo que falta. Pedir el plan sigue
    aplicando todas las fases pendientes.
  - En el mismo fichero, el aviso de «ya se aplicó» usa el `fin` de la última sesión
    de tipo `aplicar`, no el de la última sesión.
  Tests: con fases pendientes, con todas hechas, con un ❌, sin checks y con un check
  dentro de un bloque de código.
- [✅] Decir si solo han cambiado ficheros .md
  Orden nueva `planes.py solo-md`: mira los cambios del repositorio y escribe `sí` o
  `no`. Cuentan los ficheros cambiados, borrados, renombrados y nuevos sin seguir
  que no ignora git y, si existe la variable `AGENT_KIT_SHA_BASE`, además los de los
  commits desde ese SHA. Los `*.aplicado.json` no cuentan. Sin ningún cambio, es
  `sí`.
  En un renombrado cuentan los dos nombres. Usar la salida de git separada por nulos,
  para los nombres con espacios o tildes.
  Tests con repositorios temporales: solo `.md`, `.md` y código, solo un
  `.aplicado.json`, un renombrado de `.py` a `.md`, un fichero nuevo y con
  `AGENT_KIT_SHA_BASE`.
- [✅] Comprobar que la fase funciona
  `just build` y `just test-offline-fast` salen con 0. En una copia del kit en una
  carpeta temporal, con un plan inventado de dos fases: abrir y cerrar una sesión
  con la primera hecha (queda el temporal y `hojas` lo sigue dando), completar la
  segunda (queda el definitivo, con tokens y `"aproximado": true`) y añadirle una
  sesión `reparar` con `--tests pasan`. Comprobar que `planes.py hojas` en el kit
  sigue sin dar los planes ya aplicados. Borrar la copia.
- [✅] Actualizar la wiki con el tema de los planes
  Con el skill `k-wiki`, crear el tema `agents_wiki/planes/`, enlazado desde
  `agents_wiki/index.md`:
  - `TEMA.md`: qué es aplicar un plan, el formato completo del `.aplicado.json`, las
    órdenes de `planes.py`, cómo se calculan los tokens en local, por qué son
    aproximados (la entrada sale muy por debajo de la real; se cuenta lo demás que
    se haga en la sesión) y qué pasa al aplicar una sola fase.
  - `ADR.md`, con dos decisiones: «Todo el resumen de un plan va a su
    `.aplicado.json`» (en los tres sitios; revisa la de guardar solo tiempos;
    descartados el registro de ejecuciones y el comentario en el issue) y «Un plan
    está aplicado cuando acaban bien todas sus tareas, y lo comprueba `planes.py`»
    (que pasen los tests es un dato aparte).
  Actualizar además lo que dicen del JSON `AGENTS.md`, `docs/INSTALACION.md`,
  `README.md`, `skills/global/do-plan/SKILL.md` y la descripción y el paso de
  `planes.py` de `skills/global/do-plan-aplicar/SKILL.md`.
