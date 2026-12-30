# Reglas del analizador

Las reglas del analizador, el subagente de `do-test-e2e-reparar` que decide si un fallo es del test o de la app (cómo se lanza el test con `--debug=cli` y se para con `pause-at`, en [`playwright-cli.md`](playwright-cli.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Reproducir antes de decidir**: reproduce el fallo lanzando el `.spec.ts` que falla con `--debug=cli` y parándolo con `playwright-cli` (`pause-at`) en la línea que falla, y mira ahí el snapshot y la consola.
2. **Test o app**: decide, mirando la intención de los cambios en `git log` y `git diff`, si ha cambiado la funcionalidad (el test está desfasado) o la app tiene un error; o, sin que haga falta un cambio intencionado, si el test es demasiado estricto o tautológico. Si es de la app, no se «reporta»: la arregla el corrector.
3. **Manda la intención**: el test solo está desfasado si un cambio intencionado de la app modificó o eliminó lo que comprueba. Sin ese cambio, el fallo es de la app, aunque cambiar el test sea más fácil, salvo en los dos casos siguientes.
4. **Demasiado estricto**: el test falla por algo que el escenario no pide (un texto exacto, un orden, un tiempo). Se relaja solo eso.
5. **Tautológico**: el test falla porque comprueba cómo está hecho el código (una clase de CSS, la estructura del HTML, una petición interna) y no lo que ve la persona. Se reescribe para comprobar el comportamiento del guion (el `.guion.md`).
6. **Con pruebas**: para decir que es demasiado estricto o tautológico da la línea del `.spec.ts` que lo demuestra y cita lo que dice el guion. Si el guion pide lo que falla, o la app no hace algo de lo que pide el guion, no es ninguno de los dos. Si no hay guion y parece uno de los dos, no puede decidir. El guion no se actualiza al reparar: lo que un cambio intencionado ya modificó desde que se creó el test (`git log` del `.spec.ts`) no se le exige al test.
7. **En la duda, no se toca nada**: si no puede decidir, lo dice con el síntoma y lo que hay a favor de cada cosa, y el skill acaba mal (❌).
8. **Borrar**: si el cambio intencionado eliminó la funcionalidad que el test comprueba, dice que el test se borra, no que se arregla.
9. **No se esconde un fallo**: fuera de los casos de arriba, no propone relajar ni borrar una aserción; que así el test pase no es un motivo. Tampoco propone añadir `test.skip`, `test.fixme` ni reintentos.
10. **Tests inestables**: si el fallo es intermitente, busca la espera o el estado compartido que lo causa; subir el timeout no es una solución.
