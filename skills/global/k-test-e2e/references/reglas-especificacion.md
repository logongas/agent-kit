# Reglas de la especificación

Las reglas de quien escribe la especificación con tests e2e (el anexo `<plan>.test-e2e.md`, con el formato de [`formato.md`](formato.md)); las aplica `/do-plan` con `k-test-e2e` cargado. Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **Punto de vista del usuario**: qué ve, qué pulsa y qué espera ver. Nada de componentes, servicios, endpoints ni selectores.
2. **Todas las entradas**: cada forma de llegar a la funcionalidad (botón, menú, atajo de teclado, URL) tiene su test o va en la sección «Not covered» del anexo con el motivo.
3. **Cobertura mínima**: el camino feliz, la validación o el error principal, y cancelar o deshacer si existe.
4. **Acción y resultado**: cada **When**/**And** de acción va seguido de su **Then** con un resultado observable.
5. **Estado inicial**: «Initial state» solo enumera lo que la app ya trae al arrancar (sus datos iniciales, como los usuarios). Todo lo demás lo crea el test en sus pasos, por la interfaz.
6. **El login es un paso**: si la app tiene login, el test lo hace por la interfaz, como acción con su resultado (**When** they log in as `admin` / **Then** they see «Inicio»).
7. **Un aviso no prueba nada**: «Expected result» comprueba el cambio desde otra vista, después de recargar. Al borrar, ya no está tras recargar; al editar, el valor nuevo persiste y el antiguo ya no aparece.
8. **Antes y después**: si se espera que aparezca algo, antes se comprueba que no estaba.
9. **Solo datos propios**: los efectos que se comprueban son siempre sobre lo que ha creado el test. Nunca recuentos, contadores ni listados globales, que otro test puede cambiar.
10. **Datos únicos**: todo nombre o código que crea el test lleva un `<timestamp>`, para que se pueda repetir y no choque con los datos de otros tests. Si el campo no lo admite (por ejemplo, un código de 2 dígitos), el test elige, al ejecutarse, un valor libre mirando lo que ya hay en la app (por ejemplo, un código del 20 al 99 que no esté en la tabla), y el resto de los datos lleva `<timestamp>`. La especificación no fija ese valor: un código fijo falla si una ejecución anterior se quedó a medias sin limpiar.
11. **Un test, una funcionalidad** (o una sub-funcionalidad), con un nombre que la describa.
12. **Lo que no se puede probar** (permisos, un servicio externo, el sistema operativo) va en «Not covered» con el motivo: no hay tests manuales.
