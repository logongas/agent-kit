---
description: La app de human-code, en Angular y Angular Material - la pantalla (menú de vistas a la izquierda, filtros a la derecha, mapa en el centro y barra de estado abajo), el componente visor con su API, el diálogo de código con pestañas y diff, la arquitectura de carpetas y cómo acaba en un HTML suelto.
---

# 3. La app

Una sola pantalla. A la izquierda se elige **qué vista** del código se mira; a la derecha, **qué se filtra** de ella; en el centro, el mapa responde a los dos lados. Al abrir un fichero, su código sale en un diálogo.

Sustituye entera a la primera app, que se paró a medio construir y se borró. Lee [`grafo.json`](1-grafo-json.md) y pinta con el [visualizador](2-visualizador.md). **Ninguno de los dos se cambia en esta versión**: lo que pediría cambiarlos está en [Más adelante](#más-adelante).

## Intención

Lo que hay que mirar de una rama depende de la rama. Por eso **el menú no es fijo**: lo define en el JSON la IA, que escribe las vistas para los cambios de ese momento. Un menú igual para todas sería rígido y no serviría. Los filtros sí son siempre los mismos, y valen para cualquier vista.

La primera app no estaba hecha en Angular y tenía otra disposición. Esta usa Angular y Angular Material, con el aspecto de human-markdown y la arquitectura del front del [proyecto de prueba](../diseno.md#el-proyecto-de-prueba) («el banco»).

## La pantalla

![La pantalla](referencias/app-pantalla.png)

La imagen es la aprobada, salvo en el menú: en esta versión es una lista simple, sin los títulos «Pantallas» y «Elegidas por la IA» y sin submenús. También cambian tres detalles: al abrir no hay carpetas ocultas, «Altura» tiene una opción más y, con «Implementaciones» sin marcar, `MunicipioController` no sale, porque implementa a `MunicipioHttpApi`.

| Zona | Qué tiene |
|---|---|
| Arriba | El nombre de la app y `comparacion.titulo`. Nada más |
| Izquierda | El menú de vistas |
| Centro | El mapa |
| Derecha | Los paneles de filtros, uno debajo de otro. Siempre visible, con ancho fijo |
| Abajo | La barra de estado |

### El menú

- La primera opción es «Todo el código». Es la única fija, y la que sale al abrir.
- Después van las `vistas`, **en el orden del JSON** y con su `nombre`. Su `grupo` no se mira.
- Sin vistas, queda solo «Todo el código», y la app funciona igual.
- Cambiar de vista pone sus carpetas abiertas y quita lo seleccionado. **Los filtros se quedan como estén.**

### Los filtros

| Panel | Control | Al abrir | Qué hace |
|---|---|---|---|
| Estado | Un check por estado, con su color y cuántas piezas tiene | Todos menos «Sin cambios» | Quita las piezas de ese estado. «Borrado» solo sale si hay alguna |
| Versión | Radio: Antes, Después | Después | Cambia `version`. Nada se mueve de sitio |
| Flechas | Checks: «Lo que usa», «Quién lo usa» | «Lo que usa» | Qué flechas salen de lo seleccionado o de lo que está bajo el ratón. Los pasos salen siempre |
| Altura de los edificios | Radio: líneas cambiadas, todas las líneas, CC, CRAP | Líneas cambiadas | Solo funciona la primera. Las otras salen apagadas, con «más adelante» |
| Java | Check «Implementaciones» | Sin marcar | Ver [Interfaces e implementaciones](#interfaces-e-implementaciones) |
| Ocultar carpetas | Árbol de carpetas de front y back, con un check en cada una | Ninguna | **Lo marcado no sale nunca**, en ninguna vista, ni lo que lleva dentro. Es para quitar `util` y parecidas, a las que siempre llegan flechas que molestan |

Las carpetas ocultas se recuerdan en el navegador. Los demás filtros, no. Si el navegador no deja guardar, no se recuerdan y la app sigue.

Un filtro siempre gana a la vista: si quita el destino de un paso, ese paso no sale.

### La barra de estado

Describe lo que se ve ahora mismo: «**11** de 156 ficheros · Altura total: **616** líneas · **18** de 46 carpetas expandidas · **2** carpetas ocultas» y, a la derecha, el nombre de la vista. Al pulsar el número de un paso, sale además su frase.

La altura total es la suma de las líneas cambiadas de los ficheros que se ven, no la de las alturas dibujadas, que van en logaritmo.

## Interfaces e implementaciones

En Java, una interfaz y las clases que la implementan se miran como una sola cosa. Sale de las relaciones de clase `"implementa"`, que van de la clase a su interfaz.

**Sin marcar «Implementaciones», la interfaz y sus implementaciones son como un solo fichero**, y por eso salen como un solo edificio, con el nombre de la interfaz.

- **Altura**: la de las líneas de todas, sumadas.
- **Color**: el de su estado si coinciden y, si no, el que más pide mirarse: nuevo, cambiado, receta, igual. Así un cambio en la clase se ve aunque la interfaz no haya cambiado, como pasa en dos de la rama 23.
- **Cuentan como uno**, también en la barra de estado y en los números del panel «Estado».
- Lo que usa una implementación lo usa su interfaz, y quien usa la implementación usa la interfaz. Las flechas salen directas, no a trazos: `MunicipioHttpApi → MunicipioUseCase → MunicipioService → MunicipioRepository → MunicipioDao`.
- No sale ninguna pieza que implemente a otra del mapa. En la rama 23 son 18 de 156, y entre ellas están los controladores, porque implementan su `HttpApi`.
- Una vista que nombra una implementación enseña en su lugar la interfaz, con las carpetas que haga falta abrir. Sus pasos y flechas apuntan también a ella. Dos pasos seguidos pueden caer en la misma pieza, que lleva entonces los dos números.
- Si una clase implementa varias interfaces, todas heredan sus relaciones. En las vistas y los pasos la sustituye solo una: la que comparta más carpetas con ella y, si empatan, la primera por `id`.

**Marcado:** salen las dos como edificios, cada una con sus relaciones.

En los dos casos, el diálogo de una interfaz lleva sus implementaciones en pestañas.

**Cómo se hace sin tocar el visualizador.** El visor le da otro grafo: una función pura, `fundir(grafo)`, quita las implementaciones y las carpetas que se quedan vacías, pasa a la interfaz sus relaciones, sin repetir, sus líneas y su estado, y cambia las vistas. El grafo de la app no se modifica, y el diálogo lee siempre el original. Como el visualizador recibe el grafo al crearse, marcar o desmarcar el check lo destruye y crea otro: se conservan las carpetas abiertas y lo seleccionado, pero **algunas cosas pueden cambiar de sitio**. Es el único filtro que lo hace.

Comprobado con la rama 23: quedan 138 piezas, 43 carpetas y 351 relaciones; ninguna flecha pisa un edificio, no se pierde ningún paso y nada cambia de lado al abrir o filtrar.

## El visor

Un componente de Angular que envuelve el visualizador. Es lo único que lo conoce: el resto de la app habla con el visor.

```ts
@Component({ selector: 'hc-visor', … })
export class Visor {
  readonly grafo = input.required<Grafo>();
  readonly vista = input.required<Vista | null>();     // null: todo el código
  readonly filtros = input.required<Filtros>();

  readonly abrirCodigo = output<Id>();
  readonly ocultarCarpeta = output<Id>();              // se ha pulsado (✕) en el mapa
  readonly resumen = output<ResumenMapa>();            // lo de la barra de estado

  encuadrar(): void;
}

interface Filtros {
  estados: readonly IdEstado[];        // los marcados
  version: Version;
  loQueUsa: boolean;
  quienLoUsa: boolean;
  implementaciones: boolean;
  carpetasOcultas: readonly Id[];
}

interface ResumenMapa {
  ficheros: { seVen: number; total: number };
  lineas: number;
  carpetas: { abiertas: number; total: number };
  ocultas: number;
  paso: { numero: number; frase: string } | null;
}
```

- **Lo suyo**, en signals: las carpetas abiertas, lo seleccionado, el paso elegido y lo que está bajo el ratón. Vuelven al principio al cambiar `vista`, y no al cambiar `filtros`.
- De las entradas y de eso saca, con una función pura, el [`EstadoMapa`](2-visualizador.md#estadomapa), y llama a `mostrar`. La función va en su propio fichero y se prueba sin navegador.
- `visibles`: las piezas de la vista (o todas), menos las de un estado sin marcar y las de una carpeta oculta. Lleva las de las dos versiones: las de cada una las separa el visualizador.
- `lectura` es siempre `"dependencia"`.
- Las `flechas` de la vista van en `extra`, como `"acompaña"`.

### Qué hace cada clic

| Aviso del visualizador | Qué pasa |
|---|---|
| `pulsar` un fichero | Se selecciona y salen sus flechas |
| `pulsar` el fichero ya seleccionado | Se abre su código. Así funciona también el doble clic, que el visualizador no distingue |
| `pulsar` una carpeta | Se selecciona y, si está cerrada, se abre |
| `pulsar` el fondo | Se quita la selección |
| `pasar` | Se encienden el nodo y sus flechas, según el panel «Flechas» |
| `abrir`, `cerrar` | Se abre o se cierra la carpeta |
| `esconder` una carpeta | Se marca en «Ocultar carpetas». En un fichero, nada |
| `centrar` | Se selecciona la carpeta, se abre y el mapa se acerca a ella |
| `pulsar-flecha` | Nada |
| `pulsar-paso` | Se marca el paso, y su frase sale en la barra de estado |

## El diálogo de código

![El diálogo](referencias/app-codigo.png)

- Se cierra con la ✕ de arriba a la derecha, pulsando fuera o con Escape. **Es una excepción a la regla del banco**, donde pulsar fuera no cierra ningún diálogo para no perder lo escrito: aquí solo se lee.
- **Una pestaña por fichero.** Un componente de Angular tiene las de su ts, html y scss. Una interfaz de Java, la suya primero y después una por implementación.
- Arriba, el nombre y el estado; debajo de las pestañas, la ruta. Lleva números de línea, y las líneas largas se parten: sin desplazamiento horizontal no queda nada escondido.
- **Cambiado**: se abre con el diff, con un botón para verlo completo. **Nuevo** e **igual**: completo. En «Antes» se ve el texto de antes, sin diff.
- Resaltado con **Shiki**, con el `lenguaje` del JSON y su motor de JavaScript, al abrir la pestaña. Sale sin color, y diciéndolo, lo que pase de 2 MB, tenga una línea de más de 5.000 letras o sea de un lenguaje desconocido.

### El diff: línea sobre línea

Como `referencias/capturas-prototipo/11-diff-fichero-cambiado.png`. El cálculo sale de `referencias/diferencias.mjs`.

- Solo donde cambia, la línea de antes pegada encima de la de ahora, con el texto alineado. Todo apagado salvo las palabras distintas, encendidas en las dos.
- **Una línea partida en varias no es una línea reescrita.** Se empareja con el grupo entero, y la de antes **se parte igual que la nueva**. Si solo se ha repartido, sin cambiar palabras, no se marca.
- Las líneas enteras nuevas (`+`, fondo liso) y borradas (`−`, rayado y tachado) se distinguen de una palabra cambiada sin depender del color.
- Los tramos iguales se pliegan («40 líneas iguales»), con una línea de contexto, y se despliegan al pulsarlos.

Cómo se calcula:

1. Diferencia por líneas entre `antes` y `ahora`.
2. En cada tramo, emparejar cada línea de antes con un grupo de 1 a 10 líneas nuevas por las palabras que comparten (mínimo 0,5), con la combinación que más sume y sin cruzar parejas. Los comentarios solo se emparejan con comentarios. Si el tramo es demasiado grande, sale borrado y nuevo, sin emparejar, y se dice.
3. En cada pareja, diferencia por palabras enteras, nunca por letras. Los cambios pegados o separados solo por signos se juntan en uno.

## La arquitectura

Las carpetas, las reglas de quién importa a quién y la forma de escribir son las del banco (`agents_wiki/comun/front/arquitectura.md` de ese proyecto). No hay `api/`, porque no hay back.

```
human-code/lib/app/              proyecto de Angular, con su package.json
└── src/
    ├── styles/                  capas s01 a s06, como en human-markdown
    └── app/
        ├── core/grafo/          GrafoService: lee y comprueba el grafo que va en el HTML
        ├── shared/
        │   ├── ui/              marco de diálogo, check, grupo de radios, árbol con checks, pestañas y panel
        │   └── common/          main-layout, cabecera, menu-lateral, barra-estado
        └── features/mapa/
            ├── paginas/mapa/    la única página
            ├── componentes/
            │   ├── visor/       el componente, la función que saca el EstadoMapa y fundir
            │   ├── panel-estado/, panel-version/, panel-flechas/,
            │   │   panel-altura/, panel-java/, panel-carpetas/
            │   └── codigo/      un fichero con Shiki, y el diff
            └── dialogos/codigo/ el diálogo y codigo-service.ts, lo único que lo abre
```

```
menu-lateral ──vista──┐                  ┌──resumen──> barra-estado
                      ├─> página ─> visor┤
paneles ─────filtros──┘                  └──abrirCodigo──> CodigoService ─> diálogo
```

- **El estado vive en la página**, en signals: la vista elegida y los filtros. No hay un servicio de estado.
- Componentes sin sufijo `Component`, `OnPush`, zoneless, con `input()`, `output()`, `computed` y `linkedSignal`. Plantilla y estilos, en ficheros aparte.
- En las plantillas de `features/`, de Material solo los iconos; lo demás, a través de `shared/ui`.
- SCSS con BEM y tokens. Material se retoca solo con sus `*-overrides`.
- El banco no tiene barra de estado, pestañas, árbol ni un envoltorio de código ajeno a Angular: eso se diseña aquí.

**Proyecto aparte.** Angular 22 pide TypeScript 6.0, y `grafo/` y `visualizador/` usan el 7.1. La app tiene sus dependencias y sigue importando esos dos. Para compilar sus imports acabados en `.ts` hacen falta `rewriteRelativeImportExtensions` y la biblioteca `es2023` (comprobado).

## La plantilla

El resultado sigue siendo **un HTML suelto**, que se abre sin servidor ni red. Al compilar sale `plantilla.html`: la página entera, sin datos y con un hueco, `/*DATOS*/`. Está en git. Los datos los mete [`construir`](4-escaner.md#construir), en Python, que no cambia.

Comprobado con una prueba que ya se ha borrado: Angular, Material, el visualizador y un diálogo con pestañas, en un solo HTML con una política que impide pedir nada a la red. Arranca con `file://`, el diálogo se cierra al pulsar fuera y pesa 2,5 MB con los datos de la rama 23, sin Shiki ni letras. Compilar dos veces da los mismos bytes.

- `compilar.mjs` deja de llamar a esbuild: toma lo que deja `ng build` y lo mete en la página. El código va en un `<script type="module">` en línea.
- **Sin carga diferida** (`loadComponent`, `import()`): todo tiene que salir en un solo fichero de JavaScript.
- **La letra (Roboto) y los iconos van dentro**, y no se piden a Google como en el banco y en human-markdown. La política necesita `font-src data:`.
- La página conserva el `<meta name="human-code">` con el formato, que lee `construir.py`. Si no lleva datos o el formato es otro, lo dice en lugar de quedarse en blanco.
- Una prueba rápida vuelve a compilar y compara los bytes: si la plantilla guardada no es la de este código, falla.

## Pruebas

- **Vitest**, junto a cada fichero, como en el banco: sobre todo la función que saca el `EstadoMapa` (cada filtro y los pasos), `fundir`, las pestañas de una pieza y el diff.
- **Playwright**, sobre el HTML ya construido con el ejemplo: que abre con `file://` y sin errores, que cada vista y cada filtro cambian el mapa, que el segundo clic abre el código y que pulsar fuera lo cierra.

## Decisiones

Las ha tomado o aceptado la persona:

1. La app va en Angular y Angular Material, con el aspecto de human-markdown y la arquitectura del banco. **Candidata a ADR** (`agents_wiki/human-code/ADR.md`).
2. Vistas a la izquierda, filtros siempre a la vista a la derecha, mapa en el centro, información abajo.
3. El menú lo define la IA en el JSON, para cada rama. Solo es fijo «Todo el código». **Candidata a ADR.**
4. El visor es un componente con su API: recibe lo de los dos lados y da la información de la barra de estado.
5. El código se ve en un diálogo que se cierra con la ✕ o pulsando fuera.
6. Una interfaz agrupa en pestañas sus implementaciones, y un check decide si estas salen como edificios. Si no salen, la interfaz y ellas son como un solo fichero: un edificio con las relaciones, las líneas y el estado de todas. **Candidata a ADR.**
7. Se mantiene el HTML suelto, con letras e iconos dentro.
8. No se tocan el JSON ni el visualizador en esta versión.
9. El primer clic selecciona y el segundo abre el código.
10. En el mapa, (✕) marca la carpeta en «Ocultar carpetas», y Supr en un fichero no hace nada. (◎) selecciona la carpeta, la abre y acerca el mapa a ella. Pulsar una flecha no hace nada.
11. La dirección no guarda nada: al recargar se vuelve a «Todo el código».
12. Los tests de una pieza no salen en el diálogo.
13. El prefijo de los componentes es `hc`.

## Dudas pendientes

Ninguna.

## Más adelante

Piden cambiar el JSON o el visualizador, y la persona los hará después:

- **Submenús y menú libre**: un campo `menu` en el JSON, con un árbol de opciones que lleven a vistas. El componente del menú se hace desde ahora capaz de pintar un árbol.
- **Altura por todas las líneas, CC y CRAP**: el visualizador tiene que dejar elegir la medida, y el JSON, traer CC y CRAP.
- **Vistas que traigan filtros ya marcados**: otro campo en el JSON.

## Descartado

- **Saltar las implementaciones ocultas con flechas a trazos**, usando la lectura de «ejecución» del visualizador: parecen relaciones indirectas, y se pierden las de los modelos y los DTO.
- **Seguir con TypeScript sin framework**: la persona la quiere en Angular.
- **Un menú con grupos fijos** («Pantallas», «Elegidas por la IA»): lo que hay que mirar cambia con cada rama.
- **Servir la app con un servidor**, como human-markdown: el HTML suelto funciona también con Angular.
- **Reutilizar el diseño de la primera app**: se empieza de cero.

## Fuera de alcance

- Las capturas de las pantallas y el buscador: más adelante.
- De la primera app: tirar del hilo, «Comparar con…», comparar con el hermano, «Qué mirar», las notas de una vista, la lista de ficheros fuera del mapa y la frase de «qué estás viendo». Sus datos siguen en el JSON.
- Cambiar `grafo.json`, el visualizador o el escáner.
- Las tareas para construirla, que van en otro plan.
