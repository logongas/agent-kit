---
description: Tareas de la parte 4 - la cabecera fija con la X en los diálogos de ficha, «pieza» → «artefacto» en el front, el back, el skill y el README, y la comprobación final.
---

# Parte 4 · La cabecera de los diálogos y «artefacto»

Las tareas de la [parte 4 del diseño](diseno-004.md). Lo de la wiki (incluidos «pieza» y
`front/dialogo/TEMA.md`) no va en checks: va en la «Documentación» de [tareas.md](tareas.md), que
`/do-plan-aplicar` hace al final. Rutas relativas a `/human-markdown/front/src/app/` salvo que se
diga otra cosa.

- **Tareas del front**: dejan en verde, en `/human-markdown/front`, `npx ng build` y
  `npx ng test --watch=false`.
- **Tarea del back** (la 4): deja en verde además, en `/human-markdown/back`, `npm run lint`,
  `npm test`, `npm run build` y `npm run test:e2e`.

«Pieza» → «artefacto» respeta el género («una pieza» → «un artefacto», «cada pieza» → «cada
artefacto»…) y se deja donde significa otra cosa: las dos piezas de un diálogo, las piezas de
maquetación (`_variables.scss`, `rejilla.ts`, `dos-paneles.ts`, `etiqueta-seccion.scss`) y las del
boceto (`wireframe*.scss`). `grep -i pieza` también encuentra «empieza».

- [✅] **La cabecera fija de los diálogos de ficha.** Todo junto, porque quitar los tokens de
      `mlt-dialogo` sin cambiar los diálogos rompe el build. Como «La cabecera fija en los diálogos
      de ficha» de [diseno-004.md](diseno-004.md):
  - `mlt-dialogo` (`shared/ui/componentes/dialogo`): input `sinCabecera` (boolean con
    `booleanAttribute`) que no pinta el `header` (ni título ni X). Se quitan
    `--dialogo-cabecera-position`, `--dialogo-cabecera-top`, `--dialogo-cabecera-right`,
    `--dialogo-titulo-display` y el `position: relative` de `.c-dialogo` (con su comentario). Spec:
    con `sinCabecera` no hay `header` ni botón de cerrar; sin él, como hoy.
  - `mlt-entidad` y `mlt-pantalla`: la plantilla queda en dos bloques, `__cabecera` (check, código
    si lo tiene y título) con un hueco a la derecha `<ng-content select="[acciones-cabecera]" />`, y
    `__cuerpo` con todo lo demás (`mlt-dos-paneles`). El host pasa a
    `display: flex; flex-direction: column; min-height: 0` y conserva `overflow: hidden`;
    `--ficha-entidad-overflow` (y el de pantalla) deja de aplicarse al host y el `__cuerpo` usa
    `overflow: var(--ficha-entidad-cuerpo-overflow)` (`hidden` por defecto). `container-type` y el
    `@container` de los dos paneles siguen funcionando igual. Como página no se proyecta nada y se
    ve como hoy.
  - `dialogo-entidad` y `dialogo-pantalla`: la plantilla del diseño (`<mlt-dialogo [titulo]
    sinCabecera>` con la ficha y, proyectado en `acciones-cabecera`, el botón
    `matIconButton mat-dialog-close aria-label="Cerrar"` con `close`). Su `.scss` deja de usar los
    tokens quitados y pone `--ficha-entidad-cuerpo-overflow: auto` (o el de pantalla), además de
    los de marco, radio y sombra de hoy. El `ariaLabel` y el título no cambian. Se adaptan sus
    specs (la X está en la cabecera de la ficha y cierra el diálogo).

- [✅] **«Pieza» en lo que ve la persona.**
  - `features/progreso/componentes/progreso-total/progreso-total.html`: «de N piezas por revisar» →
    «de N artefactos por revisar», y su spec.
  - `features/progreso/paginas/progreso-pagina/progreso-pagina.html`: «una rueda por tipo de pieza…
    Cada pieza cuenta…» → «artefacto», y su spec si lo comprueba.

- [✅] **«Pieza» en el resto del front.** Como «Código y comentarios del front» de
      [diseno-004.md](diseno-004.md):
  - Comentarios: los de la lista del diseño (`core/spec/modelo.ts`, `core/spec/enlaces.ts`,
    `core/revision/revision.service.ts`, `progreso.service.ts`, `progreso-grupos.ts`,
    `core/peticion/peticion.ts`, `shared/common/robot/robot.ts`, `robot-objetivo.ts`,
    `dialogo-peticion.ts`, `shared/ui/componentes/tabla/tabla.ts`, `revision-check.ts`,
    `revision-progreso.ts`, `features/referencia/componentes/ref/ref.ts`) y los de
    `features/progreso/` (`progreso-grupo.ts`, `progreso-grupo.scss`, `progreso-pagina.ts`,
    `progreso-total.ts`).
  - Tests: el mock `que: (k) => \`la pieza ${k}\`` de todos los specs que lo tienen y sus
    aserciones («la pieza R-01» → «el artefacto R-01»); `artefacto.spec.ts` y `artefactos.spec.ts`
    (`Pieza`, `PiezaPrueba`, `mlt-pieza-prueba`, `.pieza`, `piezas`…); `robot.spec.ts` y
    `robot-objetivo.spec.ts` (`pieza`, `botonPieza`, «una pieza con data-ask»…); y los demás que
    salgan con `grep -rn -i pieza src/` (`revision-check.spec.ts`, `modelo.spec.ts`,
    `enlaces.spec.ts`, `revision.service.spec.ts`, `contexto-seccion.spec.ts`,
    `progreso-grupo.spec.ts`…).
  - Hecho cuando: `grep -rn -i pieza src/` en `/human-markdown/front` solo encuentra «empieza» y
    los sentidos que se dejan.

- [✅] **«Pieza» en el back, el skill y el README.**
  - `/human-markdown/back/schema/spec.schema.json`: la descripción de `revisado` («por cada pieza
    marcada» → «por cada artefacto marcado»).
  - `/human-markdown/README.md`: «sobre cualquier pieza».
  - `/skills/global/human-markdown/SKILL.md`: la `description` y el cuerpo, incluida la línea del
    formato «Dónde: vista «<vista>» › <artefacto> › …» y lo que dice de ella.
  - Hecho cuando: el back pasa `npm run lint`, `npm test`, `npm run build` y `npm run test:e2e`, y
    estos tres ficheros no tienen «pieza».

- [✅] **Comprobación final.** Con el back arrancado sobre la especificación de ejemplo
      (`/human-markdown/back/test/fixtures/banco-cuentas/spec.md`) y el front compilado, con el skill
      `playwright-cli`, hacer capturas y mirarlas:
  - El diálogo de una entidad y el de una pantalla, abiertos desde sus diagramas: al desplazar, la
    cabecera de la ficha y la X quedan arriba y nada pasa por debajo de la X; se llega al final del
    contenido; la X cierra el diálogo.
  - La ficha de una entidad y la de una pantalla como página se ven como antes.
  - La vista Progreso dice «artefactos».
  - `grep -rn -i pieza` en `/human-markdown/` (sin `node_modules`, `dist`, `.angular` ni
    `back/public`) y en `/skills/global/human-markdown/` solo encuentra «empieza» y los sentidos que
    se dejan.
  - El front (`npx ng build`, `npx ng test --watch=false`) y el back (`npm run lint`, `npm test`,
    `npm run build`, `npm run test:e2e`) en verde.
  - Hecho cuando: todo lo anterior se cumple. Si algo falla, la tarea falla y se dice qué.
