# Los skills de acción y los papeles

Lo leen los skills de acción (`do-test-e2e-depurar`, `-crear` y `-reparar`) y
quien escribe un plan de tareas (para saber qué lanza cada check). Las reglas que sigue cada papel
están en su fichero de `reglas-*.md`.

## Cómo funcionan

- En cada skill, **el orquestador es el propio skill** y **cada papel es un subagente
  `general-purpose`**. Todos cargan `k-test-e2e` (y leen solo las referencias de su papel, ver el
  `SKILL.md`) y `playwright-cli`.
- `depurar`, `crear` y `reparar` trabajan siempre sobre **un solo escenario o test**: `depurar` sobre un
  escenario, `crear` y `reparar` sobre su test (con su guion). Normalmente `depurar` y `crear` los
  lanza un check de un plan, y `reparar`, el skill `do-test-reparar`, que pasa todos los tests del
  proyecto y lo lanza una vez por cada e2e que falla. La persona también puede lanzarlos a mano, con
  sus argumentos (ver [`plan-de-tareas.md`](plan-de-tareas.md), «Sin plan»).
- **Acaban bien (✅) o mal (❌)**, y `/do-plan-aplicar` marca el check así. Un ❌ para el plan: no se
  sigue con los demás tests. `do-test-reparar`, en cambio, deshace lo que haya tocado un `reparar`
  que acaba en ❌ y sigue con el siguiente test.
- Preparar un proyecto no es un skill: a mano se le pide al agente, que sigue `k-test-e2e` y
  `k-just` (ver [`preparar.md`](preparar.md)).
- La app (URL, arrancarla, reiniciarla, dos fallos seguidos) y la ejecución de un test suelto, en
  [`app.md`](app.md).

## Los papeles

| Papel | Qué hace | Reglas |
|---|---|---|
| **Observador** | Recorre la app siguiendo un escenario y escribe el guion (`.guion.md`) | [`reglas-observador.md`](reglas-observador.md) |
| **Generador** | Escribe (o arregla) el `.spec.ts` a partir del guion | [`reglas-generador.md`](reglas-generador.md) |
| **Corrector** | Arregla el código de la app y la deja en marcha con el código nuevo | [`reglas-corrector.md`](reglas-corrector.md) |
| **Analizador** | Decide si un fallo es del test o de la app | [`reglas-analizador.md`](reglas-analizador.md) |
| **Verificador** | Juzga el trabajo del generador, sin tocarlo | [`reglas-verificador.md`](reglas-verificador.md) |

- El observador lo hace como el apartado «Planning» de `test-generation.md`, y el generador como
  «Generate» (con lo que manda `k-test-e2e`, ver [`playwright-cli.md`](playwright-cli.md)). **El
  apartado «Heal» no se usa.**
- El **verificador** es un subagente **distinto del generador**: al crear, comprueba que el
  `.spec.ts` es fiel a su guion; al reparar, que el arreglo no debilita el test (si se
  relaja o se reescribe, que sigue comprobando todo lo que pide el guion). Que el test
  pase no le prueba nada.
- El observador y el generador manejan el navegador con el seed lanzado con `--debug=cli`. El
  analizador lanza igual el `.spec.ts` que falla, y lo para con `pause-at` en la línea que falla.
- Las reglas de los propios skills (la app, dos fallos seguidos, tests sueltos, solo se deja lo que
  ha salido bien, ya pasa, ver fallar el test, junto a los demás), y cómo lanzan y esperan a sus
  subagentes, están en
  [`reglas-skills.md`](reglas-skills.md).

## `do-test-e2e-depurar` (un escenario; arregla el código)

