# Preparar un proyecto que no tiene e2e

Lo lee quien prepara un proyecto para e2e (el agente que aplica el check «Preparar el proyecto para
tests e2e», o el agente al que la persona se lo pide sin plan) y el generador (para usar
`fixtures.ts`). Carga también `k-just` y lee [`ficheros.md`](ficheros.md), [`app.md`](app.md) y
[`reglas-preparacion.md`](reglas-preparacion.md).

No hay ningún script que compruebe la instalación ni que la haga: lo que falte lo ve el agente al
leer el proyecto y al ejecutar. Como no hay servidor MCP que arrancar, **después de preparar no
hace falta abrir una sesión nueva**: las fases siguientes siguen seguidas.

## Qué se hace

1. **El `justfile`.** Si el proyecto no lo tiene, créalo desde la plantilla de `k-just` (ver su
   «Crear el `justfile`»). Deja implementadas `build`, `start`, `stop`, `info` y
   `test-online-slow`; las demás pueden seguir con `sin_implementar`. Es una de las ocasiones en
   que `k-just` deja cambiar el `justfile` y `scripts/`. Mira abajo cómo es `test-online-slow`.
2. **`@playwright/test`** como dependencia de desarrollo, **la última versión**
   (`pnpm add --save-dev @playwright/test@latest`: 1.59.0 es la primera con
   `pnpm exec playwright test --debug=cli`, pero con ella `playwright-cli attach` falla), en la carpeta
   donde vaya el config. Y el navegador: `pnpm exec playwright install chromium`.
3. **`playwright.config.ts`** donde consideres que es su sitio (la raíz, `front/`...; si el
   proyecto tiene un `package.json` de front, normalmente allí). Con `baseURL` leído de una
   variable de entorno, `retries: 0` y `workers: 1`.
4. **`seed.spec.ts`** en la carpeta de los e2e.
5. **`fixtures.ts`** en la carpeta de los e2e, con el fixture de errores.
6. **`.gitignore`** con lo que no se commitea.
7. **Comprobar** que todo funciona.

La carpeta de los e2e es la que dice el check. Si no hay plan, la eliges tú donde la arquitectura de
la app diga que van los tests e2e.

## `playwright.config.ts`

La variable de entorno con la URL la elige el proyecto: no hay un nombre fijo del kit. La ponen
quien lanza Playwright (`scripts/test-online-slow.sh`, los skills de acción al ejecutar un test
suelto y al lanzar el seed). `pnpm exec playwright test` no tiene ninguna opción para la URL base.

```ts
import { defineConfig, devices } from '@playwright/test';

// La URL de la app la pone quien lanza Playwright, en la variable que elige el proyecto (aquí E2E_BASE_URL).
const baseURL = process.env['E2E_BASE_URL'];  // con corchetes: vale también si el tsconfig tiene noPropertyAccessFromIndexSignature
if (!baseURL) {
  throw new Error('Falta E2E_BASE_URL: pon la URL de "just info" (la de front, o la de back si no hay front)');
}

export default defineConfig({
  testDir: './e2e',
  // Los tests se ejecutan en secuencia: comparten una sola app y sus datos.
  fullyParallel: false,
  workers: 1,
  // Un reintento esconde un fallo.
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
```

`testDir` es la carpeta de los e2e, relativa a donde está el config. `getByTestId` busca por defecto el atributo `data-testid`: si el proyecto ya usa otro (por ejemplo `data-pw`), se declara en `use` con `testIdAttribute: 'data-pw'` y los agentes leen y usan ese; si no usa ninguno, no se pone nada.

## `seed.spec.ts`

Lleva la página al punto de partida de todos los tests: basta con ir al principio de la app y
comprobar que ha cargado (por ejemplo, con su encabezado). Es lo que lanza el agente con
`--debug=cli` antes de explorar o de generar.

```ts
import { test, expect } from './fixtures';

test('seed', async ({ page }) => {
  await page.goto('/');
  // Pon aquí el encabezado (o algo que solo se vea cuando la app ha cargado) de la app.
  await expect(page.getByRole('heading', { level: 1, name: 'Título de la aplicación' })).toBeVisible();
});
```

Debe tener **una última línea con código** (la del `expect`): la sesión de `playwright-cli` se
para ahí (ver [`playwright-cli.md`](playwright-cli.md)). No hagas login en el seed: el login es un
paso más de cada test.

## `fixtures.ts` (el fixture de errores)

Hace fallar un test si hay un `console.error` o una respuesta 5xx que no se esperan. Todos los
`.spec.ts` importan `test` y `expect` de aquí, nunca de `@playwright/test`. Tiene una opción,
`erroresEsperados: RegExp[]`, que se usa con `test.use`, para los errores que el test provoca a
propósito. Por ejemplo, un 400 de validación escribe en la consola «Failed to load resource: the
server responded with a status of 400 ()» (el navegador deja los paréntesis vacíos, sin «Bad
Request»).

