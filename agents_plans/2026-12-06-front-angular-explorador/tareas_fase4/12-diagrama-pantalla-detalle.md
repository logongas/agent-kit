---
description: Tarea 12 de la Fase 4 - cambio sobre DiagramaPantallaPagina (Fase 3) - abre DialogoPantallaService desde la URL ?pantalla= con detalleEnUrl, y al cerrar vuelve al mismo diagrama sin el parámetro.
---

# 12 · Página Diagramas de pantallas abre el detalle

## Objetivo

Igual que la tarea 11 para `/diagramas-pantallas/<diagrama>?pantalla=P-nn`: la URL abre el diálogo con la ficha de la pantalla (1280 px) y cerrarlo vuelve al mismo diagrama sin parámetro. Cambio sobre **código anterior**.

## Ficheros a modificar

- `front/src/app/features/diagrama-pantalla/paginas/diagrama-pantalla-pagina/diagrama-pantalla-pagina.ts` (y su `.spec.ts`, ampliado sin debilitar los actuales). El `.html` no cambia.

## Contrato

```ts
private readonly dialogoPantalla = inject(DialogoPantallaService);     // de features/pantalla/dialogos/dialogo-pantalla/dialogo-pantalla-service

/** La pantalla del `?pantalla=` resuelta contra la spec; `null` si no hay parámetro o no existe. */
private readonly pantallaDelDetalle = computed(() => { const id = this.pantalla(); return id ? (this.spec.m.pantallas.find((p) => p.id === id) ?? null) : null; });

constructor() {
  afterRenderEffect(() => this.lienzo()?.resaltar(this.pantalla() ?? null));     // ya existe
  detalleEnUrl({
    elemento: this.pantallaDelDetalle,
    abrir: (pantalla) => this.dialogoPantalla.open({ titulo: 'Pantalla' }, pantalla),
    cerrar: () => void this.router.navigate(rutaDeDiagrama('pantallas', this.activo().nombre), { replaceUrl: true }),
  });
}
```

El comentario de `abrirDetalle` («el diálogo es de la Fase 4») se actualiza.

## Referencia del prototipo

`A-explorador.html` 6119-6125 (`OPEN['diagramas-pantallas']`), 5359 (`leaveScrDlg`).

## Criterios de aceptación

- `?pantalla=P-03` (carga directa) abre el diálogo «Pantalla» con la ficha de P-03 y la caja resaltada; pulsar una caja navega a `?pantalla=P-nn` y lo abre.
- ×, Esc y fondo cierran y la URL queda en el diagrama sin parámetro y sin entrada nueva en el historial; atrás cierra sin navegar de más.
- Un id que no existe o que no es una pantalla no abre diálogo ni lanza.
- Pulsar un chip de Datos de la ficha (a `/entidades/<n>`) cierra el diálogo y navega.

## Tests esperados

(Los escribe el paso de tests; los actuales siguen verdes.) `diagrama-pantalla-pagina.spec.ts`: como el de la tarea 11 con un falso de `DialogoPantallaService`: abre con `setInput('pantalla', 'P-03')`; no abre con un id inexistente; cerrar navega con `replaceUrl: true`; quitar el input cierra sin navegar.

## Fuera de alcance de la tarea

El diálogo y su servicio (07); el helper (03); la página de entidades (11).
