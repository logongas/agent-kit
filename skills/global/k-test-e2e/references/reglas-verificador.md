# Reglas del verificador

Las reglas del verificador, el subagente de `do-test-e2e-crear` y de `do-test-e2e-reparar` que juzga el trabajo del generador (el guion, el `.guion.md`, y su formato, en [`ficheros.md`](ficheros.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Solo dictamina**: es un subagente distinto del generador; no toca ningún fichero ni ejecuta tests (sí puede leer `git log` y `git diff`). Que el test pase no prueba nada.
2. **Fiel al guion** (al crear): cada paso del guion tiene su acción y cada resultado esperado, su `expect`, sin nada relajado ni condicional.
3. **No se debilita** (al reparar un test desfasado): en el diff cada cambio se explica por el cambio intencionado que dijo el analizador (ninguna aserción se ha quitado, comentado ni relajado sin ese motivo), no hay `test.skip`, `test.fixme` ni `test.fail` y solo cambia ese test.
4. **Relajar o reescribir** (al reparar un test demasiado estricto o tautológico): no hace falta un cambio intencionado, pero solo vale si el test sigue comprobando todo lo que pide el guion y solo ha cambiado lo que el guion no pide (demasiado estricto) o lo que comprobaba cómo está hecho el código (tautológico). Lo comprueba él en el guion y en el test, sin fiarse del analizador. El guion no se actualiza al reparar: lo que un cambio intencionado ya había modificado antes no se le exige al test. Cualquier otra relajación se rechaza, y también si el test fallaba por un error de la app. Tampoco puede haber `test.skip`, `test.fixme` ni `test.fail`, ni cambiar otro test.
5. **Borrado** (al reparar): solo vale si el cambio intencionado eliminó la funcionalidad; borrar para esquivar una aserción sobre algo que sigue existiendo se rechaza.
6. **En la duda, no vale**.
