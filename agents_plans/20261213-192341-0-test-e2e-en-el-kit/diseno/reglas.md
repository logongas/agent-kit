---
description: Las 32 reglas para escribir tests e2e del curso, copiadas literalmente; son la fuente histórica de las del kit, que están en reglas-por-papel.md.
---

# Reglas para escribir tests e2e (texto original del curso)

Copiadas tal cual de la sección «6. Cómo tiene que escribir los tests la
skill» de <https://logongas.es/doku.php?id=cursos:sdd:14-test-e2e>. Son la
**fuente histórica**: no encajan tal cual con el flujo del kit, y las reglas
que valen, rehechas y repartidas por papel, están en
[`reglas-por-papel.md`](reglas-por-papel.md). Este fichero no se cambia.

```markdown
# Reglas para escribir tests e2e

## A. Antes de escribir: mira la app real
1. Antes de describir el test, abre la app levantada con playwright-cli y recorre la funcionalidad a mano. Saca un snapshot ARIA de cada pantalla que intervenga.
2. Usa solo roles y nombres accesibles que hayas visto en el snapshot. No te inventes selectores ni los saques del código fuente.
3. Si un elemento no tiene un nombre accesible estable, no lo localices por CSS ni por posición. Añade un `aria-label` (o `data-testid` si no tiene sentido accesible) en la app y avísalo.

## B. La descripción del test
4. Escribe la descripción desde el punto de vista del usuario: qué ve, qué pulsa y qué espera ver. Nada de componentes, servicios ni endpoints.
5. Enumera todas las formas que tiene el usuario de llegar a la funcionalidad (botón, menú, atajo de teclado, URL directa). Cada una tiene su test o se justifica por qué no.
6. Cubre como mínimo: el camino feliz, la validación o error principal, y cancelar o deshacer si existe.
7. Escribe cada paso como "acción → resultado observable". Un paso sin resultado observable no es un paso de test.
8. Indica las precondiciones (datos que deben existir o no existir) y cómo se garantizan.
9. Apunta las trampas que encuentres al recorrerla a mano (esperas, foco, formatos que cambian al guardar). Pasarán a comentarios en el test.

## C. Qué cuenta como comprobación
10. Un mensaje de éxito (toast, "Guardado") no prueba nada. Después de cualquier cambio, comprueba el resultado desde otra vista: recarga, vuelve al listado y abre el registro de nuevo.
11. Al borrar, comprueba que ya no está en el listado después de recargar. Al editar, comprueba que el valor nuevo persiste y el antiguo ya no aparece.
12. Comprueba el estado antes y después de la acción. Si compruebas "aparece X", demuestra antes que X no estaba.
13. Si la funcionalidad tiene efectos secundarios visibles para el usuario (fichero descargado, contador que cambia, otro listado que se actualiza), compruébalos también.
14. Compara con el valor que la app muestra tras guardar (normalizado, en mayúsculas, recortado…), no con lo que escribiste, si la app lo transforma. Documenta esa transformación en un comentario.

## D. Camino del usuario, sin atajos
15. Dentro del test, actúa solo como un usuario: `click`, `fill`, `press`, `selectOption`, `goto` a URLs que el usuario podría teclear.
16. Nunca uses `page.evaluate`, llamadas a la API, `request.post` ni acceso a BD para ejecutar la acción que estás probando ni para comprobar su resultado.
17. Solo se permite preparar datos por API o fixture en el `beforeEach`/fixture, antes de que empiece el recorrido del usuario, y solo si preparar ese dato por UI no es lo que se está probando.
18. No mockees el backend propio. Solo mockea servicios externos que en producción ya están detrás de una frontera (pasarela de pago, email…).

## E. Código Playwright
19. Localiza con `getByRole(rol, { name })` como primera opción; después `getByLabel`, `getByText`, `getByTestId`. Nunca XPath, ni CSS de clases, ni `nth()` por posición sin motivo.
20. Usa aserciones web-first que esperan solas: `await expect(locator).toBeVisible()`, `toHaveText`, `toHaveValue`, `toHaveCount`, `not.toBeVisible`. Nunca `isVisible()` en un `if` ni `expect(await locator.textContent())`.
21. Nunca uses `waitForTimeout` ni esperas fijas. Espera por un estado observable (`toBeEnabled`, `toBeHidden`, `waitForResponse` si no hay nada visible).
22. Cada test es independiente: no depende del orden ni de datos que creó otro test. Usa datos únicos (`Cliente ${Date.now()}`) para no chocar con ejecuciones en paralelo.
23. Limpia los datos que creaste, preferiblemente desde la UI o en un `afterEach`. La limpieza nunca sustituye a la comprobación.
24. Usa `test.step('acción → resultado', …)` con los pasos de la descripción, para que el informe se lea igual que la descripción.
25. Un test, una funcionalidad o sub-funcionalidad. Nombre descriptivo: `crear cliente › NIF inválido muestra error y no guarda`.
26. Añade un fixture o `afterEach` que haga fallar el test si hubo `console.error` o respuestas 5xx no esperadas.

## F. Cuando el test falla
27. No relajes ni borres una aserción para que pase. No añadas `test.skip`, `test.fixme` ni reintentos para esconder un fallo.
28. Reproduce los pasos a mano con playwright-cli sobre la app levantada, mira el snapshot y la consola en el paso que falla, y decide: el test está mal (corrígelo) o la app está mal (repórtalo como bug, no lo tapes en el test).
29. Si un test es inestable (flaky), busca la espera o el estado compartido que lo causa. Subir el timeout no es una solución.
30. Si una entrada o un paso no se puede probar (permisos, servicio externo, SO), dilo explícitamente en el informe con el motivo. No la des por cubierta porque otra entrada pasó.

## G. Entrega
31. Ejecuta el test y comprueba que pasa. Después rompe a propósito lo que comprueba (comenta la línea que guarda, cambia el texto esperado) y comprueba que falla. Un test que nunca has visto fallar no demuestra nada.
32. En el informe final indica: qué sub-funcionalidades y entradas cubre, cuáles no y por qué, y las trampas que dejaste comentadas.
```

Las que más falla un agente, según el curso:

- **10**: el *toast* de «Guardado» no prueba nada; hay que recargar y mirarlo.
- **16**: nada de atajos por la API para hacer o comprobar la acción.
- **27**: no se relaja una aserción para que pase.
- **31**: un test que no se ha visto fallar no demuestra nada.

Ejemplo del curso de lo que tiene que salir:

```typescript
test('borrar cliente › desaparece del listado tras recargar', async ({ page }) => {
  const nombre = `Cliente ${Date.now()}`;
  await crearClientePorApi(nombre); // preparación: permitido (regla 17)

  await test.step('abrir listado → el cliente aparece', async () => {
    await page.goto('/clientes');
    await expect(page.getByRole('row', { name: nombre })).toBeVisible(); // antes (regla 12)
  });

  await test.step('borrar y confirmar → el diálogo se cierra', async () => {
    await page.getByRole('row', { name: nombre }).getByRole('button', { name: 'Eliminar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  await test.step('recargar → el cliente ya no está', async () => {
    await page.reload(); // no basta con el toast (regla 10)
    await expect(page.getByRole('row', { name: nombre })).toHaveCount(0);
  });
});
```
