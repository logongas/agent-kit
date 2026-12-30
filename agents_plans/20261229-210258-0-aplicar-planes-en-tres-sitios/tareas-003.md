---
description: Fase 3 - los skills do-test-reparar y do-test-revisar, los e2e que se pueden relajar o reescribir, la eliminación de do-test-e2e-reparar-todos y el nuevo final de do-plan-aplicar en local.
---

# Fase 3 · Reparar los tests y el final en local

Al acabar, aplicar un plan en local termina pasando todos los tests y reparando lo
que falle.

Los skills nuevos siguen las convenciones de los que hay en `skills/global/`:
cabecera YAML con `name`, `description` en una línea (qué hace, cuándo acaba en ✅ o
en ❌ y «Usar cuando...») y `argument-hint`; secciones numeradas; el aviso de que en
Windows las órdenes van con la herramienta Bash; y los prompts de sus subagentes en
`agentes/*.md`.

- [✅] Crear el skill do-test-revisar
  `skills/global/do-test-revisar/SKILL.md`. Revisa los tests que se han cambiado y
  comprueba que siguen verificando lo importante. No modifica nada.
  - Argumentos: los ficheros de test a revisar y, opcional, el plan que da la
    intención. Sin argumentos, los tests con cambios sin commitear.
  - Para cada test mira qué comprobaba antes (`git diff`), qué comprueba ahora y por
    qué ha cambiado. Lo rechaza si se ha relajado un test que había encontrado un
    error de verdad, si ha perdido una comprobación importante sin un cambio
    intencionado del comportamiento o si ya no puede fallar.
  - Acaba con un informe que empieza por ✅ (todos valen) o ❌, con cada test
    rechazado y su motivo.
- [✅] Crear el skill do-test-reparar
  `skills/global/do-test-reparar/SKILL.md`, según la sección 4 de `diseno.md`.
  Argumento opcional: la ruta de un plan recién aplicado.
  Con un plan, primero:
  1. Si no tiene su `X.aplicado.json` definitivo, acaba sin hacer nada y lo dice.
  2. Abre su sesión con `planes.py sesion-inicio <plan> --tipo reparar`. La cierra
     siempre, acabe como acabe, con `sesion-fin <plan> --aplicado --tests <valor>`.
  3. Si `planes.py solo-md` dice que sí, acaba con `no hacen falta`. Si no hay
     `justfile`, acaba con `sin comprobar`.
  Sin plan no mira nada de eso (salvo que sin `justfile` lo dice y para) y usa los
  cambios de git para saber la intención.
  Después:
  1. Pasa `build`, `test-offline-fast`, `test-offline-slow` y `test-online-slow`,
     arrancando la app con `just start` antes de la última si no lo está. Una receta
     que responde «no está implementado» se salta y se cuenta en el informe. Si todo
     va bien, acaba.
  2. Hace **una sola pasada** por lo que falla, con la tabla de decisión del diseño:
     arreglar el código, actualizar, relajar o reescribir el test, proponer borrarlo
     sin borrarlo, o no tocar nada si no está claro. No pregunta: lo que no está
     claro se cuenta.
  3. Cada e2e que falla se repara con `/do-test-e2e-reparar` en su propio subagente.
  4. Si ha cambiado algún test, un subagente distinto lo revisa con
     `/do-test-revisar`. Lo que rechace se deshace, y cuenta como sin reparar. Al
     deshacer no se pierden los cambios que ya hubiera antes de reparar: guardar una
     copia de cada fichero antes de tocarlo.
  5. Lo pasa todo otra vez. Si algo sigue fallando, para y lo cuenta.
  Nunca cambia el `justfile` ni marca un test como omitido, y no commitea. Si la app
  la ha arrancado él, la para al acabar.
  El informe empieza por ✅ o ❌ y dice qué se ha arreglado, qué tests se han
  relajado o reescrito y por qué, y cuáles propone borrar.
- [✅] Dejar que do-test-e2e-reparar relaje y reescriba e2e
  En `skills/global/do-test-e2e-reparar/SKILL.md` y en las reglas de
  `skills/global/k-test-e2e/references/` (`skills.md`, `reglas-analizador.md`,
  `reglas-generador.md`, `reglas-verificador.md`), añadir a lo que decide el
  analizador dos casos que no necesitan un cambio intencionado:
  - **Demasiado estricto**: falla por algo que el escenario no pide (un texto
    exacto, un orden, un tiempo). Se relaja solo eso.
  - **Tautológico**: comprueba cómo está hecho el código y no lo que ve la persona.
    Se reescribe para comprobar el comportamiento del `.guion.md`.
  El analizador tiene que decir qué línea lo demuestra y qué dice el `.guion.md`. En
  la duda no se toca nada y acaba en ❌, como ahora. El verificador acepta estos dos
  cambios solo si se sigue comprobando todo lo que pide el `.guion.md`, y sigue
  rechazando cualquier otra relajación. Se mantiene la comprobación de que el test
  sabe fallar.
