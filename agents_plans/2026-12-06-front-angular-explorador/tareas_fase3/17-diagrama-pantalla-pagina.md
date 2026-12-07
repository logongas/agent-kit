---
description: Tarea 17 de la Fase 3 - página Diagramas de pantallas (features/diagrama-pantalla/paginas) con la lista de diagramas, mlt-diagrama-pantallas, colocación automática y la URL del detalle por ?pantalla=, y diagrama-pantalla.routes.ts.
---

# 17 · Página Diagramas de pantallas

## Objetivo

`/diagramas-pantallas[/:diagrama][?pantalla=P-nn]`: igual que los diagramas de entidades pero con pantallas. **Pulsar una caja navega a `?pantalla=<id>`** y la resalta; el
diálogo con la ficha en grande (1280 px) es de la Fase 4.

## Ficheros a crear

- `front/src/app/features/diagrama-pantalla/paginas/diagrama-pantalla.routes.ts`
- `front/src/app/features/diagrama-pantalla/paginas/diagrama-pantalla-pagina/diagrama-pantalla-pagina.{ts,html,spec.ts}`

## Contrato

```ts
// diagrama-pantalla.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('diagrama'), title: 'Diagramas de pantallas', loadComponent: () => import('./diagrama-pantalla-pagina/diagrama-pantalla-pagina').then((m) => m.DiagramaPantallaPagina) }];
```

`DiagramaPantallaPagina` es la misma página que la de entidades (tarea 15) cambiando el tipo:

- inputs `diagrama` y `pantalla` (queryParam); `diagramas = spec.m.diagramasDe('pantallas')`;
  `activo = diagramaActivo(spec.m, 'pantallas', diagrama(), pantalla())`; `clavePosiciones = clavePosicionesDiagrama('pantallas', activo())`;
  `viewChild(DiagramaPantallas)` y `afterRenderEffect(() => lienzo()?.resaltar(pantalla() ?? null))`;
  `abrirDetalle(id)` navega a `rutaDeDiagrama('pantallas', activo().nombre)` con `parametrosDeDetalle('pantallas', id)`.
- Plantilla idéntica a la de la tarea 15 con `mlt-diagrama-pantallas [diagrama]="activo()" (pantallaPulsada)="abrirDetalle($event)"`, `clavesDeDiagrama('pantallas', d)`,
  `claveDiagrama('pantallas', activo())`, `ask="lista de diagramas de pantallas"` y el texto de cabecera del prototipo («Cada caja es una pantalla; cada flecha, un botón o enlace que lleva a otra. …»).
- No repetir el aviso de `faltan` (lo pinta el diagrama). Sin diálogo.

## Referencia del prototipo

`A-explorador.html`: `head('Diagramas de pantallas', …)` (línea 874), `RENDER['diagramas-pantallas']` (≈ 873-895), `OPEN['diagramas-pantallas']` (≈ 1152). Capturas `A-explorador_diagramas-pantallas.png`.

## Criterios de aceptación

Los de la tarea 15, con `?pantalla=`; las flechas (una por botón o enlace con destino; ida y vuelta fusionada) las dibuja `mlt-diagrama-pantallas` (Fase 2).

## Tests esperados

`diagrama-pantalla-pagina.spec.ts`: igual que el de la tarea 15 con `pantalla` y `P-nn`.

## Fuera de alcance de la tarea

El diálogo `dialogo-pantalla` (Fase 4); registrar la ruta (tarea 22).
