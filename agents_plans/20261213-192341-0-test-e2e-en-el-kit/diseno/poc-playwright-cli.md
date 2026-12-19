---
description: Prueba de concepto de los tests e2e solo con playwright-cli (sin el MCP de Playwright) - con prueba-bucle-ralph, 3 tests y un observador y un generador por test, en subagentes. Viable, con el mecanismo corregido.
---

# Prueba de concepto: tests e2e solo con `playwright-cli`

Hecha el 2026-12-14 por un subagente para resolver si `playwright-cli` basta
en lugar del servidor MCP `playwright-test` (ver `../diseno.md`). Los ficheros
quedaron en `/tmp/poc-pwcli-RkAH`, que no se conserva; lo que importa está
aquí.

## Montaje

- **App**: `https://github.com/logongas/prueba-bucle-ralph`, una lista de
  tareas en Angular 19 (puerto 4200) con un servidor Spring Boot (puerto 8080)
  y los datos en memoria. El cliente tiene la URL del servidor escrita en el
  código y el CORS solo admite `localhost:4200`.
- **Versiones**: `@playwright/test` 1.66.0, `playwright-cli` 0.1.25 y Node 24.
- **`--debug=cli` existe desde Playwright 1.59.0** (la 1.58.0 solo tiene
  `--debug`, el inspector).
- **Preparación** como dice el §6 del diseño:
  - `playwright.config.ts` con `baseURL` leído de `TEST_E2E_BASE_URL`;
  - `e2e/seed.spec.ts`;
  - `e2e/fixtures.ts` (regla «fixture de errores») con la opción
    `erroresEsperados`;
  - `.gitignore`.
- **Tests**: 3 tests en el formato del §3 (añadir una tarea; completar y
  borrar; tarea vacía, que da un 400). Para cada uno, un subagente observador
  escribió el `.plan.md` y otro generador el `.spec.ts`.

## Resultados

| Test | Observador | Generador | Ejecuciones hasta pasar |
|---|---|---|---|
| 001 añadir tarea | 84 s, 60 k tokens | 101 s, 67 k tokens | 1 |
| 002 completar y borrar | 90 s, 64 k tokens | 75 s, 67 k tokens | 1 |
| 003 tarea vacía (400) | 79 s, 60 k tokens | 80 s, 67 k tokens | 1 |

- **El 001 se hizo solo con la referencia** `test-generation.md`. Los dos
  subagentes cayeron en la trampa del `resume` y la resolvieron solos,
  relanzando el seed.
- **El 002 y el 003 se hicieron con las instrucciones del mecanismo** (abajo).
  No hubo ningún tropiezo, ni siquiera lanzándolos en paralelo de dos en dos.
- **Regla «ver fallar el test»**:
  - Cambiando una aserción por la contraria, el test falla.
  - Con un mutante de la app (añadir sin hacer el POST), fallan el 001 y el
    002.
  - Al restaurar, la suite vuelve a pasar.
- **Suite**:
  - Con `--workers=1 --repeat-each=3`, pasan 12 de 12.
  - Con `--workers=4`, **el 003 falla siempre**. Comprueba que el número de
    tareas no baja, y el 002 borra tareas a la vez. Con `--test` aislado pasa.
- **Procesos**: después de cada subagente no quedó ninguno vivo. La carpeta
  `.playwright-cli/` queda en la carpeta del config.

## Problemas del mecanismo

1. **`resume` después de `attach` mata la sesión**: acaba el seed y cierra el
   navegador. Se resuelve con `pause-at <seed>:<última línea>` y después
   `step-over`.
2. **Todas las órdenes necesitan `-s=tw-XXXX`**; sin él, van a la sesión
   `default`.
3. **Esperar el `tw-XXXX`** es fácil: basta un bucle `until grep -q 'tw-' <log>`.
4. **Parar**: con `resume`, el proceso sale solo. Con `close`, el
   `playwright test` se queda en pausa para siempre. El PID de `$!` es el de
   `npm exec`, no el del `node` hijo.
