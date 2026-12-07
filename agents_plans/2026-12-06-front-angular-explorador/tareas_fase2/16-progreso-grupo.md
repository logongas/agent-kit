---
description: Tarea 16 de la Fase 2 - features/progreso/componentes/progreso-grupo (mlt-progreso-grupo), la tarjeta de un grupo de la vista Progreso con una rueda por tipo de pieza, su texto «faltan N de M» y el aviso de las cambiadas.
---

# 16 · `mlt-progreso-grupo`

## Objetivo

Un grupo de la vista Progreso (Contexto, Entidades, Pantallas, Casos de uso, Pendiente): una tarjeta con su título y una rejilla de «ruedas
pequeñas», una por tipo de pieza, que llevan a la vista donde se revisan. La rueda total y la barra son de la tarea 17 y de `shared/ui`.

## Ficheros a crear

- `front/src/app/features/progreso/componentes/progreso-grupo/progreso-grupo.{ts,html,spec.ts}`

## Contrato

```ts
readonly grupo = input.required<GrupoContado>();     // de core/revision/progreso.service.ts (tarea 04): { nombre, tipos: TipoContado[], cuenta }
```

Plantilla:

- `mlt-tarjeta [titulo]="grupo().nombre"` con, en la ranura `[acciones]`, el texto del grupo: `faltan F de T` o `las T revisadas` (función pura
  `textoProgreso(cuenta: Cuenta)` exportada del `.ts`) en un `mlt-nota`.
- `mlt-rejilla [anchoMinimo]="'estrecho'"` con **un elemento por tipo** (`@for`, `track tipo.nombre`). Cada elemento es un `<a class="c-progreso-grupo__tipo"
  [routerLink]="rutaDeVista(tipo.vista)" [title]="textoProgreso(tipo.cuenta)">` (enlace sin estilo propio; la estética es de la Fase 5) que contiene:
  - `mlt-progreso-rueda [valor]="tipo.cuenta.ok" [total]="tipo.cuenta.total" [titulo]="textoProgreso(tipo.cuenta)"`;
  - el nombre del tipo (`mlt-nota`);
  - si `tipo.cuenta.cambio > 0`: `mlt-chip [tono]="'aviso'" [tamano]="'pequeno'"` con `«⚠ N cambiada(s)»` (`cuantos(n, 'cambiada')`) y título «Las revisaste, pero han
    cambiado desde entonces».
- `data-ask`: ninguno (la vista Progreso no lleva robot).

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `pgRing`, `pgTxt`, `pgCambio`, clases `.pg-gcard`, `.pg-gtipos`, `.pg-mini` (≈ líneas 740-810).
Capturas `A-explorador_progreso.png` (versión anterior: manda el código).

## Criterios de aceptación

- Una rueda por tipo con el degradado rojo→verde de `mlt-progreso-rueda`; el tipo lleva a `/<vista>`.
- El aviso «⚠ N cambiadas» sale solo si `cambio > 0`.
- Usa `mlt-tarjeta`, `mlt-rejilla`, `mlt-progreso-rueda` y `mlt-chip`; ni HTML ni CSS copiados de ellos.

## Tests esperados

(Los escribe el paso de tests; `provideRouter([])`.) Se crea con un grupo de ejemplo; `textoProgreso` («faltan 2 de 5», «las 5 revisadas», y con
`total` 0); un enlace por tipo con el `href` de su vista; el aviso con y sin cambiadas.

## Fuera de alcance de la tarea

El título, la barra total y el botón de exportar (17); la página (Fase 3); estilos.
