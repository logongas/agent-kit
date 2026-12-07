---
description: Tarea 01 de la Fase 4 - cambio sobre shared/ui/componentes/boton-flotante - el estilo estructural mínimo para que posicion='fija' lo deje fijo en la esquina inferior derecha de la ventana, sin colores.
---

# 01 · `mlt-boton-flotante` fijo en la esquina

## Objetivo

`mlt-boton-flotante` ya tiene la clase `c-boton-flotante--fija` en `posicion="fija"` (su comentario dice «fijo en la esquina inferior derecha») pero **no hay ningún estilo**: sin él el
botón del robot no se queda en su sitio. Se le da solo lo estructural (posición); colores, sombra y tamaño son de la Fase 5.

## Ficheros a crear o modificar

- Crear `front/src/app/shared/ui/componentes/boton-flotante/boton-flotante.scss`.
- Modificar `front/src/app/shared/ui/componentes/boton-flotante/boton-flotante.ts` (solo `styleUrl: './boton-flotante.scss'`; la API no cambia).
- Ampliar `boton-flotante.spec.ts` (lo hace el paso de tests; los tests actuales no se tocan).

## Contrato

La API del componente no cambia (`etiqueta`, `icono`, `posicion`, `tamano`, `activo`, `deshabilitado`, `ask`; selector `mlt-boton-flotante`).

```scss
// BEM y tokens de diseño en la cabecera del bloque, como front/src/app/shared/ui/componentes/dialogo/dialogo.scss
.c-boton-flotante {
  // Tokens de diseño
  --boton-flotante-fija-derecha: var(--mlt-sys-…);   // elegir del sistema (p. ej. el margen 5 o 6)
  --boton-flotante-fija-abajo: var(--mlt-sys-…);
  --boton-flotante-fija-z-index: 900;                 // por debajo de los diálogos de Material (z-index 1000)

  &--fija { position: fixed; right: var(--boton-flotante-fija-derecha); bottom: var(--boton-flotante-fija-abajo); z-index: var(--boton-flotante-fija-z-index); }
}
```

Usar los nombres reales de `front/src/styles/s01_utilities/_variables.scss`. Nada más: ni color, ni tamaño, ni `box-shadow`.

## Referencia del prototipo

`A-explorador.html` línea 149: `.hs-ask-fab { right: 22px; bottom: 22px; … }` (solo la posición).

## Criterios de aceptación

- Con `posicion="fija"` el botón queda `position: fixed` en la esquina inferior derecha; con `en-linea` no cambia nada.
- Sin `.scss` global nuevo; el build no avisa.

## Tests esperados

(Los escribe el paso de tests.) El spec actual sigue verde; uno nuevo comprueba que con `posicion="fija"` el botón lleva `c-boton-flotante--fija` (el CSS en sí no se prueba en jsdom).

## Fuera de alcance de la tarea

Colores, sombra, tamaño y animación (Fase 5); el robot (tarea 10).
