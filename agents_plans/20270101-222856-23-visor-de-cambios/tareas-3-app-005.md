---
description: Fase 5 de la app de human-code - el diálogo de código con una pestaña por fichero, el coloreado con Shiki y night-owl, el diff línea sobre línea y el repaso final de la app entera.
---

# Fase 5 · El código y el diff

Deja la app completa: el segundo clic en un edificio abre su código, coloreado, con una pestaña por fichero y, si ha cambiado, con la línea de antes encima de la de ahora.

- [✅] Abrir el diálogo con sus pestañas
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  Según [El diálogo de código](diseno/3-app.md#el-diálogo-de-código) y [app-codigo.png](diseno/referencias/app-codigo.png). En `shared/ui/`, el marco de diálogo y las pestañas; en `features/mapa/dialogos/codigo/`, el diálogo y `codigo-service.ts`, lo único que lo abre. La página lo llama con `abrirCodigo`, el grafo **original**, la versión y si las implementaciones están fundidas.

  - Se cierra con la ✕, pulsando fuera o con Escape, y el foco vuelve al mapa. El mapa queda como estaba.
  - Arriba, el nombre del edificio y su estado, con el color y el nombre del JSON. Con la interfaz fundida, el del edificio.
  - Una función pura da las pestañas: los `ficheros` de la pieza, en su orden y, si es una interfaz, después los de cada implementación por orden de `id`, **esté como esté el check**. Debajo del nombre, «interfaz» o «implementación» si las hay. En un componente, el nombre es el del fichero. Los tests no salen.
  - Debajo de las pestañas, la ruta, y la de antes si se ha renombrado.
  - Un fichero que no existe en la versión que se mira lo dice («No existía antes», «Ya no existe»).

  Tests de las pestañas con `MunicipioService`, `municipio-listado` y una implementación abierta por separado. Hecha cuando pasan y el diálogo enseña el texto sin color.

- [✅] Colorear el código
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `componentes/codigo/`, un componente que enseña un texto con números de línea; las líneas largas se parten, sin desplazamiento horizontal. Con Shiki, importado como dice [Comprobado](tareas-3-app.md#comprobado-al-escribir-este-plan), sin WebAssembly ni `import()`, y los seis lenguajes: `angular-ts`, `angular-html`, `scss`, `java`, `sql` y `properties`.

  - El tema es **night-owl**, con los comentarios `#637777` pasados a `#8ea4b3`, como en [resaltar.mjs](diseno/referencias/resaltar.mjs), y el fondo oscuro de la app.
  - Se colorea al abrir la pestaña y se guarda el resultado mientras el diálogo está abierto. El resaltador se crea una vez, la primera que hace falta.
  - Sale sin color, **y lo dice**, lo que pase de 2 MB, tenga una línea de más de 5.000 letras o sea de otro lenguaje.
  - El texto se pinta como texto, nunca con `innerHTML`, y al copiarlo no lleva los números.
  - `V4__territorio.sql` tiene 8.381 líneas: se abre y se desplaza con fluidez. Se empieza por `content-visibility: auto`; si al medirlo tarda más de un segundo en abrirse, se pintan solo las líneas que se ven.

  Tests: los tres motivos para no colorear, y que juntando los trozos sale el texto exacto en todos los ficheros del ejemplo. Apuntar en el informe lo que pesa la plantilla y lo que tarda el fichero grande. Hecha cuando pasan.

- [✅] Calcular el diff
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `componentes/codigo/`, una función pura de los textos `antes` y `ahora` a una lista de filas con tipos claros: igual, nueva, borrada, y pareja de una línea de antes con una o varias de ahora, con los tramos encendidos en cada una. Las reglas, en [El diff: línea sobre línea](diseno/3-app.md#el-diff-línea-sobre-línea). El cálculo ya probado está en [diferencias.mjs](diseno/referencias/diferencias.mjs), con la dependencia `diff`: se reescribe con nombres legibles y en funciones pequeñas, **sin cambiar lo que da**.

  - Un tramo demasiado grande sale borrado y nuevo, sin emparejar, y lo marca para poder decirlo. El tope es una constante: se elige para que el peor caso tarde menos de medio segundo y no se agote la pila.
  - Si solo cambian los espacios, la línea se marca entera, para que no parezca igual. Los finales de línea `\r\n` no cuentan.

  Tests, con los ficheros del ejemplo que han cambiado: con las filas se reconstruyen los dos textos, y ninguna pareja se cruza. Casos sueltos: una línea partida en varias sin cambiar palabras no enciende nada; una palabra cambiada se enciende entera, nunca sus letras; un comentario no se empareja con código; cambios separados solo por signos salen juntos; el tope; y un fichero vacío. Y que `trabajador-detalle.ts` da lo de las líneas 41 a 63 de [la captura](diseno/referencias/capturas-prototipo/11-diff-fichero-cambiado.png). Hecha cuando pasan.

- [✅] Enseñar el diff
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  Como en [la captura](diseno/referencias/capturas-prototipo/11-diff-fichero-cambiado.png), con los colores de Shiki en las dos líneas:

  - Todo apagado salvo las palabras distintas, encendidas en la de antes y en la de ahora. La de antes, pegada encima, con el texto alineado, partida igual que la nueva y con «antes» en lugar del número.
  - Las líneas enteras nuevas, con `+` y fondo liso; las borradas, con `−`, rayadas y tachadas. Se distinguen de una palabra cambiada sin contar con el color.
  - Los tramos iguales, plegados («40 líneas iguales»), con una línea de contexto, y se despliegan al pulsarlos.
  - Si un tramo no se ha emparejado por grande, lo dice.

  Qué sale según el fichero, no la pieza: con texto en las dos versiones y distinto, el diff, con un botón «Cambios» / «Completo»; en los demás, completo. En «Antes», siempre completo y con el texto de antes. Cada pestaña recuerda su modo mientras el diálogo está abierto.

  Hecha cuando los 20 `cambiado` del ejemplo se abren sin errores y `trabajador-detalle` se ve como la captura, mirándolo.

- [✅] Probar el código en el navegador
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `app/tests/navegador/`: el primer clic selecciona y el segundo abre el código, también con doble clic; se cierra con la ✕, fuera y con Escape, y el mapa sigue igual; las pestañas de un componente y las de una interfaz; un fichero cambiado abre con el diff y el botón lo enseña completo; un tramo plegado se despliega; en «Antes» sale el texto de antes; `V4__territorio.sql` se abre; y ninguna línea obliga a desplazarse en horizontal.

  Hecha cuando pasan, mirando que no son 0.

- [✅] Repasar la app entera contra el diseño
  Recorrer el [anexo 3](diseno/3-app.md) apartado por apartado, con las [discrepancias](tareas-3-app.md#discrepancias-con-los-planes-anteriores) y las [decisiones](tareas-3-app.md#decisiones) de este plan, en el ejemplo construido y abierto con `file://`, con ratón y con teclado, a 1600×900 y 1280×800. Abrirlo también con un grafo sin vistas, con uno que tenga borradas y con `localStorage` apagado.

  Lo que no se cumpla se arregla, con su test si puede tenerlo. Lo que sea de gusto o del visualizador se deja y se dice. Quitar lo que no use nadie: estilos, iconos y dependencias.

  Dejar en `notas/comprobacion-app.md`, junto a este plan, una tabla con cada punto, cómo se ha comprobado y el resultado, y lo que queda pendiente. En `notas/traspaso.md`, poner al día el apartado «De la 3 (app)», que es de la app borrada.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test '*/tests/navegador/*.test.ts'`: todo acaba bien. `node compilar.mjs --comprobar` también.

  Construir el ejemplo en una carpeta temporal, abrirlo con `file://` y comparar el diálogo de `MunicipioService` con [app-codigo.png](diseno/referencias/app-codigo.png), salvo los colores del código. Borrar lo temporal.

- [✅] Actualizar la wiki con el código y el repaso
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 5 de [Documentación](tareas-3-app.md#documentación): `app.md` completa, el ADR-12, `grafo.md`, `visualizador.md` e `index.md`. Releer `app.md` entera: tiene que servir a quien vaya a cambiar la app sin conocerla. La wiki no cita los planes. Hecha cuando lo que afirma se ve en el código.
