---
description: Diálogos y artefacto - la cabecera de la ficha y la X fijas con el cuerpo desplazable en los diálogos de entidad y pantalla, y la lista de sitios donde «pieza» pasa a «artefacto».
---

# Parte 4 · La cabecera de los diálogos y «artefacto»

Rutas relativas a `/human-markdown/front/src/app/` salvo que se diga otra cosa.

## La cabecera fija en los diálogos de ficha

Hoy se desplaza la ficha entera (`--ficha-*-overflow: auto`), y la X es la cabecera de
`mlt-dialogo` puesta encima con `position: absolute`. Pasa a:

### `mlt-dialogo` (`shared/ui/componentes/dialogo`)

- Input nuevo `sinCabecera` (boolean): no pinta su `header` (ni título ni X). El contenido pone su
  propia forma de cerrar.
- Se quitan los tokens que solo servían para superponer la cabecera:
  `--dialogo-cabecera-position`, `--dialogo-cabecera-top`, `--dialogo-cabecera-right`,
  `--dialogo-titulo-display`, y el `position: relative` de `.c-dialogo`.
- Spec: con `sinCabecera` no hay `header` ni botón de cerrar.

### Las fichas de entidad y de pantalla (`mlt-entidad`, `mlt-pantalla`)

- La plantilla queda en dos bloques: la cabecera de hoy (`__cabecera`: check, código si lo tiene y
  título) y un `__cuerpo` con todo lo demás (`mlt-dos-paneles`).
- La cabecera gana a su derecha un hueco `<ng-content select="[acciones-cabecera]" />`. Como
  página no se proyecta nada y se ve igual que hoy.
- El host pasa a `display: flex; flex-direction: column; min-height: 0`. El token
  `--ficha-entidad-overflow` (y el de pantalla) deja de aplicarse al host y pasa al `__cuerpo`
  (`overflow: var(--ficha-entidad-cuerpo-overflow)`, `hidden` por defecto, para seguir recortando
  el gris de los datos con el radio del marco); el host conserva `overflow: hidden`. La cabecera no
  se desplaza nunca.
- `container-type: inline-size` y el `@container` de los dos paneles (ADR-15) siguen funcionando
  igual: el `__cuerpo` ocupa el mismo ancho.

### Los diálogos (`dialogo-entidad`, `dialogo-pantalla`)

```html
<mlt-dialogo [titulo]="datos.titulo" sinCabecera>
  @if (datos.entidad(); as e) {
    <mlt-entidad [artefacto]="e" [diagrama]="datos.diagrama()">
      <button acciones-cabecera matIconButton type="button" mat-dialog-close aria-label="Cerrar">
        <mat-icon>close</mat-icon>
      </button>
    </mlt-entidad>
  }
</mlt-dialogo>
```

- Su `.scss` deja de usar los tokens que se quitan y pone `--ficha-entidad-cuerpo-overflow: auto`
  (y el de pantalla), además de los de marco, radio y sombra que ya pone.
- La altura máxima la sigue poniendo el servicio (`maxHeight: '92vh'`); la cadena de flex con
  `min-height: 0` (`.mat-mdc-dialog-surface` → `mlt-dialogo` → `__contenido` → ficha → `__cuerpo`)
  hace que solo se desplace el cuerpo y que se llegue hasta el final.
- El `ariaLabel` del diálogo y el título de la ficha no cambian.
- Se comprueba en el navegador: al desplazar, la cabecera y la X quedan arriba y nada pasa por
  debajo de la X; se ve el final del contenido; la ficha como página se ve igual.

## «Pieza» → «artefacto»

«Pieza» con el sentido de artefacto pasa a «artefacto» (con su género: «una pieza» → «un
artefacto», «cada pieza» → «cada artefacto»…). Se deja donde significa otra cosa: las dos piezas de
un diálogo, las piezas de maquetación (`_variables.scss`, `rejilla.ts`, `dos-paneles.ts`,
`etiqueta-seccion.scss`), las del boceto (`wireframe*.scss`), «pieza propia de esta app» y «las
piezas de las otras carpetas» de `front/arquitectura.md` y «las piezas que comparten» de
`back/conversion.md`. Ojo: `grep -i pieza` también encuentra «empieza».

### Lo que ve la persona

- `features/progreso/componentes/progreso-total/progreso-total.html`: «de N piezas por revisar» →
  «de N artefactos por revisar» (y su spec).
- `features/progreso/paginas/progreso-pagina/progreso-pagina.html`: «una rueda por tipo de pieza…
  Cada pieza cuenta…» → «artefacto».

### Código y comentarios del front

- Comentarios: `core/spec/modelo.ts`, `core/spec/enlaces.ts`, `core/revision/revision.service.ts`,
  `core/revision/progreso.service.ts`, `core/revision/progreso-grupos.ts`, `core/peticion/peticion.ts`,
  `shared/common/robot/robot.ts`, `shared/common/robot/robot-objetivo.ts`,
  `shared/common/dialogo-peticion/dialogo-peticion.ts`, `shared/ui/componentes/tabla/tabla.ts`,
  `shared/common/revision-check/revision-check.ts`, `shared/common/revision-progreso/revision-progreso.ts`,
  `features/referencia/componentes/ref/ref.ts` y los de `features/progreso/`.
- Tests: el mock `que: (k) => \`la pieza ${k}\`` de todos los specs que lo tienen y sus aserciones
  («la pieza R-01» → «el artefacto R-01»); `artefacto.spec.ts` y `artefactos.spec.ts` (`Pieza`,
  `PiezaPrueba`, `mlt-pieza-prueba`, `piezas`…); `robot.spec.ts` y `robot-objetivo.spec.ts`
  (`pieza`, `botonPieza`, «una pieza con data-ask»…); `revision-check.spec.ts`, `modelo.spec.ts`,
  `enlaces.spec.ts`, `revision.service.spec.ts`, `contexto-seccion.spec.ts`,
  `progreso-grupo.spec.ts` y `progreso-total.spec.ts`.

### Back, skill y README

- `/human-markdown/back/schema/spec.schema.json`: la descripción de `revisado`.
- `/human-markdown/README.md`: «sobre cualquier pieza».
- `/skills/global/human-markdown/SKILL.md`: la `description` y el cuerpo (incluido el formato de
  la línea «Dónde: vista «<vista>» › <artefacto> › …»).

### Wiki

La lista de páginas está en «Documentación» del [diseño](diseno.md). La definición de «Artefacto»
queda solo en `dominio/glosario.md` («cualquier cosa de la especificación que se puede señalar,
revisar o pedir que cambie (entidad, regla, pantalla, paso…)»), y la de `front/glosario.md` pasa a
ser un enlace a ella.

### Cómo se comprueba

Un `grep -rn -w -i -E "piezas?"` en `/agents_wiki/`, `/human-markdown/` (sin `node_modules`,
`dist` ni `back/public`) y `/skills/global/human-markdown/` solo encuentra los sentidos que se
dejan.
