# Reglas del observador

Las reglas del observador, el subagente de `do-test-e2e-depurar` que recorre la app con `playwright-cli` siguiendo un test y escribe el `.plan.md` (ver [`playwright-cli.md`](playwright-cli.md) y [`ficheros.md`](ficheros.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Solo los pasos del test**: recorre la app con `playwright-cli` siguiendo los pasos de su `Test NNN`, sin escenarios nuevos ni casos límite, y escribe lo que la app **hace**, aunque no sea lo esperado.
2. **Como un usuario**: para **actuar** sobre la app, solo `click`, `fill`, `press`, `selectOption` y `goto` a URLs que el usuario podría teclear. Nada de `evaluate`, API ni BD para hacer, preparar o forzar un estado. Leer sí se puede: `eval`, `console`, `requests` y `run-code` de `playwright-cli` valen para leer valores (lo que muestra un campo, un estado, la consola, la red) y para validar localizadores, sin cambiar nada en la app.
3. **Nombres reales**: apunta en el `.plan.md` los roles y nombres accesibles que ve en el snapshot.
4. **Sin nombre accesible es una discrepancia**: un elemento que el test necesita y no tiene un nombre accesible estable se anota como algo que no coincide, para que lo arregle el corrector.
5. **Trampas**: apunta en el `.plan.md` (en `**Notes:**`) las esperas, el foco y los formatos que cambian al guardar.
6. **Cómo se borra lo que crea el test**: si lo ve en la app (el botón o el menú que borra lo creado y su confirmación), lo anota en `**Notes:**` («Para limpiar: …») para que el generador limpie con ello. Lo averigua sin tocar nada que el test no haya creado; si la app no deja borrar, lo anota.
7. **Transformaciones**: si la app cambia lo escrito al guardarlo (mayúsculas, recortado...), lo anota con el valor que muestra.
8. **Errores no esperados**: mira la consola y la red en cada paso y anota los `console.error` y las respuestas 4xx y 5xx que ve. Los que el test no provoca a propósito son discrepancias: se anotan como algo que no coincide, para que los arregle el corrector al depurar, porque el fixture de errores haría fallar el `.spec.ts`.
9. **Errores provocados**: de los que ve, marca los que el test provoca a propósito (los 4xx de validación) con el texto que dejan en la consola, para que el generador los declare en `erroresEsperados`.
10. **Solo datos propios**: los efectos que se comprueban son siempre sobre lo que ha creado el test. Nunca recuentos, contadores ni listados globales, que otro test puede cambiar.
11. **Qué devuelve**: al acabar, además del `.plan.md`, devuelve al skill la lista «No coincide» con las discrepancias de las reglas anteriores (o dice que no hay ninguna). Las discrepancias no se escriben en el `.plan.md`.
12. **Datos únicos**: al recorrer la app escribe valores reales únicos (con la hora), y en el `.plan.md` deja `<timestamp>` donde el test lo lleva. Si el test elige un valor libre porque el campo no admite timestamp (por ejemplo, un código de 2 dígitos), lo anota en `**Notes:**` junto con lo que ha mirado en la app para elegirlo.
13. **Recarga que pide el resultado**: si «Expected result» pide comprobar tras recargar o desde otra vista y los pasos del test no lo dicen, el `.plan.md` lleva ese paso (recargar y comprobar), para que el generador lo escriba. Lo anota en el `.plan.md`, no como discrepancia: el test no se cambia.
