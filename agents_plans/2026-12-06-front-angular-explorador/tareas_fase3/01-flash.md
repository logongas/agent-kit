---
description: Tarea 01 de la Fase 3 - core/navegacion/flash.service (FlashService.destacar) y la clase global g--flash, el destacado temporal de un elemento al llegar por URL.
---

# 01 · `FlashService` y `g--flash`

## Objetivo

Port de `flash(node)` del prototipo: al llegar a `/requisitos/R-05`, `/reglas/VAL-04`, `/casos/ESC-11` o `/pendiente/S-02` se hace scroll hasta la
fila y se destaca un instante. Es un servicio de `core/` (sin interfaz propia) y una clase global de SASS.

## Ficheros a crear o modificar

- Crear `front/src/app/core/navegacion/flash.service.ts` (y `flash.service.spec.ts`, lo escribe el paso de tests).
- Crear `front/src/styles/s06_global/_g-flash.scss` y añadir `@forward "g-flash";` en `front/src/styles/s06_global/_index.scss`.
  Leer antes `agents_wiki/front/sistema-diseno/globales.md` (y `_g-color.scss` como ejemplo de un global con `!important`).

## Contrato

```ts
@Injectable({ providedIn: 'root' })
export class FlashService {
  /** Hace scroll hasta el elemento con ese `id` y lo destaca un instante. No hace nada sin `id` o si el elemento no aparece. */
  destacar(id: string | null | undefined): void;
}
```

- Inyecta `DOCUMENT` (no `document` global). El elemento puede no estar pintado todavía (la página acaba de elegir el panel): reintenta en cada
  `requestAnimationFrame` hasta **20 fotogramas** y se rinde sin error.
- Al encontrarlo: `scrollIntoView({ behavior: 'smooth', block: 'center' })` (comprobar que existe la función; en los tests de DOM puede no existir),
  quita `g--flash`, fuerza un reflow (`void el.offsetWidth`) y la vuelve a poner, de modo que **llamarlo dos veces seguidas reinicia la animación**.
  Quita la clase en el evento `animationend` (y como red de seguridad a los 1500 ms).
- Una llamada nueva cancela la espera de la anterior (no se destaca dos veces).
- `_g-flash.scss`: `@keyframes` y `.g--flash { animation: … 1.2s ease-out !important; }` que anima un `box-shadow: 0 0 0 4px` con un color del sistema
  (`var(--mlt-sys-color-principal-5)` o el equivalente que exista en `u.$colores-semanticos`) hasta transparente. Sin valores literales de color.

## Referencia del prototipo

`A-explorador.html`: `flash(node)` (≈ línea 397) y `.flash` en el `<style>` (≈ línea 223: `box-shadow` de 4 px en el color de acento, 1,2 s).

## Criterios de aceptación

- `destacar('R-05')` con el elemento ya en el DOM: scroll + clase `g--flash`; sin elemento tras 20 fotogramas: nada y sin errores.
- Se llama dos veces seguidas y la clase se reinicia.
- La clase global se compila (el build pasa) y está documentada en el SASS con una línea de comentario.

## Tests esperados

`flash.service.spec.ts`: con un elemento falso en el DOM (y `Element.prototype.scrollIntoView` espiado): lo encuentra, llama a `scrollIntoView`,
añade `g--flash`; la quita con `animationend`; si el elemento aparece en un fotograma posterior lo encuentra; si nunca aparece no falla; `destacar(null)`
no hace nada. Usar `vi.useFakeTimers()` y un `requestAnimationFrame` simulado.

## Fuera de alcance de la tarea

Llamarlo desde las páginas (tareas 12, 18, 19 y 21); cualquier estilo más elaborado (Fase 5).
