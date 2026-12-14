---
description: Las reglas para escribir tests e2e del kit, repartidas por papel (especificación, observador, corrector, generador, analizador, skills y preparación), hechas a partir de las 32 del curso.
sources:
  - resource: reglas.md
---

# Reglas para escribir tests e2e, por papel

Las 32 reglas de [`reglas.md`](reglas.md) son una lista encontrada en
internet: suponen que un mismo agente describe el test, recorre la app y lo
escribe, y en el kit son papeles distintos. Aquí se rehacen para este flujo:
cada regla va al papel que la aplica, y se mantiene, se modifica, se fusiona
con una del diseño o se elimina.

En `k-test-e2e` van **un fichero por papel** (`reglas-especificacion.md`,
`reglas-observador.md`, `reglas-corrector.md`, `reglas-generador.md`,
`reglas-analizador.md`, `reglas-skills.md` y `reglas-preparacion.md`), para
que cada subagente lea solo las suyas. Las reglas se **numeran de nuevo** en
cada fichero, y ni el diseño ni los skills las citan por número, sino por
nombre («el fixture de errores», «ver fallar el test»). La columna «Curso» de
abajo solo sirve para saber de dónde sale cada una.

## Quien escribe la especificación (`spec/spec.test-e2e.md`)

Lo aplica `/do-plan` al escribir el anexo de tests, con `k-test-e2e` cargado.

