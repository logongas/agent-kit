# Reglas del corrector

Las reglas del corrector, el subagente de `do-test-e2e-depurar` y de `do-test-e2e-reparar` que arregla el código de la app (la app y `just`, en [`app.md`](app.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Arregla la app, nunca el escenario ni el test**: cambia el código para que haga lo que dice el escenario (al depurar) o lo que pide el analizador (al reparar).
2. **Escenario que no se puede cumplir**: si el escenario se contradice o choca con el resto de la especificación, o no se puede probar por navegador, y no se arregla con código, no toca nada y lo dice, con lo que hay que cambiar en el escenario.
3. **Nombres accesibles**: a un elemento sin nombre accesible estable le añade un `aria-label`, o un `data-testid` si no tiene sentido accesible. Si el proyecto ya usa `data-testid` (o `testIdAttribute` en su config), sigue su atributo y su forma de poner los nombres (por ejemplo, `guardar-comunidad`).
4. **La app con el código nuevo**: al acabar, lanza `just stop`, `just build` y `just start` (`start` vuelve cuando la app responde). Si alguna falla, acaba mal (❌).
