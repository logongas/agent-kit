---
description: Tarea 11 de la Fase 3 - página Contexto (features/contexto/paginas) con las secciones «Qué es» y «Qué duele hoy», y contexto.routes.ts.
---

# 11 · Página Contexto

## Objetivo

La vista `/contexto`: el texto de inicio de la spec, en dos tarjetas con check de revisión.

## Ficheros a crear

- `front/src/app/features/contexto/paginas/contexto.routes.ts`
- `front/src/app/features/contexto/paginas/contexto-pagina/contexto-pagina.{ts,html,spec.ts}`

## Contrato

```ts
// contexto.routes.ts
export const routes: Routes = [{ path: '', title: 'Contexto', loadComponent: () => import('./contexto-pagina/contexto-pagina').then((m) => m.ContextoPagina) }];
// ContextoPagina — sin selector; inyecta SpecService (spec)
```

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Contexto">El texto de inicio de la spec: <b>qué es</b> y para quién, y <b>qué duele hoy</b>.</mlt-titulo>
  <mlt-contexto-seccion titulo="Qué es" clave="seccion:Resumen" [parrafos]="spec.m.texto.resumen" [destacado]="true" ask="sección «Qué es»" />
  <mlt-contexto-seccion titulo="Qué duele hoy" clave="seccion:Problema" [parrafos]="spec.m.texto.problema" [dolor]="true" ask="sección «Qué duele hoy»" />
</mlt-pagina>
```

- Inputs de `mlt-contexto-seccion` (Fase 2): `titulo`, `clave`, `parrafos`, `destacado`, `dolor` (booleanos: `[x]="true"`) y `ask`.

## Referencia del prototipo

`A-explorador.html`: `RENDER.contexto` (≈ líneas 810-814). Capturas `A-explorador_contexto.png`.

## Criterios de aceptación

- Dos `mlt-contexto-seccion` con las claves `seccion:Resumen` y `seccion:Problema`; el texto de cabecera es el del prototipo.

## Tests esperados

`contexto-pagina.spec.ts`: se crea con `{ m }` (un `Especificacion` mínimo con `resumen` y `problema`) y los falsos de revisión que pida `mlt-contexto-seccion`; pinta dos secciones.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22).
