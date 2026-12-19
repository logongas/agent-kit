# Reglas del analizador

Las reglas del analizador, el subagente de `do-test-e2e-reparar` que decide si un fallo es del test o de la app (cómo se lanza el test con `--debug=cli` y se para con `pause-at`, en [`playwright-cli.md`](playwright-cli.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Reproducir antes de decidir**: reproduce el fallo lanzando el `.spec.ts` que falla con `--debug=cli` y parándolo con `playwright-cli` (`pause-at`) en la línea que falla, y mira ahí el snapshot y la consola.
2. **Test o app**: decide, mirando la intención de los cambios en `git log` y `git diff`, si ha cambiado la funcionalidad (el test está desfasado) o la app tiene un error. Si es de la app, no se «reporta»: la arregla el corrector.
3. **Manda la intención**: el test solo está desfasado si un cambio intencionado de la app modificó o eliminó lo que comprueba. Sin ese cambio, el fallo es de la app, aunque cambiar el test sea más fácil.
4. **En la duda, no se toca nada**: si no puede decidir, lo dice con el síntoma y lo que hay a favor de cada cosa, y el skill acaba mal (❌).
5. **Borrar**: si el cambio intencionado eliminó la funcionalidad que el test comprueba, dice que el test se borra, no que se arregla.
6. **No se esconde un fallo**: no propone relajar ni borrar una aserción para que el test pase, ni añadir `test.skip`, `test.fixme` ni reintentos.
7. **Tests inestables**: si el fallo es intermitente, busca la espera o el estado compartido que lo causa; subir el timeout no es una solución.
