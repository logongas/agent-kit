---
description: Tarea 06 de la Fase 2 - petición de cambio al agente: api/peticion (POST /api/Peticion con PeticionApi y su modelo), core/peticion con el texto que le llega al agente y el contexto sacado de los data-ask, y PeticionService que recuerda el panel y envía, con tests.
---

# 06 · Petición: `PeticionApi`, texto y `PeticionService`

## Objetivo

Todo cambio que la persona pide (robot, y también confirmar/corregir un supuesto o responder una pregunta) viaja al agente como una
**petición**. Esta tarea hace la capa de datos y la lógica pura; el robot y su diálogo son de la Fase 4. Decisión del usuario: «Enviar»
es `POST /api/Peticion` desde ya (no portapapeles). Las carpetas `core/peticion/` (vacía) y `api/peticion/` (nueva).

## Ficheros a crear

- `front/src/app/api/peticion/peticion.model.ts` y `front/src/app/api/peticion/peticion-api.ts`
- `front/src/app/core/peticion/peticion.ts` (puro) y `front/src/app/core/peticion/peticion.service.ts`
- `.spec.ts` de los cuatro (los escribe el paso de tests).

## Contrato

### `api/peticion/`

```ts
// peticion.model.ts
export interface PeticionNueva { panel?: string; mensaje: string; }   // mensaje = el texto completo que le llega al agente
export interface PeticionEnviada { aviso?: string; }

// peticion-api.ts  (providedIn root)
enviar(peticion: PeticionNueva): Promise<PeticionEnviada>;
//  HttpClient.post<PeticionEnviada>(apiUrl('Peticion'), peticion) con firstValueFrom. Si falla, el error (HttpErrorResponse) se propaga:
//  quien llama muestra mensajesError(error) (api/api.ts).
```

Seguir el estilo de `api/spec/spec-api.ts` (aquí no vale `httpResource`: es una escritura).

### `core/peticion/peticion.ts` (puro, sin Angular)

```ts
export const FUENTE_DE_VERDAD = 'spec/spec.md';

export interface DatosMensaje { titulo: string; url: string; contexto: string[]; texto: string; }
/** El texto que le llega al agente: cuatro líneas unidas por «\n». */
export function construirMensaje(d: DatosMensaje): string;
//  1 «[human-markdown] Petición de cambio desde «<titulo>»» + (url ? « (<url>)» : '')
//  2 «Fuente de verdad: spec/spec.md. Cambia solo lo afectado en el markdown y regenera el HTML; no edites el HTML.»
//  3 «Dónde: <contexto unidos por ' › '>»
//  4 «Petición: <texto.trim()>»

/**
 * El contexto de una pieza: sube desde `elemento` por sus ancestros y recoge cada `data-ask` de fuera a dentro (sin repetir ni
 * poner vacíos); empieza con `vista «<nombre de la vista>»`.
 */
export function contextoDe(elemento: Element | null, vista: string): string[];
```

(El prototipo etiquetaba además por clases CSS y cabeceras cuando faltaba `data-ask`; aquí **solo** vale `data-ask`: por eso todos los
componentes de esta fase lo ponen.)

### `core/peticion/peticion.service.ts` (`providedIn: 'root'`; inyecta `PeticionApi`, `Router`)

```ts
readonly panel: Signal<string>;          // el panel de herdr recordado (localStorage `hs-ask-pane`, global); '' si no hay
recordarPanel(panel: string): void;      // lo guarda y actualiza la señal
mensaje(contexto: string[], texto: string): string;      // construirMensaje con document.title y router.url (para la vista previa)
enviar(contexto: string[], texto: string): Promise<PeticionEnviada>;
//  mensaje(...) + PeticionApi.enviar({ panel: panel() || undefined, mensaje }); NO recuerda nada si falla (el error se propaga).
```

## Referencia del prototipo

`hs-core.js` ≈ líneas 997-1129: `ASK_SOURCE`, `askPrompt(ctx, text)`, `askContext(target)` (aquí simplificado a `data-ask`), `sendPrompt`
(la parte del portapapeles NO se porta). Wiki: `agents_wiki/dominio/peticion-de-cambio.md` («Lo que le llega al agente»).

## Criterios de aceptación

- `construirMensaje` produce exactamente las cuatro líneas; con `url` vacía no pone paréntesis.
- `contextoDe` devuelve `['vista «X»', …data-ask de fuera a dentro]` y no repite un `data-ask` consecutivo igual.
- `PeticionService.enviar` llama a `PeticionApi.enviar` con `{ panel, mensaje }` (sin `panel` si está vacío).

## Tests esperados

(Los escribe el paso de tests.)
- `peticion.spec.ts`: `construirMensaje` (con y sin url; recorta el texto; une el contexto con ` › `) y `contextoDe` con un DOM de
  jsdom con `data-ask` anidados (orden, vacíos, repetidos, `elemento` nulo → solo la vista).
- `peticion-api.spec.ts` con `HttpTestingController`: POST a `/api/Peticion` con el cuerpo; un error 409 se propaga.
- `peticion.service.spec.ts`: `panel` se lee de `localStorage`, `recordarPanel` lo guarda, `enviar` (con `PeticionApi` falsa) y que un
  fallo no cambia el panel.

## Fuera de alcance de la tarea

El robot, el diálogo de la petición, el toast y la vista previa visual (Fase 4); el back; el botón de enviar de cada pieza.