5. **`test-results/` compartido**: dos `playwright test` en la misma carpeta se
   pisan, y el segundo mató el seed del primero. Se resuelve con `--output`
   propio.
6. **Después de `reload`, los refs cambian** y hay que volver a hacer
   `snapshot`.
7. **El código generado no siempre cumple la regla «localizadores»**: salieron
   `li:nth-child(7) > input` y `getByText` con el texto de los hijos. Los
   generadores lo cambiaron por `getByRole('listitem').filter({ hasText })`.
8. **El navegador va headless.**

## Calidad de los `.spec.ts`

- **Bien en los tres**:
  - Importan de `../fixtures`.
  - Un `test.step` por paso, y locators por rol y nombre.
  - Solo aserciones web-first y ningún `waitForTimeout`.
  - Datos con `Date.now()`.
  - Comprueban el antes, el después y después de recargar.
  - Ningún `skip` ni `fixme`.
- **Defectos**:
  - Ninguno limpia lo que crea (regla «limpia siempre lo creado»).
  - El 003 depende de recuentos globales (regla «solo datos propios») y está
    al límite de la regla «aserciones que esperan solas» (`innerText()`,
    `expect.poll`).
  - Los generadores repiten el `page.goto('/')` del seed.

Ejemplo, el `.spec.ts` del 001 (sin comentarios):

```ts
// spec: e2e/tareas/test-001-anadir-tarea.plan.md
// seed: e2e/seed.spec.ts
import { test, expect } from '../fixtures';

test.describe('Tareas', () => {
  test('test-001-anadir-tarea', async ({ page }) => {
    const texto = `Comprar pan ${Date.now()}`;
    const tarea = page.getByRole('listitem').filter({ hasText: texto });
    const campo = page.getByRole('textbox', { name: 'Escribe una tarea nueva' });

    await test.step('abrir la aplicación → se ve el encabezado «Lista de tareas»', async () => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: 'Lista de tareas' })).toBeVisible();
    });
    await test.step('comprobar la lista → no hay ninguna tarea con el texto nuevo', async () => {
      await expect(tarea).toHaveCount(0);
    });
    await test.step('escribir la tarea y pulsar «Añadir tarea» → aparece pendiente en la lista', async () => {
      await campo.fill(texto);
      await page.getByRole('button', { name: 'Añadir tarea' }).click();
      await expect(tarea).toHaveCount(1);
      await expect(tarea.getByRole('checkbox')).toBeVisible();
      await expect(tarea.getByRole('button', { name: 'Borrar' })).toBeVisible();
      await expect(tarea.getByRole('checkbox')).not.toBeChecked();
    });
    await test.step('comprobar el campo de texto → está vacío', async () => {
      await expect(campo).toBeEmpty();
    });
    await test.step('recargar la página → la tarea sigue en la lista sin marcar', async () => {
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: 'Lista de tareas' })).toBeVisible();
      await expect(tarea).toHaveCount(1);
      await expect(tarea.getByRole('checkbox')).not.toBeChecked();
    });
  });
});
```

## Conclusión

Usar solo `playwright-cli` es viable, siempre que `k-test-e2e` explique el
mecanismo correcto (está en el §8 del diseño). Cada papel cuesta unos
60-67 k tokens y 75-100 s.

Lo que cambia en el diseño:

- un `--output` propio en cada ejecución;
- `crear` ejecuta también los tests de su carpeta (regla «junto a los
  demás») y hace la regla «ver fallar el test»;
- el fixture lleva `erroresEsperados`;
- `@playwright/test` 1.59.0 o posterior;
- y dos reglas nuevas: «solo datos propios» y «limpia siempre lo creado».

Las reglas citadas son las de [`reglas-por-papel.md`](reglas-por-papel.md).

Aparte: en la máquina había unos 76 procesos `run-test-mcp-server` vivos, de
sesiones anteriores. Es otro argumento contra el MCP.
