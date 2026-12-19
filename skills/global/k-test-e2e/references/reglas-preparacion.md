# Reglas de la preparación del proyecto

Las reglas de quien prepara un proyecto para e2e (cómo se hace, con los ejemplos de `playwright.config.ts`, `seed.spec.ts` y `fixtures.ts`, en [`preparar.md`](preparar.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Fixture de errores**: `fixtures.ts` hace fallar el test con un `console.error` o una respuesta 5xx no esperados, con la opción `erroresEsperados: RegExp[]`.
2. **Sin reintentos**: el `playwright.config.ts` lleva `retries: 0`.
3. **En secuencia**: el `playwright.config.ts` lleva `workers: 1`, porque los tests comparten una sola app y sus datos.
4. **El `justfile`**: si falta, lo crea desde la plantilla, y deja implementadas `build`, `start`, `stop`, `info` y `test-online-slow`. Lo comprueba con `just start`, `just info` y `just test-online-slow`.