**Recibe**: el fichero de escenarios, el `ESC-nn` y la ruta del `.guion.md` de destino (que
tiene que acabar en `.guion.md`). El escenario es el bloque ```` ```escenario ```` cuya cabecera
empieza por ese `ESC-nn`, esté donde esté dentro del fichero; si no hay ninguno, acaba mal (❌) sin
gastar vueltas. La app, con `just info` y `just start`.

1. Lanza el **observador** con ese escenario y el `seed.spec.ts`: recorre la app siguiendo solo los
   pasos de ese escenario, sin escenarios nuevos, y escribe en el guion lo que la app **hace** en cada
   paso, aunque no sea lo esperado, y los `console.error` y las respuestas 4xx y 5xx que vea, marcando
   cuáles provoca el escenario a propósito (los 4xx de validación); también cómo se borra lo que crea el
   test, si lo ve en la app.
2. Compara el guion con lo que el escenario dice que la app **debe** hacer, junto con la lista «No
   coincide» que devuelve el observador.
3. Si no coincide, un subagente **corrector** arregla el código de la app, la reinicia (ver
   [`app.md`](app.md)) y se vuelve al paso 1. Cuenta como no coincidencia:
   - un resultado distinto del que dice el escenario;
   - un elemento que el escenario necesita y no tiene un nombre accesible estable (se arregla con un
     `aria-label`, o un `data-testid`);
   - un `console.error` o un 4xx o 5xx que el escenario no provoca a propósito (el fixture de errores
     haría fallar el `.spec.ts`, y `crear` no puede arreglar la app).
4. Como máximo **5 vueltas**; si no lo consigue, acaba mal (❌).
5. Si el corrector ve que el escenario no se puede cumplir arreglando el código (se contradice, choca
   con el resto de la especificación o no se puede probar por navegador), **no toca nada** y el skill
   acaba mal (❌) ya, sin gastar las vueltas, diciendo qué hay que cambiar en el escenario.

- **Nunca cambia el escenario.**
- ✅ cuando existe el `.guion.md` final (el de la app ya arreglada), que se commitea. ❌ si no: y
  entonces **borra el `.guion.md`**; solo existe el de un escenario depurado. Lo que el corrector haya
  cambiado en el código no se deshace.

## `do-test-e2e-crear` (un test; escribe el test)

**Recibe**: la ruta del `.guion.md` (tiene que acabar en `.guion.md`). La app, con `just info` y `just start`.

1. Lanza el **generador** con el guion y el `seed.spec.ts`: escribe el `.spec.ts` junto al
   `.guion.md`.
2. Lo ejecuta solo, con `pnpm exec playwright test <el .spec.ts>` (ver [`app.md`](app.md)).
3. **Comprueba que el test sabe fallar** (ver fallar el test):
   - guarda una copia del `.spec.ts`;
   - cambia su última aserción por la contraria (`toBeVisible` por `not.toBeVisible`...);
   - lo ejecuta y espera rojo;
   - y lo restaura desde la copia.

   Si sigue en verde, el test no comprueba nada.
4. Lanza el **verificador**, un subagente distinto del generador, que comprueba que el `.spec.ts` es
   fiel a su guion: cada paso tiene su acción y cada resultado esperado, su `expect`, sin nada
   relajado. Solo dictamina; no toca el test.
5. **Lo ejecuta junto a los demás de su carpeta** (`pnpm exec playwright test <carpeta>`). Así se ve si
   deja los datos de forma que otro test falla, o al revés: un test que pasa solo puede fallar
   junto a otro que borra datos.
6. Si falla cualquiera de los pasos 2 a 5, vuelve a lanzar el generador, con el motivo. Como máximo
   **3 intentos**; si sigue fallando, **borra el `.spec.ts`** y acaba mal (❌).

- **Nunca toca el código de la app**: cuando se crea, la app ya está depurada, así que si el test
  falla el problema está en el test, y se vuelve a crear, no se «sana».
- ✅ cuando existe el `.spec.ts`, verde y verificado.

## `do-test-e2e-reparar` (un test que falla; arregla test o código)

**Recibe**: el `.spec.ts` que falla. La app, con `just info` y `just start`.

**Antes de nada** lo ejecuta con `pnpm exec playwright test <el .spec.ts>`: si pasa, acaba bien (✅) sin
tocar nada (por ejemplo, porque la reparación de un test anterior ya ha arreglado este).

1. El **analizador** reproduce el fallo lanzando el `.spec.ts` con `--debug=cli` y parándolo con
   `playwright-cli` en la línea que falla, y decide, mirando la intención de los cambios en
   `git log` y `git diff`, si ha cambiado la funcionalidad (el test está desfasado), si el test es
   demasiado estricto o tautológico, o si es un error de la app:
   - El criterio es la **intención**: el test solo está desfasado si un cambio intencionado de la
     app modificó o eliminó lo que comprueba. Sin ese cambio, el fallo es de la app, aunque cambiar
     el test sea más fácil, salvo en estos dos casos:
     - **Demasiado estricto**: falla por algo que el escenario no pide (un texto exacto, un orden, un
       tiempo). Se relaja solo eso.
     - **Tautológico**: comprueba cómo está hecho el código y no lo que ve la persona. Se reescribe
       para comprobar el comportamiento del guion.
   - En esos dos casos tiene que decir qué línea lo demuestra y qué dice el guion. Si no hay
     guion y parece uno de los dos, no puede decidir.
   - **Si no puede decidir, no se toca nada**: acaba mal (❌) diciendo el síntoma y lo que hay a
     favor de cada cosa, y decide la persona.
2. Si es **del test**: el **generador** arregla directamente el `.spec.ts` (lo actualiza a la
   nueva funcionalidad, lo relaja o lo reescribe, según el caso), con lo que le dice el
   analizador y su sesión de `playwright-cli`, y con los pasos y los límites de `crear` (3 intentos, ver fallar el test y junto a los demás; en este último, si el
   test reparado pasa y los que fallan en su carpeta ya fallaban antes de arreglar nada, el intento
   acaba bien, porque cada uno se repara aparte). Si agota los
   intentos, acaba mal (❌) sin borrar el `.spec.ts` ni deshacer nada. **Ni el guion ni los
   escenarios se tocan**, ni se deja ninguna nota en ellos (las trampas nuevas que
   vea el generador al reparar van como comentarios en el `.spec.ts`): quedan como historia y,
   desde ese momento, lo que vale es el `.spec.ts` (el guion solo se lee para saber qué tiene que
   seguir comprobando un test que se relaja o se reescribe). Si el cambio intencionado **eliminó la
   funcionalidad** que el test comprueba, el test se **borra** (el `.spec.ts` y su `.guion.md`) en
   vez de arreglarse: lo borra el propio skill, sin lanzar el generador.
3. Si es **del código**: un **corrector** arregla la app, como en depurar, y se vuelve a ejecutar el
   test; si sigue en rojo, otra vuelta del corrector con el fallo nuevo. Como máximo **3 vueltas**.
4. Si se ha arreglado o borrado el test, el **verificador** revisa el diff: cada cambio se explica
   por el cambio intencionado (ninguna aserción se ha quitado ni relajado sin ese motivo) o, si el
   test era demasiado estricto o tautológico, se sigue comprobando todo lo que pide el guion y no se
   ha relajado nada más; no hay
   `test.skip`, `test.fixme` ni `test.fail`, solo cambia ese test y, si se ha borrado, la
   funcionalidad ya no existe. Si lo rechaza, acaba mal (❌). **No se deshace nada**: el plan se
   para y la persona ve el diff antes de commitear.
5. Al acabar cualquiera de los dos caminos, lo vuelve a ejecutar con
   `pnpm exec playwright test <el .spec.ts>`; si sigue en rojo, acaba mal (❌). Si el test se ha borrado,
   no hay nada que ejecutar.

- ✅ cuando el test pasa (ya pasaba, o reparado) o se ha borrado con el visto bueno del verificador.
  ❌ en cualquier otro caso (sin decidir, límites agotados, rechazado por el verificador, sigue en
  rojo).

## Límites

| Skill | Límite | Agotado |
|---|---|---|
| `depurar` | 5 vueltas (observador y corrector) | ❌, borra el `.guion.md` |
| `crear` | 3 intentos del generador | ❌, borra el `.spec.ts` |
| `reparar` | 3 intentos del generador, o 3 vueltas del corrector | ❌, no deshace nada |

Agotados, acaba en ❌ (qué pasa entonces, en «Cómo funcionan»).
