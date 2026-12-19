---
description: Las reglas definitivas para escribir tests e2e del kit, repartidas por papel (especificación, observador, corrector, generador, verificador, analizador, skills y preparación), hechas a partir de las 32 del curso.
---

# Reglas para escribir tests e2e, por papel

Son las **reglas definitivas** del kit. Salen de las 32 de la sección 6 del
curso (<https://logongas.es/doku.php?id=cursos:sdd:14-test-e2e>), una lista
encontrada en internet que supone que un mismo agente describe el test,
recorre la app y lo escribe; en el kit son papeles distintos. Aquí se rehacen
para este flujo: cada regla va al papel que la aplica, y se mantiene, se
modifica, se fusiona con una del diseño o se elimina.

En `k-test-e2e` van **un fichero por papel** (`reglas-especificacion.md`,
`reglas-observador.md`, `reglas-corrector.md`, `reglas-generador.md`,
`reglas-verificador.md`,
`reglas-analizador.md`, `reglas-skills.md` y `reglas-preparacion.md`), para
que cada subagente lea solo las suyas. Las reglas se **numeran de nuevo** en
cada fichero, y ni el diseño ni los skills las citan por número, sino por
nombre («el fixture de errores», «ver fallar el test»). La columna «Curso» de
abajo (el número de la regla en el curso) solo sirve para saber de dónde sale
cada una.

## Quien escribe la especificación (`spec/spec.test-e2e.md`)

Lo aplica `/do-plan` al escribir el anexo de tests, con `k-test-e2e` cargado.

| Regla | Curso |
|---|---|
| **Punto de vista del usuario**: qué ve, qué pulsa y qué espera ver. Nada de componentes, servicios, endpoints ni selectores | 4 |
| **Todas las entradas**: cada forma de llegar a la funcionalidad (botón, menú, atajo de teclado, URL) tiene su test o va en la sección «Not covered» del anexo con el motivo | 5 |
| **Cobertura mínima**: el camino feliz, la validación o el error principal, y cancelar o deshacer si existe | 6 |
| **Acción y resultado**: cada **When**/**And** de acción va seguido de su **Then** con un resultado observable | 7 |
| **Estado inicial**: «Initial state» solo enumera lo que la app ya trae al arrancar (sus datos iniciales, como los usuarios). Todo lo demás lo crea el test en sus pasos, por la interfaz | 8 |
| **El login es un paso**: si la app tiene login, el test lo hace por la interfaz, como acción con su resultado (**When** they log in as `admin` / **Then** they see «Inicio») | — |
| **Un aviso no prueba nada**: «Expected result» comprueba el cambio desde otra vista, después de recargar. Al borrar, ya no está tras recargar; al editar, el valor nuevo persiste y el antiguo ya no aparece | 10, 11 |
| **Antes y después**: si se espera que aparezca algo, antes se comprueba que no estaba | 12 |
| **Solo datos propios**: los efectos que se comprueban son siempre sobre lo que ha creado el test. Nunca recuentos, contadores ni listados globales, que otro test puede cambiar | 13, diseño |
| **Datos únicos**: todo nombre o código que crea el test lleva `<timestamp>`, para que se pueda repetir y no choque con los datos de otros tests | 22, diseño |
| **Un test, una funcionalidad** (o una sub-funcionalidad), con un nombre que la describa | 25 |
| **Lo que no se puede probar** (permisos, un servicio externo, el sistema operativo) va en «Not covered» con el motivo: no hay tests manuales | 30 |

## Observador (`do-test-e2e-depurar`)

| Regla | Curso |
|---|---|
| **Solo los pasos del test**: recorre la app con `playwright-cli` siguiendo los pasos de su `Test NNN`, sin escenarios nuevos ni casos límite, y escribe lo que la app **hace**, aunque no sea lo esperado | — |
| **Como un usuario**: solo `click`, `fill`, `press`, `selectOption` y `goto` a URLs que el usuario podría teclear. Nada de `evaluate`, API ni BD | 15, 16 |
| **Nombres reales**: apunta en el `.plan.md` los roles y nombres accesibles que ve en el snapshot | 2 |
| **Sin nombre accesible es una discrepancia**: un elemento que el test necesita y no tiene un nombre accesible estable se anota como algo que no coincide, para que lo arregle el corrector | 3 |
| **Trampas**: apunta en el `.plan.md` las esperas, el foco y los formatos que cambian al guardar | 9 |
| **Transformaciones**: si la app cambia lo escrito al guardarlo (mayúsculas, recortado...), lo anota con el valor que muestra | 14 |
| **Errores no esperados**: mira la consola y la red en cada paso. Un `console.error` o una respuesta 5xx que el test no provoca a propósito se anota como algo que no coincide, para que lo arregle el corrector: el fixture de errores haría fallar el `.spec.ts` | 26 |
| **Errores provocados**: anota los errores que el test provoca a propósito (un 4xx de validación), para que el generador los declare en `erroresEsperados` | diseño |
| **Solo datos propios**, como en la especificación | 13, diseño |

## Corrector (`do-test-e2e-depurar` y `do-test-e2e-reparar`)

| Regla | Curso |
|---|---|
| **Arregla la app, nunca el test**: cambia el código para que haga lo que dice el test del anexo (al depurar) o lo que pide el analizador (al reparar) | — |
| **Test que no se puede cumplir**: si el test se contradice o choca con el resto de la especificación y no se arregla con código, no toca nada y lo dice, con lo que hay que cambiar en el test | diseño |
| **Nombres accesibles**: a un elemento sin nombre accesible estable le añade un `aria-label`, o un `data-testid` si no tiene sentido accesible | 3 |
| **La app con el código nuevo**: al acabar, lanza `just stop`, `just build` y `just start` (`start` vuelve cuando la app responde). Si alguna falla, acaba mal (❌) | — |

## Generador (`do-test-e2e-crear` y `do-test-e2e-reparar`)

| Regla | Curso |
|---|---|
| **Nombres del `.plan.md`**: solo usa los roles y nombres del `.plan.md` o los que vea en el snapshot. Nunca los saca del código fuente | 2 |
| **Al reparar**: arregla directamente el `.spec.ts` con lo que le dice el analizador y lo que ve en el snapshot; no toca el `.plan.md`, que queda como historia | diseño |
| **Localizadores**: primero `getByRole(rol, { name })`; después `getByLabel`, `getByText` y `getByTestId`. Nunca XPath, CSS de clases ni `nth()` sin motivo; si `playwright-cli` genera uno, se cambia por `getByRole(...).filter({ hasText })` y se valida con `run-code` | 19 |
| **Aserciones que esperan solas**: `expect(locator).toBeVisible()`, `toHaveText`, `toHaveValue`, `toHaveCount`... Nunca `isVisible()` en un `if` ni `expect(await locator.textContent())` | 20 |
| **Sin esperas fijas**: nada de `waitForTimeout`; se espera a un estado observable | 21 |
| **Todo por la interfaz**: solo acciones de usuario, para hacer, para comprobar **y para preparar**. Nada de `evaluate`, API, `request` ni BD | 15, 16 |
| **Sin mock del backend propio**: solo se simulan servicios externos que en producción ya están tras una frontera (pago, correo...) | 18 |
| **Antes y después, y recargar**: lo que dice «Expected result» se comprueba como dice, recargando, y no con el aviso | 10, 11, 12 |
| **Valor mostrado**: compara con el valor que muestra la app tras guardar (lo anota el observador), con un comentario que explique la transformación | 14 |
| **Datos únicos**: los nombres y códigos que crea llevan `Date.now()` | 22, diseño |
| **Limpia siempre lo creado**, en un `afterEach` y solo por la interfaz: averigua cómo se borra en su sesión de `playwright-cli`. Si la app no deja borrar, no limpia y lo dice en un comentario del `.spec.ts`. La limpieza nunca sustituye a la comprobación | 23, diseño |
| **Solo datos propios**, como en la especificación | 13, diseño |
| **Pasos**: un `test.step('acción → resultado', ...)` por cada paso del `.plan.md`, en vez de comentarios | 24 |
| **Nombre**: el del `test()` es el nombre del `Test NNN` | 25 |
| **Fixture de errores**: importa `test` y `expect` de `fixtures.ts` y declara con `test.use({ erroresEsperados })` los errores provocados que anotó el observador | 26 |
| **Trampas**: las del `.plan.md` van como comentarios en el `.spec.ts` | 9 |
| **No se esconde un fallo**: no se relaja ni se borra una aserción para que pase, ni se añade `test.skip`, `test.fixme` ni reintentos | 27 |
| **Tests inestables**: se busca la espera o el estado compartido que los causa; subir el timeout no es una solución | 29 |

## Verificador (`do-test-e2e-crear` y `do-test-e2e-reparar`)

| Regla | Curso |
|---|---|
| **Solo dictamina**: es un subagente distinto del generador; no toca ningún fichero ni ejecuta tests. Que el test pase no prueba nada | diseño |
| **Fiel al test** (al crear): cada paso del `.plan.md` tiene su acción y cada resultado esperado, su `expect`, sin nada relajado ni condicional | diseño |
| **No se debilita** (al reparar): en el diff cada cambio se explica por el cambio intencionado que dijo el analizador (ninguna aserción se ha quitado, comentado ni relajado sin ese motivo), no hay `test.skip`, `test.fixme` ni `test.fail` y solo cambia ese test | 27 |
| **Borrado** (al reparar): solo vale si el cambio intencionado eliminó la funcionalidad; borrar para esquivar una aserción sobre algo que sigue existiendo se rechaza | diseño |
| **En la duda, no vale** | diseño |

## Analizador (`do-test-e2e-reparar`)

| Regla | Curso |
|---|---|
| **Reproducir antes de decidir**: reproduce el fallo lanzando el `.spec.ts` que falla con `--debug=cli` y parándolo con `playwright-cli` (`pause-at`) en la línea que falla, y mira ahí el snapshot y la consola | 28 |
| **Test o app**: decide, mirando la intención de los cambios en `git log` y `git diff`, si ha cambiado la funcionalidad (el test está desfasado) o la app tiene un error. Si es de la app, no se «reporta»: la arregla el corrector | 28 |
| **Manda la intención**: el test solo está desfasado si un cambio intencionado de la app modificó o eliminó lo que comprueba. Sin ese cambio, el fallo es de la app, aunque cambiar el test sea más fácil | diseño |
| **En la duda, no se toca nada**: si no puede decidir, lo dice con el síntoma y lo que hay a favor de cada cosa, y el skill acaba mal (❌) | diseño |
| **Borrar**: si el cambio intencionado eliminó la funcionalidad que el test comprueba, dice que el test se borra, no que se arregla | diseño |
| **No se esconde un fallo**, como en el generador | 27 |
| **Tests inestables**, como en el generador | 29 |

## Skills de acción (`depurar`, `crear` y `reparar`)

| Regla | Curso |
|---|---|
| **La app**: si `just info` dice que todos los servicios están levantados (`running`), se usa su URL. Si no, `just start`; si falla, acaba mal (❌), sin intentar arrancarla de otra forma | — |
| **Dos fallos seguidos** (solo `crear` y `reparar`): si dentro de una misma ejecución del skill fallan dos ejecuciones seguidas del test, se reinicia la app una vez (`just stop` y `just start`) y se sigue. El reinicio no cuenta como intento | diseño |
| **Tests sueltos**: un test o una carpeta se ejecutan con `npx playwright test <ruta>` desde la carpeta del config, con la URL de `just info` y un `--output` propio; la suite entera, con `just test-online-slow` | diseño |
| **Solo se deja lo que ha salido bien**: si `depurar` acaba mal, borra el `.plan.md`; si `crear` acaba mal, borra el `.spec.ts` | diseño |
| **Ya pasa** (solo `reparar`): antes de nada se ejecuta el test; si pasa, acaba bien sin tocar nada | diseño |
| **Ver fallar el test** (`crear`, y `reparar` cuando arregla el test): con el test en verde, se guarda una copia, se invierte su última aserción, se ejecuta esperando rojo y se restaura la copia. Si sigue en verde, el test no comprueba nada | 31 |
| **Junto a los demás** (`crear`, y `reparar` cuando arregla el test): se ejecuta con los tests de su carpeta, para ver si se pisan los datos | diseño |

## Preparación del proyecto

| Regla | Curso |
|---|---|
| **Fixture de errores**: `fixtures.ts` hace fallar el test con un `console.error` o una respuesta 5xx no esperados, con la opción `erroresEsperados: RegExp[]` | 26 |
| **Sin reintentos**: el `playwright.config.ts` lleva `retries: 0` | 27 |
| **En secuencia**: el `playwright.config.ts` lleva `workers: 1`, porque los tests comparten una sola app y sus datos | diseño |
| **El `justfile`**: si falta, lo crea desde la plantilla, y deja implementadas `build`, `start`, `stop`, `info` y `test-online-slow`. Lo comprueba con `just start`, `just info` y `just test-online-slow` | — |

## Eliminadas

| Curso | Motivo |
|---|---|
| 1 | Como regla sobra: recorrer la app es el papel del observador. Quien escribe la especificación no puede, porque la app aún no existe |
| 17 | Preparar datos por API: todo se hace por la interfaz, como los tests empiezan desde el principio de la app y el observador no puede observar una preparación por API |
| 32 | El informe final: la cobertura está en el anexo («Not covered») y las trampas, en el `.plan.md` y en los comentarios del `.spec.ts` |
