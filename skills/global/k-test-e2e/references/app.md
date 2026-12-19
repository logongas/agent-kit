# La app y `just`

Lo leen los skills de acción y todos sus subagentes (observador, corrector, generador, analizador),
quien prepara el proyecto y quien escribe un plan de tareas (los checks que pasan la suite). Carga
también `k-just`: aquí solo está lo que cambia para los e2e.

La app se compila, se arranca, se para y se pasa su suite **solo con `just`**, desde la raíz del
proyecto. Nunca se arranca a mano ni con órdenes sacadas del `package.json`, del `pom.xml` o de la
wiki (salvo al implementar las recetas del `justfile` al preparar el proyecto: ver `k-just`).

## Las recetas que usan los e2e

| Receta | Para qué la usan los e2e |
|---|---|
| `just info` | La URL de la app y si está levantada (`running`). Es la fuente de la verdad |
| `just start` | Arrancar la app si no lo está; vuelve cuando responde y la deja desacoplada |
| `just stop` y `just build` | Reiniciar la app con el código nuevo, después de que el corrector lo cambie |
| `just test-online-slow` | La suite e2e entera: los checks de comprobar del plan, `reparar-todos`, la persona, la CI y la Software Factory |

- **`test-online-slow` no recibe argumentos** y nunca arranca la app: si no está arrancada, falla.
- **El kit no tiene scripts de e2e**, ni hay recetas propias de e2e en el `justfile`: ejecutar un test suelto o llevar la sesión de
  `playwright-cli` es trabajo del agente, no de un script del proyecto.
- **El agente no cambia el `justfile` ni `scripts/`** salvo que la tarea se lo pida expresamente
  (como «Preparar el proyecto para tests e2e»), y nunca para que pase un test.
- Si `just` no está instalado, o una receta que el skill necesita (`info`, `start`, `stop`, `build`
  o `test-online-slow`) falla con `no está implementado`, se dice y se acaba mal (❌): no se
  sustituye por otras órdenes. La excepción es `test-offline-fast` en el check de comprobar de un
  plan de tareas, que se salta (ver [`plan-de-tareas.md`](plan-de-tareas.md)).
- **Los skills de acción no paran la app al acabar**: cada uso posterior mira `just info` antes de
  arrancarla.

## La URL de la app

`just info` escribe un JSON en una línea:

```json
{"services":{"back":{"url":"http://localhost:8080","running":true},"front":{"url":"http://localhost:4200","running":true}}}
```

**La URL de la app es `services.front.url`; si no hay `front`, la de `services.back.url`.** (Con
`jq`: `just info | jq -r '.services.front.url // .services.back.url'`.) Los puertos pueden cambiar
de una máquina a otra (`.env`), así que la URL se pide a `just info` cada vez y nunca se escribe en
un fichero, ni en un check, ni en un `.plan.md`. `info` lista solo los servicios que el proyecto
tiene.

## Antes de usar la app

Antes de usarla, mira `just info`:

- Si **todos** los servicios que lista tienen `running` verdadero (los levantó la persona a mano u
  otro check), úsala tal cual.
- Si no, lanza `just start`. Vuelve cuando la app responde.
- **Si `start` falla (también si está `sin_implementar`), acaba mal (❌)**, sin intentar arrancarla
  de otra forma. Si hace falta saber por qué, el log del servicio está en `.run/<servicio>.log`.

## Después de cambiar el código de la app

Solo lo hace el corrector. Al acabar de cambiar el código, deja la app en marcha **con el código
nuevo**, siempre con estas tres órdenes y en este orden:

```bash
just stop
just build
just start
```

`start` vuelve cuando la app responde. Si alguna falla, acaba mal (❌). No se da por hecho que la
app tenga recarga en caliente: se reinicia siempre así.

## Dos fallos seguidos

Si, dentro de una misma ejecución de `do-test-e2e-crear` o `do-test-e2e-reparar` (un solo test),
**fallan dos ejecuciones seguidas del test**, se reinicia la app **una vez** (`just stop` y
`just start`) y se sigue. El reinicio no cuenta como intento.

- No se aplica en `do-test-e2e-depurar`: no ejecuta tests, y el corrector ya reinicia la app en cada
  vuelta.
- No se aplica entre checks: cada check es un subagente nuevo y el primer ❌ ya para el plan.

## Ejecutar un test suelto o una carpeta

Un test suelto o una carpeta los ejecuta el agente **directamente con `npx playwright test`**
(la suite entera, con `just test-online-slow`):

1. **Desde la carpeta del `playwright.config.ts`** (si no sabes dónde está, léelo del código del
   proyecto: `playwright.config.ts` o `.js`; la wiki del proyecto dice dónde están los e2e).
2. **Con la URL de `just info` en la variable que lea el config** (mira en el config qué variable
   es; la elige cada proyecto).
3. **Con `PLAYWRIGHT_HTML_OPEN=never`**, para que no se abra el informe HTML.
4. **Con su propio `--output=<carpeta temporal nueva>`**. Dos `playwright test` en la misma carpeta
   se pisan `test-results/`: el segundo la vacía y mata al primero. Cada ejecución, también la del
   seed, lleva su propia carpeta y la borra al acabar.

```bash
cd <carpeta del playwright.config.ts>
salida=$(mktemp -d)
<VARIABLE>=<url de just info> PLAYWRIGHT_HTML_OPEN=never npx playwright test <ruta> --output="$salida"
rm -rf "$salida"
```

- `<ruta>` es el `.spec.ts` (por ejemplo, `e2e/comunidades/test-001-alta.spec.ts`) o la carpeta
  (`e2e/comunidades`), relativa a la carpeta del config.
- Con `<VARIABLE>=<url>` en la misma línea que `npx`, la variable solo vale para esa orden.
- El código de salida es 0 solo si todo pasa; si falla, lee la salida de Playwright.
