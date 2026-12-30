# Cómo se usa `playwright-cli`

Lo leen el observador, el generador y el analizador, que manejan el navegador. Carga también el
skill `playwright-cli` (sus órdenes y sus referencias). Lo hace el propio subagente: no hay una
receta de `just` ni un script del kit.

El mecanismo de `test-generation.md` y `playwright-tests.md` (referencias de `playwright-cli`)
**no funciona tal como está escrito**: este es el que funciona. Donde choca con él, manda este.

La idea: el agente lanza un test de Playwright con `--debug=cli`, que se queda en pausa con la
página viva, se engancha a él con `playwright-cli` y recorre la app. Cada acción imprime su
código Playwright, que es con lo que se escribe el `.spec.ts`. **Nunca se abre la app con
`playwright-cli open`**: siempre se pasa por el test (el seed, o el `.spec.ts` que falla), para
tener lo que prepare. El navegador va headless.

## Los seis pasos

En lo que sigue, `<seed>` es el `seed.spec.ts` (el observador y el generador) o el `.spec.ts` que
falla (el analizador), con la ruta relativa a la carpeta del config.

### 1. Lanzar el test

Desde la carpeta del `playwright.config.ts`, en segundo plano, con la salida en un **log propio**,
con la URL de `just info` en la variable que lea el config (ver [`app.md`](app.md)) y con su propio
`--output`:

```bash
cd <carpeta del playwright.config.ts>
salida=$(mktemp -d); log=$(mktemp)
<VARIABLE>=<url de just info> PLAYWRIGHT_HTML_OPEN=never \
  pnpm exec playwright test <seed> --debug=cli --output="$salida" > "$log" 2>&1 &
pnpm_pid=$!
```

- **Espera el nombre de la sesión** (`tw-XXXX`); tarda 2 o 3 segundos. Con un tope, para no
  quedarte esperando si el test no llega a pausarse:

  ```bash
  for i in $(seq 1 30); do grep -q 'tw-' "$log" && break; sleep 1; done
  sesion=$(grep -o 'tw-[0-9a-f]*' "$log" | head -1)
  ```

  Si no sale ninguna, mira el log: lo normal es que falte el navegador o la variable de la URL, o
  que la app no esté arrancada.
- **Anota los dos PID**: el de `$!` (`pnpm_pid`, es el de `pnpm exec`) y el de su `node` hijo
  (`pgrep -P $pnpm_pid`). Los necesitas en el paso 6.

### 2. Engancharse

```bash
playwright-cli attach tw-XXXX
```

**Todas** las órdenes siguientes llevan `-s=tw-XXXX` (`playwright-cli -s=tw-XXXX snapshot`...).
Sin él, van a la sesión `default`, que no es la del test.

### 3. Llevar el test hasta el final, sin `resume`

**No arranques con `resume`**: el seed acabaría y cerraría el navegador. En su lugar, pausa en la
**última línea con código** del test y pasa esa línea; el test queda en pausa con la página viva y
en el punto de partida:

```bash
playwright-cli -s=tw-XXXX pause-at <seed>:<última línea con código>
playwright-cli -s=tw-XXXX step-over
```

(La «última línea con código» es la del último `await` del test, no la `});` que lo cierra: en un seed de cuatro líneas de test, la del `expect` con el que acaba, por ejemplo `pause-at e2e/seed.spec.ts:5`; cuenta las líneas del seed del proyecto.) Las rutas de `Seed` y `File` del guion son relativas a la raíz del proyecto, y `<seed>` es relativa a la carpeta del config: hay que convertirlas. Desde ahí ya recorres la app: `snapshot`, `find`,
`click`, `fill`, `press`, `select`, `reload`, `eval`, `console`, `requests`... El analizador, en
cambio, para el `.spec.ts` que falla con `pause-at <spec>:<línea que falla>`, y mira ahí el
snapshot y la consola.

### 4. Después de recargar o navegar, otro `snapshot`

Tras `reload`, `goto` o cualquier navegación, **vuelve a hacer `snapshot` o `find`**: los refs
(`e5`...) cambian de prefijo y los antiguos ya no valen.

### 5. Revisar el código generado antes de copiarlo

Cada acción imprime su código Playwright (`await page.getByRole(...).click();`). **Revísalo antes
de copiarlo**: si sale CSS (`li:nth-child(7) > input`), `nth()` o un `getByText` con el texto de los
hijos, cámbialo por `getByRole(...).filter({ hasText })` y **valida el localizador con `run-code`**:

```bash
playwright-cli -s=tw-XXXX run-code "async page => await page.getByRole('listitem').filter({ hasText: 'Ana' }).count()"
```

Tiene que dar el número de elementos que esperas (normalmente 1). Para las aserciones, el código
generado solo captura acciones: usa `playwright-cli --raw generate-locator <ref>`, y `--raw eval` y
`--raw snapshot` para leer el valor que se espera.

### 6. Acabar la sesión con `resume`

```bash
playwright-cli -s=tw-XXXX resume
```

El test del seed termina y el proceso sale solo, con su navegador. No tiene nada que ver con parar
la app. Después **comprueba con `ps` que los dos PID ya no existen** y, si siguen, mátalos por PID:

```bash
ps -p "$pnpm_pid" <pid del node>     # no tienen que salir
kill <pid>                          # solo si siguen
rm -rf "$salida" "$log"
```

**Nunca** cierres con `playwright-cli close` (deja el `playwright test` en pausa para siempre) ni
con `close-all` o `kill-all` (matarían las sesiones de otros).

La carpeta `.playwright-cli/` queda en la carpeta del config; va en el `.gitignore`.

## Lo que manda sobre `test-generation.md`

Las referencias de `playwright-cli` (`test-generation.md`, `playwright-tests.md`) siguen valiendo
para lo que no choque con esto. Donde choca, manda `k-test-e2e`:

- **Nada de `test.fixme`**, `test.skip` ni `test.fail`, ni reintentos: no se esconde un fallo.
- **No se pregunta a la persona** (ni `show --annotate` ni «stop and ask»): lo que no está claro lo
  decide el analizador, o el skill acaba mal (❌) diciendo el motivo.
- **`test.step` en vez de comentarios**: un `test.step('acción → resultado', ...)` por cada paso del
  guion, no `// N. paso`.
- **El fixture de errores**: el `.spec.ts` importa `test` y `expect` de `fixtures.ts`, no de
  `@playwright/test` (ver [`preparar.md`](preparar.md)).
- **El observador no añade escenarios ni casos límite**: solo los pasos de su escenario (el apartado de
  planificación de `test-generation.md` pide mapear casos límite, y aquí no se hace).
- **El observador anota en el guion los errores que el escenario provoca a propósito** (un 4xx de
  validación y lo que escribe en la consola), y el generador los declara con `erroresEsperados`.
- **El apartado «Heal» no se usa.** Si el fallo es del test o de la app lo decide el analizador, y
  el `.spec.ts` lo escribe o lo arregla siempre el generador con sus reglas.
- **Un solo apartado `#### 1.1.` por guion y los nombres** de `**File:**` los fija el guion: el
  generador no elige el nombre.
