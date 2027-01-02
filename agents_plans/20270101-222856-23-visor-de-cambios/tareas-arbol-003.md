---
description: Fase 3 del árbol de human-code - el código y su diff siempre a la derecha del árbol, en claro y con pestañas, y el borrado del diálogo.
---

# Fase 3 · El código en la pantalla

Deja el código de lo seleccionado siempre a la vista, a la derecha del árbol. Ya no hay diálogo ni segundo clic.

- [ ] Pasar el código y el diff a fondo claro
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `APP/features/mapa/componentes/codigo/`:

  - `colorear.ts` usa el tema `github-light` de Shiki en lugar de `night-owl`, y desaparece `COLORES_CAMBIADOS`. Su test fija los colores de antes: se cambia.
  - Los tokens del diff de `_variables.scss` (`--hc-sys-color-diff-*`), para fondo blanco. De partida: pareja `#eef4fb`; nueva `#0b62a8` sobre `#dbeeff`; cambiada `#8a5200` sobre `#ffe3b0`; antes `#b3243f` sobre `#ffd9e0`, con su texto `#7a1c30`; borrada, a rayas `#fbe9ec` y `#f6dde2`. Todo texto tiene al menos 4,5 de contraste con su fondo; si uno no llega, se oscurece.
  - Lo que contaba con el fondo oscuro: los números (`codigo.scss`), el margen y el texto cambiado (`lineas-de-diff.scss`), lo plegado (`diff-de-codigo.scss`) y la opacidad de lo igual, que tiene que seguir leyéndose.
  - El fondo de la zona de código del diálogo, que aún existe en esta tarea. Si `$color-oscuro` y `textoSobre` se quedan sin uso, se borran.

  Ningún otro comportamiento del diff cambia. Hecha cuando pasan los tests de la app y, mirando `tabla.ts` del ejemplo, se distinguen lo nuevo, lo cambiado y lo borrado.

- [ ] Crear el panel del código
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  `APP/features/mapa/componentes/panel-codigo/`, a partir de `dialogos/codigo/dialogo-codigo.*`. Recibe el grafo original, el `id` seleccionado (o `null`) y si las implementaciones van juntas. **El diálogo lo calcula todo una vez al abrirse; aquí todo sale de la selección con `computed`.**

  - **Pestañas** de `pestanas-de-codigo.ts`, que se mueve con él sin cambios. Al cambiar de selección se activa la primera y el desplazamiento vuelve arriba.
  - **Conmutador «Solo lo que cambia» / «Fichero entero»**, junto a las pestañas, solo en un fichero que está en las dos versiones con texto distinto. Empieza en «Solo lo que cambia» y solo afecta a esa pestaña. Se olvida al cambiar de selección.
  - **Nuevo**: entero, sin conmutador.
  - **Sin cambios**: no enseña código. Dice «No se ha modificado nada» y, al lado, un enlace «Ver el fichero entero» que lo enseña. También en una pestaña sin cambios de una fila cambiada.
  - **Borrado**: el texto de antes, entero, con el color normal y sin tachar, y encima «Este fichero se ha borrado. Este era su código.».
  - **Una carpeta, o nada**: «Elige un fichero para ver su código.».
  - Se siguen viendo el nombre, el estado, la ruta y, si se ha renombrado, la ruta de antes.
  - El coloreado y el diff se calculan al enseñarlos y se guardan por ruta mientras la página está abierta: volver a un fichero es inmediato. Mover la selección deprisa con las flechas del teclado no puede atascar la página.
  - La región del código tiene nombre y se llega a ella con el tabulador. Nunca hay desplazamiento horizontal.

  Tests con los casos de la lista, con el ejemplo y `minimo.json`. Hecha cuando pasan.

- [ ] Poner el panel en la página y borrar el diálogo
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  El centro queda en dos columnas fijas: el árbol, de 340 px, y el código, con el resto. Cada una se desplaza por su lado. El mínimo de la página (`--hc-sys-ancho-pagina-minimo`) pasa a 1280 px. No se pliegan ni se arrastran.

  - El visor deja de tener `abrirCodigo` y avisa de la selección. Pulsar otra vez el fichero seleccionado no hace nada.
  - Borrar `dialogos/codigo/`: el diálogo, `codigo-service.ts` y lo que nadie use. `shared/ui/componentes/dialogo` **se queda**: lo usa la fase 4. También sus retoques de Material.
  - Al seleccionar, el foco se queda en el árbol.

  Hecha cuando pasan `just build` y los tests de la app, con `mapa.spec.ts` adaptado.

- [ ] Probar el panel en el navegador
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  Adaptar `codigo.test.ts` y `codigo-diff.test.ts`: pulsar una fila enseña su código al lado. Fuera los de cerrar el diálogo y el segundo clic. Se conservan los de pestañas, desplegar un tramo, `V4__territorio.sql` hasta la última línea y que nada obligue a desplazarse en horizontal, este también a 1280 px de ancho. Nuevos: el enlace de un fichero sin cambios; uno borrado, con `minimo.json`; la chincheta no cambia el código; y el desplazamiento del código no mueve el árbol. Hecha cuando pasan, mirando que no son 0.

- [ ] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test 'app/tests/navegador/*.test.ts'`: todo acaba bien.

  Construir el ejemplo en una carpeta temporal y **mirar**, a 1600×900 y a 1280×800: `municipio-listado` (nuevo), `tabla` en los dos modos, `MunicipioService` con sus pestañas, un fichero sin cambios y una carpeta. Bajar por todo el árbol con la flecha del teclado mantenida: no se atasca. Borrar lo temporal.

- [ ] Actualizar la wiki con el panel del código
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 3 de [Documentación](tareas-arbol.md#documentación). Hecha cuando lo que afirma se ve en el código y no queda ninguna mención al diálogo de código.
