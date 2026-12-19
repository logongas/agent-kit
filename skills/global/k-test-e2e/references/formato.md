# Formato de los tests e2e (`<plan>.test-e2e.md`)

Lo lee quien escribe una especificación con tests e2e, quien escribe un plan de tareas y, para
entender el test que reciben, el skill `depurar`, el observador y el corrector. Para escribir los tests, lee también
[`reglas-especificacion.md`](reglas-especificacion.md).

## Dónde va

- **En un plan que no se aplica** (especificación, PRD...) van **solo los tests**, en **un único
  fichero** anexo al plan, con el nombre del plan seguido de `.test-e2e.md`, dentro de la carpeta
  del anexo del plan:

  ```
  spec.md
  spec/
  └── spec.test-e2e.md     ← todos los tests de esta especificación
  ```

- **Nunca junto al plan, en la raíz de la carpeta del proyecto**: `planes.py` toma por un plan
  cualquier `.md` de esa raíz y lo propondría como «último plan».
- **Un solo fichero**, no uno por test. Lo revisa la persona: es el contrato de lo que la app
  **debe** hacer.
- Se commitea.
- **Sin plan**, el fichero puede estar donde la persona quiera (ver [`plan-de-tareas.md`](plan-de-tareas.md),
  «Sin plan»).

## Numeración

`Test 001`, `Test 002`... Empieza en 001 **en cada plan**. (En el proyecto el número de cada
fichero es único por carpeta: lo asigna el plan de tareas, ver [`plan-de-tareas.md`](plan-de-tareas.md).)

## Formato

Sin cabecera YAML (es la excepción a la cabecera que `/do-plan` pone a los demás anexos: el fichero
empieza por el primer `# Test 001`) ni sección de precondiciones: todos los tests empiezan desde el principio de la
aplicación, que no tiene por qué tener login. Los nombres de las secciones y de los pasos van **en
inglés**; lo que ve el usuario (pantallas, botones, mensajes), en el idioma de la app.

```markdown
# Test 001 — Alta de un alumno

## Initial state
- <datos de los que parte>

| User | Password | Role |
|---|---|---|
| admin | admin | Administrador |

## Steps
1. **When** they log in as `admin`.
2. **Then** they see «Inicio».
3. **When** they open «Alumnos».
4. **Then** the list does not show «Ana <timestamp>».
5. **When** they press «Nuevo», type «Ana <timestamp>» in «Nombre» and press «Guardar».
6. **Then** ...

## Expected result
- After reloading, the list shows «Ana <timestamp>».

# Not covered
- <entrada o caso que no se prueba>: <motivo>.
```

## Cómo se rellena

- Un `# Test NNN — <nombre>` por test, uno detrás de otro en el mismo fichero. Al final, si hace
  falta, un único `# Not covered` con lo que no se prueba y el motivo de cada cosa.
- **«Initial state»** solo enumera lo que la app **ya trae al arrancar** (sus datos iniciales, como
  los usuarios). Todo lo demás lo crea el test en sus pasos, por la interfaz.
- **La tabla de usuarios** (`User`, `Password`, `Role`) solo si la app tiene login: el login y la
  contraseña de cada usuario que interviene. Sin login, no hay tabla.
- **El login**, si la app lo tiene, es un paso más, hecho por la interfaz (**When** they log in as
  `admin` / **Then** they see «Inicio»).
- Cada **When** o **And** de acción va seguido de su **Then** con un resultado observable.
- Cada test se entiende solo, sin leer los demás.
- Los **nombres reales** de pantallas, botones y mensajes van entre «comillas»; sin selectores ni
  código.
- Cada viñeta de «Expected result» acaba siendo un `expect` del `.spec.ts`: escríbela de forma que
  se pueda comprobar.
- **Datos únicos**: todo nombre o código que crea el test lleva `<timestamp>`, para que el test se
  pueda repetir. Si el campo no admite un timestamp (por ejemplo, un código de 2 dígitos), el test
  elige, al ejecutarse, un valor libre mirando lo que ya hay en la app (por ejemplo, un código del
  20 al 99 que no esté en la tabla), y el resto de los datos lleva `<timestamp>`. No se fija un
  valor en el test: un código fijo falla si una ejecución anterior se quedó a medias sin limpiar.
- **No hay tests manuales**: todo test lo tiene que poder hacer un agente. Lo que no se puede
  probar va en `# Not covered`, con el motivo.