| Regla | Curso |
|---|---|
| **Punto de vista del usuario**: qué ve, qué pulsa y qué espera ver. Nada de componentes, servicios, endpoints ni selectores | 4 |
| **Todas las entradas**: cada forma de llegar a la funcionalidad (botón, menú, atajo de teclado, URL) tiene su test o va en la sección «Not covered» del anexo con el motivo | 5 |
| **Cobertura mínima**: el camino feliz, la validación o el error principal, y cancelar o deshacer si existe | 6 |
| **Acción y resultado**: cada **When**/**And** de acción va seguido de su **Then** con un resultado observable | 7 |
| **Estado inicial**: «Initial state» solo enumera lo que la app ya trae al arrancar (sus datos iniciales, como los usuarios). Todo lo demás lo crea el test en sus pasos, por la interfaz | 8, 17 |
| **El login es un paso**: si la app tiene login, el test lo hace por la interfaz, como acción con su resultado (**When** they log in as `admin` / **Then** they see «Inicio») | — |
| **Un aviso no prueba nada**: «Expected result» comprueba el cambio desde otra vista, después de recargar. Al borrar, ya no está tras recargar; al editar, el valor nuevo persiste y el antiguo ya no aparece | 10, 11 |
| **Antes y después**: si se espera que aparezca algo, antes se comprueba que no estaba | 12 |
| **Solo datos propios**: los efectos que se comprueban son siempre sobre lo que ha creado el test. Nunca recuentos, contadores ni listados globales, que otro test puede cambiar a la vez | 13, diseño |
| **Datos únicos**: todo nombre o código que crea el test lleva `<timestamp>`, para que se pueda repetir y no choque con otros tests en paralelo | 22, diseño |
| **Un test, una funcionalidad** (o una sub-funcionalidad), con un nombre que la describa | 25 |
| **Lo que no se puede probar** (permisos, un servicio externo, el sistema operativo) va en «Not covered» con el motivo: no hay tests manuales | 30 |

## Observador (`do-test-e2e-depurar`)

| Regla | Curso |
|---|---|
| **Solo los pasos del test**: recorre la app con `playwright-cli` siguiendo los pasos de su `Test NNN`, sin escenarios nuevos ni casos límite, y escribe lo que la app **hace**, aunque no sea lo esperado | 1 (es su papel) |
| **Como un usuario**: solo `click`, `fill`, `press`, `selectOption` y `goto` a URLs que el usuario podría teclear. Nada de `evaluate`, API ni BD | 15, 16 |
| **Nombres reales**: apunta en el `.plan.md` los roles y nombres accesibles que ve en el snapshot | 2 |
| **Sin nombre accesible es una discrepancia**: un elemento que el test necesita y no tiene un nombre accesible estable se anota como algo que no coincide, para que lo arregle el corrector | 3 |
| **Trampas**: apunta en el `.plan.md` las esperas, el foco y los formatos que cambian al guardar | 9 |
| **Transformaciones**: si la app cambia lo escrito al guardarlo (mayúsculas, recortado...), lo anota con el valor que muestra | 14 |
| **Errores provocados**: anota los errores que el test provoca a propósito (un 4xx de validación), para que el generador los declare en `erroresEsperados` | diseño |
| **Solo datos propios**, como en la especificación | 13, diseño |

## Corrector (`do-test-e2e-depurar` y `do-test-e2e-reparar`)

| Regla | Curso |
|---|---|
| **Arregla la app, nunca el test**: cambia el código para que haga lo que dice el test del anexo (al depurar) o lo que pide el analizador (al reparar) | — |
| **Nombres accesibles**: a un elemento sin nombre accesible estable le añade un `aria-label`, o un `data-testid` si no tiene sentido accesible | 3 |
| **La app con el código nuevo**: al acabar, recompila y reinicia la app como diga la wiki (salvo que diga que tiene recarga en caliente) y espera a que responda en la URL. Si no puede, porque la levantó la persona y la wiki no dice cómo, acaba mal (❌) | — |

## Generador (`do-test-e2e-crear` y `do-test-e2e-reparar`)

| Regla | Curso |
|---|---|
| **Nombres del `.plan.md`**: solo usa los roles y nombres del `.plan.md` o los que vea en el snapshot. Nunca los saca del código fuente | 2 |
| **Localizadores**: primero `getByRole(rol, { name })`; después `getByLabel`, `getByText` y `getByTestId`. Nunca XPath, CSS de clases ni `nth()` sin motivo; si `playwright-cli` genera uno, se cambia por `getByRole(...).filter({ hasText })` y se valida con `run-code` | 19 |
| **Aserciones que esperan solas**: `expect(locator).toBeVisible()`, `toHaveText`, `toHaveValue`, `toHaveCount`... Nunca `isVisible()` en un `if` ni `expect(await locator.textContent())` | 20 |
| **Sin esperas fijas**: nada de `waitForTimeout`; se espera a un estado observable | 21 |
| **Todo por la interfaz**: solo acciones de usuario, para hacer, para comprobar **y para preparar**. Nada de `evaluate`, API, `request` ni BD | 15, 16, 17 |
| **Sin mock del backend propio**: solo se simulan servicios externos que en producción ya están tras una frontera (pago, correo...) | 18 |
| **Antes y después, y recargar**: lo que dice «Expected result» se comprueba como dice, recargando, y no con el aviso | 10, 11, 12 |
| **Valor mostrado**: compara con el valor que muestra la app tras guardar (lo anota el observador), con un comentario que explique la transformación | 14 |
| **Datos únicos**: los nombres y códigos que crea llevan `Date.now()` | 22, diseño |
| **Limpia siempre lo creado**, en un `afterEach` y preferiblemente desde la interfaz. La limpieza nunca sustituye a la comprobación | 23, diseño |
| **Solo datos propios**, como en la especificación | 13, diseño |
| **Pasos**: un `test.step('acción → resultado', ...)` por cada paso del `.plan.md`, en vez de comentarios | 24 |
| **Nombre**: el del `test()` es el nombre del `Test NNN` | 25 |
| **Fixture de errores**: importa `test` y `expect` de `fixtures.ts` y declara con `test.use({ erroresEsperados })` los errores provocados que anotó el observador | 26 |
| **Trampas**: las del `.plan.md` van como comentarios en el `.spec.ts` | 9 |
| **No se esconde un fallo**: no se relaja ni se borra una aserción para que pase, ni se añade `test.skip`, `test.fixme` ni reintentos | 27 |
| **Tests inestables**: se busca la espera o el estado compartido que los causa; subir el timeout no es una solución | 29 |

## Analizador (`do-test-e2e-reparar`)

| Regla | Curso |
|---|---|
| **Reproducir antes de decidir**: reproduce el fallo con el seed lanzado con `--debug=cli` y `playwright-cli`, y mira el snapshot y la consola en el paso que falla | 28 |
| **Test o app**: decide, mirando la intención de los cambios en `git log` y `git diff`, si ha cambiado la funcionalidad (el test está desfasado) o la app tiene un error. Si es de la app, no se «reporta»: la arregla el corrector | 28 |
| **No se esconde un fallo**, como en el generador | 27 |
| **Tests inestables**, como en el generador | 29 |

## Skills de acción (`depurar`, `crear` y `reparar`)

| Regla | Curso |
|---|---|
| **La app**: si ya responde en la URL, se usa. Si no, se arranca como diga la wiki, desacoplada (`nohup`, `setsid`). Si la wiki no dice cómo, acaba mal (❌) diciendo que falta en la wiki | — |
| **Dos fallos seguidos**: si dentro de una misma ejecución del skill fallan dos ejecuciones seguidas, se reinicia la app una vez (solo si la arrancó un agente o la wiki dice cómo) y se sigue. El reinicio no cuenta como intento | diseño |
| **Ver fallar el test** (solo `crear`): con el test en verde, se guarda una copia, se invierte su última aserción, se ejecuta esperando rojo y se restaura la copia. Si sigue en verde, el test no comprueba nada | 31 |
| **Junto a los demás** (solo `crear`): se ejecuta con los tests de su carpeta, para ver si se pisan los datos | diseño |

## Preparación del proyecto

| Regla | Curso |
|---|---|
| **Fixture de errores**: `fixtures.ts` hace fallar el test con un `console.error` o una respuesta 5xx no esperados, con la opción `erroresEsperados: RegExp[]` | 26 |
| **Sin reintentos**: el `playwright.config.ts` lleva `retries: 0` | 27 |
| **La app en la wiki**: averigua cómo se arranca la app y en qué URL queda, lo comprueba y lo deja en la wiki | — |

## Eliminadas

| Curso | Motivo |
|---|---|
| 1 | Como regla sobra: recorrer la app es el papel del observador. Quien escribe la especificación no puede, porque la app aún no existe |
| 17 | Preparar datos por API: todo se hace por la interfaz, como los tests empiezan desde el principio de la app y el observador no puede observar una preparación por API |
| 32 | El informe final: la cobertura está en el anexo («Not covered») y las trampas, en el `.plan.md` y en los comentarios del `.spec.ts` |