- [✅] Eliminar do-test-e2e-reparar-todos
  Borrar `skills/global/do-test-e2e-reparar-todos/` y cambiar lo que lo nombra por
  `do-test-reparar`: `skills/global/k-test-e2e/SKILL.md` y sus `references/`
  (`skills.md`, `plan-de-tareas.md`, `reglas-skills.md`), la descripción de
  `skills/global/do-test-e2e-reparar/SKILL.md` y `README.md`. La wiki se actualiza en
  la última tarea de la fase.
  Lanzar `./agent-kit-install.sh --solo-global` para quitar el enlace roto de
  `~/.claude/skills` y añadir los de los skills nuevos.
  Se sabe que está hecho cuando `grep -rn "reparar-todos"` solo da resultados en
  `agents_plans/` y `agents_wiki/`.
- [✅] Cambiar el final de do-plan-aplicar en local
  En `skills/global/do-plan-aplicar/SKILL.md`:
  - **Al empezar**, si no hay `justfile` en la raíz del proyecto, avisar de que los
    tests quedarán sin comprobar, y seguir.
  - **Cada tarea**: el prompt de su subagente pide pasar los tests de lo que toca,
    con `just` si hay receta para ello.
  - **Cada fase**: al acabarla, `just build` y `just test-offline-fast`, salvo que
    `planes.py solo-md` diga que sí o no haya `justfile`. Si su penúltima tarea ya
    los ha pasado, no se repiten. Si fallan, se para como con un ❌.
  - **Al acabar el plan**, si `planes.py` dice que ha quedado aplicado, lanzar un
    subagente `general-purpose` cuyo prompt es seguir `/do-test-reparar <plan>`. Se
    lanza siempre, también con un plan sin checks. No se lanza si el plan se ha
    parado o le quedan fases, ni si existe `AGENT_KIT_SITIO`: allí la reparación es
    otro prompt.
  - **El resumen** añade lo que ha dicho la reparación, los tests relajados,
    reescritos o propuestos para borrar, y los tokens de cada sesión, diciendo que
    son aproximados.
  - Actualizar la `description` de la cabecera.
- [✅] Hacer que do-plan tenga en cuenta los tests
  En `skills/global/do-plan/SKILL.md`:
  - Si el plan toca código y el proyecto no tiene `justfile`, su primera tarea es
    crearlo con el skill `k-just`.
  - Un plan no deja nada roto a propósito: si un cambio obliga a romper algo a
    medias, romperlo y arreglarlo van en el mismo plan, en fases distintas, y el
    fichero de la fase que lo rompe lo dice.
  - La tarea de comprobar de cada fase usa `just build` y `just test-offline-fast`.
    La suite entera no hace falta como tarea: la pasa `do-test-reparar` al acabar.
  Si `skills/global/k-test-e2e/references/plan-de-tareas.md` pide un último check con
  toda la suite, ajustarlo a esto.
- [✅] Comprobar que la fase funciona
  `just build` y `just test-offline-fast` salen con 0. En un proyecto inventado en una
  carpeta temporal, con git, un `justfile` y unos pocos tests, probar
  `/do-test-reparar` con un subagente por caso: todo en verde, código roto, un test
  desfasado por un cambio que explica un plan, un test demasiado estricto, un plan
  que solo toca `.md`, un plan sin aplicar y un proyecto sin `justfile`. En cada uno,
  comprobar qué ha tocado y qué queda en el `.aplicado.json`. Borrar la carpeta.
  Los cambios en los skills de e2e se comprueban leyéndolos: aquí no hay una app.
- [✅] Actualizar la wiki con la reparación
  Con el skill `k-wiki`:
  - `agents_wiki/planes/TEMA.md`: qué tests se pasan y cuándo, los valores de
    `tests` y qué hace la reparación.
  - `agents_wiki/planes/ADR.md`: «Aplicar y reparar son dos pasos» (la reparación
    corre donde se aplicó el plan, con el contexto limpio; un plan terminado no se
    puede volver a lanzar; descartado que solo quede aplicado si pasan los tests) y
    «Se reparan los tests, no solo el código» (borrarlos solo se propone).
  - `agents_wiki/test-e2e/ADR.md`: reescribir el ADR-05 (se eliminó
    `do-test-e2e-reparar-todos`, qué se pierde y por qué se acepta) y añadir uno
    sobre relajar y reescribir e2e.
  - `agents_wiki/index.md` y `README.md`: los skills nuevos.
