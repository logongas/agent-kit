---
description: Tarea 21 de la Fase 3 - página Pendiente de decidir (features/pendiente/paginas) con los supuestos y las preguntas abiertas y el destacado de S-nn/Q-nn al llegar, y pendiente.routes.ts.
---

# 21 · Página Pendiente

## Objetivo

`/pendiente[/:id]`: lo que se ha supuesto y lo que hay que responder, con `mlt-pendiente-item` en dos listas. No es una vista partida. `:id` es un `S-nn` o un `Q-nn`: se hace `flash` de su fila.

## Ficheros a crear

- `front/src/app/features/pendiente/paginas/pendiente.routes.ts`
- `front/src/app/features/pendiente/paginas/pendiente-pagina/pendiente-pagina.{ts,html,spec.ts}`

## Contrato

```ts
// pendiente.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('id'), title: 'Pendiente de decidir', loadComponent: () => import('./pendiente-pagina/pendiente-pagina').then((m) => m.PendientePagina) }];
```

`PendientePagina` (inyecta `SpecService`, `FlashService`): `readonly id = input<string>();` `effect(() => flash.destacar(this.id()))` (un id que no existe no hace nada: `FlashService` se rinde).

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Pendiente de decidir">Lo que Claude ha <b>supuesto</b> sin preguntarte y lo que necesita que <b>respondas</b>. Mientras quede algo aquí, la spec no está cerrada. Cada decisión se envía a Claude, que la lleva a su sitio en la spec y la quita de esta lista.</mlt-titulo>
  <mlt-titulo [nivel]="2" titulo="Supuestos" />
  @if (spec.m.supuestos.length) { <mlt-tarjeta> @for (s of spec.m.supuestos; track s.id) { <mlt-pendiente-item [pendiente]="s" /> } </mlt-tarjeta> } @else { <mlt-nota>No queda ningún supuesto por confirmar.</mlt-nota> }
  <mlt-titulo [nivel]="2" titulo="Preguntas abiertas" />
  @if (spec.m.preguntas.length) { <mlt-tarjeta> @for (q of spec.m.preguntas; track q.id) { <mlt-pendiente-item [pendiente]="q" /> } </mlt-tarjeta> } @else { <mlt-nota>No queda ninguna pregunta por responder.</mlt-nota> }
</mlt-pagina>
```

- `mlt-pendiente-item` (Fase 2) pone `id="S-nn"/"Q-nn"` y `data-ask`, y envía la decisión con `PeticionService` (`POST /api/Peticion`; sin back en el navegador mostrará el error con `mlt-mensajes` y no marcará nada).
- El contexto de la petición usa `document.title` (la ruta pone `title: 'Pendiente de decidir'`; no cambiar el texto sin avisar: el robot de la Fase 4 lo lee).

## Referencia del prototipo

`A-explorador.html`: `head('Pendiente de decidir', …)` (línea 980), `RENDER.pendiente` (≈ 979-1019), `OPEN.pendiente` (≈ 1127). Capturas `A-explorador_pendiente.png`.

## Criterios de aceptación

- `/pendiente` enseña las dos listas; `/pendiente/S-02` hace scroll y `flash` de esa fila; una lista vacía enseña su mensaje del prototipo.

## Tests esperados

`pendiente-pagina.spec.ts`: se crea con `setInput('id', 'S-01')`, `{ m }` con un supuesto y una pregunta, falsos de `PendienteService`/`PeticionService` (como `pendiente-item.spec.ts`) y de `FlashService`; `provideRouter([])`; pinta un `mlt-pendiente-item` por pendiente y los mensajes de lista vacía.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22).
