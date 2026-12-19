# Reglas de los skills de acción

Las reglas de los propios skills de acción (`do-test-e2e-depurar`, `do-test-e2e-crear`, `do-test-e2e-reparar` y `do-test-e2e-reparar-todos`), que orquestan a los subagentes (qué hace cada uno, en [`skills.md`](skills.md); la app y los tests sueltos, en [`app.md`](app.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **La app**: si `just info` dice que todos los servicios están levantados (`running`), se usa su URL. Si no, `just start`; si falla, acaba mal (❌), sin intentar arrancarla de otra forma.
2. **Dos fallos seguidos** (solo `crear` y `reparar`): si dentro de una misma ejecución del skill fallan dos ejecuciones seguidas del test, se reinicia la app una vez (`just stop` y `just start`) y se sigue. El reinicio no cuenta como intento.
3. **Tests sueltos**: un test o una carpeta se ejecutan con `npx playwright test <ruta>` desde la carpeta del config, con la URL de `just info` y un `--output` propio; la suite entera, con `just test-online-slow`.
4. **Solo se deja lo que ha salido bien**: si `depurar` acaba mal, borra el `.guion.md`; si `crear` acaba mal, borra el `.spec.ts`.
5. **Ya pasa** (solo `reparar`): antes de nada se ejecuta el test; si pasa, acaba bien sin tocar nada.
6. **Ver fallar el test** (`crear`, y `reparar` cuando arregla el test): con el test en verde, se guarda una copia, se invierte su última aserción, se ejecuta esperando rojo y se restaura la copia. Si sigue en verde, el test no comprueba nada.
7. **Junto a los demás** (`crear`, y `reparar` cuando arregla el test): se ejecuta con los tests de su carpeta, para ver si se pisan los datos. En `reparar` hay una excepción: si el test reparado pasa y los que fallan en su carpeta ya fallaban antes por ese mismo cambio intencionado (en `reparar-todos` cada uno tiene su propio check), el intento acaba bien; si fallan por otra causa, o falla el reparado, no.
