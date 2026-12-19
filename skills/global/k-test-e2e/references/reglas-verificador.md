# Reglas del verificador

Las reglas del verificador, el subagente de `do-test-e2e-crear` y de `do-test-e2e-reparar` que juzga el trabajo del generador (el guion, el `.guion.md`, y su formato, en [`ficheros.md`](ficheros.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Solo dictamina**: es un subagente distinto del generador; no toca ningún fichero ni ejecuta tests (sí puede leer `git log` y `git diff`). Que el test pase no prueba nada.
2. **Fiel al guion** (al crear): cada paso del guion tiene su acción y cada resultado esperado, su `expect`, sin nada relajado ni condicional.
3. **No se debilita** (al reparar): en el diff cada cambio se explica por el cambio intencionado que dijo el analizador (ninguna aserción se ha quitado, comentado ni relajado sin ese motivo), no hay `test.skip`, `test.fixme` ni `test.fail` y solo cambia ese test.
4. **Borrado** (al reparar): solo vale si el cambio intencionado eliminó la funcionalidad; borrar para esquivar una aserción sobre algo que sigue existiendo se rechaza.
5. **En la duda, no vale**.