```ts
import { test as base, expect } from '@playwright/test';

type Opciones = { erroresEsperados: RegExp[] };

export const test = base.extend<Opciones>({
  // Errores que el test provoca a propósito. Se declaran con test.use({ erroresEsperados: [/.../] }).
  erroresEsperados: [[], { option: true }],

  page: async ({ page, erroresEsperados }, use) => {
    const errores: string[] = [];
    const esperado = (texto: string) => erroresEsperados.some((patron) => patron.test(texto));

    // Se engancha antes de que el test use la página.
    page.on('console', (mensaje) => {
      if (mensaje.type() === 'error' && !esperado(mensaje.text())) {
        errores.push(`console.error: ${mensaje.text()}`);
      }
    });
    page.on('response', (respuesta) => {
      if (respuesta.status() >= 500) {
        const texto = `${respuesta.status()} ${respuesta.request().method()} ${respuesta.url()}`;
        if (!esperado(texto)) {
          errores.push(`respuesta 5xx: ${texto}`);
        }
      }
    });

    await use(page);

    // Al final: si hubo errores que el test no esperaba, falla.
    expect(errores, 'console.error o respuestas 5xx no esperados').toEqual([]);
  },
});

export { expect };
```

- Cada patrón de `erroresEsperados` se prueba contra el texto del `console.error` y contra
  `<estado> <MÉTODO> <url>` de la respuesta 5xx (por ejemplo, `500 GET http://localhost:8080/x`).
  Un 5xx deja las dos cosas (la respuesta y un `console.error` «Failed to load resource... 500»),
  así que `/500/` basta para declararlo.
- Cómo se declara en un `.spec.ts`, para un test que provoca un 400 de validación:

  ```ts
  import { test, expect } from '../fixtures';

  test.use({ erroresEsperados: [/400/] });

  test('test-004-codigo-mal-formado', async ({ page }) => {
    // ...
  });
  ```

  Si solo lo provoca un test del fichero, el `test.use` va dentro de un `test.describe` con ese
  test.
- Los errores se enganchan **antes** de que el test use la página (por eso es un fixture de `page`)
  y se comprueban **al final**.

## `test-online-slow`

El script `scripts/test-online-slow.sh` pasa la suite entera. Sin argumentos, como todas las
recetas del contrato. Sabe la URL (la misma de `info`: la de `front`, o la de `back` si no hay),
lanza `pnpm exec playwright test` desde la carpeta del config con su propio `--output` y
`PLAYWRIGHT_HTML_OPEN=never`, y sale con 0 solo si todo pasa. **Nunca arranca la app**
(`exigir_app_arrancada`). Ejemplo, sobre la plantilla de `k-just` (la carpeta del config es
`front/`):

```bash
#!/usr/bin/env bash
# Tests e2e y de integración, con guion. Necesita la app arrancada: no la arranca.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

exigir_app_arrancada

salida=$(mktemp -d)
trap 'rm -rf "$salida"' EXIT
cd "$(dirname "$0")/../front"   # la carpeta del playwright.config.ts
E2E_BASE_URL="$front_url" PLAYWRIGHT_HTML_OPEN=never pnpm exec playwright test --output="$salida"
```

## `.gitignore`

Añade, si no está ya, al `.gitignore` del proyecto (sin barra inicial, así vale desde cualquier
carpeta):

```
test-results/
playwright-report/
blob-report/
.playwright-cli/
.run/
.env
```

(`.run/` y `.env` los añade también `k-just` al crear el `justfile`.)

## Cómo se comprueba

1. `pnpm exec playwright --version` (desde la carpeta del config) dice la última versión (como mínimo 1.59.0).
2. `just start` y `just info`: todos los servicios con `running` verdadero.
3. `just test-online-slow`: pasa, con solo el seed.
4. Si el proyecto ya tenía tests unitarios, que no recojan los `.spec.ts` de e2e (por ejemplo, un
   `pnpm test` que ejecute todo `*.spec.ts` del proyecto): si los recogen, se excluye la carpeta de
   los e2e en su configuración.

No hace falta parar la app al acabar: cada check posterior mira `just info` antes de usarla.

Si `playwright-cli attach` da un error como `Cannot read properties of undefined (reading 'tools')`,
la versión de `@playwright/test` es demasiado antigua para el `playwright-cli` instalado: sube
`@playwright/test` a la última (`pnpm add --save-dev @playwright/test@latest`) y vuelve a
instalar el navegador (`pnpm exec playwright install chromium`).
