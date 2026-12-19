# Reglas de los escenarios

Las reglas de quien escribe los escenarios que van a ser tests e2e (el bloque `escenario` de human-markdown, con el formato de [`formato.md`](formato.md)): solo dicen **qué probar**. Las aplica `/do-plan` con `k-test-e2e` cargado. Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Punto de vista del usuario**: qué ve, qué pulsa y qué espera ver. Nada de componentes, servicios, endpoints ni selectores.
2. **Todas las entradas**: cada forma de llegar a la funcionalidad (botón, menú, atajo de teclado, URL) tiene su escenario. Todos los escenarios pasan a ser tests, así que no hay una sección de lo que no se prueba.
3. **Cobertura mínima**: el camino feliz, la validación o el error principal, y cancelar o deshacer si existe.
4. **Un escenario, una funcionalidad** (o una sub-funcionalidad), con un nombre que la describa.
5. **El detalle que fija el escenario se respeta**: el escenario puede ser tan detallado como quiera quien lo escribe (un usuario y su contraseña, entrar por el menú y no por la URL, un valor exacto...) y el guion y el test lo cumplen tal cual. Lo que el escenario no dice lo completa el observador.
