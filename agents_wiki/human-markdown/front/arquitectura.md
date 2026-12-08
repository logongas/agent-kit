---
description: Carpetas de front/src/app (api, core, shared, features), dónde va cada cosa, cómo se nombra, las rutas, quién puede importar de quién y cómo se compila (en back/public) y se trabaja con el back que lo sirve, el token y las APIs que usa, el polling de la versión de spec.json, cómo guarda lo que hace la persona, los artefactos (un componente singular y uno plural por tipo) y cuánto ancho piden las tablas de reglas y las fichas
---

# Arquitectura del front

El front es una app de Angular 22 con Angular Material, con componentes *standalone*, `input()` e
`inject()`. Todo va en `/human-markdown/front/src`: el SASS global en `styles/` (ver
[Sistema de diseño](sistema-diseno/TEMA.md)) y los componentes en `app/`.

La idea que lo explica todo: **los componentes los pone Angular Material** (ADR-01 de
[ADR.md](ADR.md)). No se programan tablas, tarjetas, campos, menús ni diálogos: se usan los de
Material y se cambia su aspecto con sus tokens. Por eso hay carpetas que parecería que van a estar
llenas y están casi vacías.

## Árbol

Los nombres entre `<>` son huecos: `<funcionalidad>` es el nombre de la funcionalidad,
`<controller>` el del controller del back y `<nombre>` el del componente.

```
front/src/
├─ index.html                             solo <mlt-app> y las fuentes del texto y de los iconos
├─ main.ts                                arranca App con appConfig
├─ styles.scss                            los @use de styles/ y el tema de Material
├─ styles/                                todo el SASS global, ver sistema-diseno/
└─ app/
   ├─ app.ts / app.html                   el componente raíz mlt-app: solo <router-outlet />
   ├─ app.config.ts                       los providers de toda la app
   ├─ app.routes.ts                       una ruta por funcionalidad
   ├─ api/                                todo lo que habla con el back
   │  ├─ api.ts                           API_BASE_URL, apiUrl() y mensajesError()
   │  ├─ <controller>/                    servicio de un controller del back y los modelos que devuelve
   │  └─ views/                           modelos que devuelven varios controllers
   ├─ core/
   │  ├─ token/                           el token de la API y el interceptor que lo manda
   │  └─ <tema>/                          servicio sin interfaz común a toda la app (spec/, revision/…)
   ├─ shared/                             componentes con interfaz que no son una funcionalidad
   │  ├─ ui/                              genéricos: no saben nada de esta app
   │  │  ├─ componentes/<nombre>/         componente de interfaz reutilizable, con selector mlt-*
   │  │  ├─ dialogos/<nombre>/            diálogo reutilizable, con su -service.ts
   │  │  └─ layout/<nombre>/              contenedor que coloca a otros componentes
   │  └─ common/<nombre>/                 pieza propia de esta app que no es funcionalidad (el marco…)
   └─ features/
      └─ <funcionalidad>/                 una funcionalidad del menú, en singular
         ├─ paginas/                      <funcionalidad>.routes.ts y las páginas
         │  └─ <nombre>/                  página que crea el router; sin selector
         ├─ dialogos/<nombre>/            diálogo de la funcionalidad, con su -service.ts; sin selector
         ├─ componentes/<nombre>/         componente de negocio reutilizable, con selector mlt-*
         └─ <subfuncionalidad>/           parte con su propia opción de menú; dentro, las mismas carpetas
```

Cada componente es una carpeta con su `.ts`, su `.html`, su `.spec.ts` y, si lo necesita, su
`.scss`, todos con el nombre de la carpeta en kebab-case (`producto-ficha/producto-ficha.ts`).

## La raíz

- `app.ts` y `app.html`: el componente raíz no pinta nada, solo tiene el `<router-outlet />`. El
  marco (cabecera, menú y pie) va en `shared/common/main-layout`, para que una página sin marco
  (como un login) pueda salir sin él.
- `app.config.ts`: lo que vale para toda la app. Conecta las piezas de las otras carpetas: las
  rutas de `app.routes.ts`, `provideHttpClient` con los interceptores de `core/` (`tokenInterceptor`,
  ver [core/](#core)), y el idioma y la
  moneda (`registerLocaleData(localeEs)`, `LOCALE_ID` `es-ES` y `DEFAULT_CURRENCY_CODE` `EUR`).
- `styles.scss`: carga las carpetas de `styles/` y aplica el tema de Material (ver
  [Sistema de diseño](sistema-diseno/TEMA.md)).

## api/

Refleja el API del back: una carpeta por controller, en kebab-case y sin `Controller`.

- `api.ts`: la URL base `API_BASE_URL`, la función `apiUrl()`, que monta todas las URL del API, y
  `mensajesError()`, que saca los mensajes de una respuesta de error.
- `<controller>/`: el servicio `<controller>-api.ts`, su `.spec.ts` y los `.model.ts` de lo que
  devuelve. Cada método devuelve un `httpResource`, que es lo que recibe `mlt-recurso` en la página:

  ```ts
  // ProductoController
  @Injectable({ providedIn: 'root' })
  export class ProductoApi {
    getProductos() {
      return httpResource<Producto[] | null>(() => apiUrl('Producto'));
    }

    getProducto(id: Signal<number>) {
      return httpResource<Producto | null>(() => apiUrl('Producto', id()));
    }
  }
  ```
- `views/`: los modelos que devuelven varios controllers, para que ninguna carpeta de controller
  dependa de otra.

Lo que no es un recurso que enseñe una pantalla (consultar la versión, guardar, enviar, leer un
dato suelto) devuelve una `Promise` en vez de un `httpResource`, y lo llama un servicio de
`core/`: `SpecApi.version()`, `VistaApi.guardar()` (`PATCH /api/vista`), `AgenteApi.leer()` y
`PeticionApi.enviar()`. Si falla, el error (`HttpErrorResponse`) se propaga y se enseña con
`mensajesError()`. Qué hace cada endpoint está en [API](../comun/api.md).

## core/

Servicios y funciones sin interfaz comunes a toda la app, cada uno en la carpeta de su tema
(`core/navegacion/` tiene el destacado temporal de un elemento, el *flash*, y los matchers de
ruta). Un tema puede usar a otro de `core/` si no hay ciclos.

- `core/token/`: `TokenService` lee el token de la API del `<meta name="hm-token">` que pone el
  back en el `index.html`, y `tokenInterceptor` lo manda en la cabecera `X-HM-Token` en toda
  llamada a `/api` (las demás URL y una página sin meta pasan sin cabecera). Sin token válido el
  back responde 401 (ver [API](../comun/api.md)).
- `core/spec/`: `SpecService` carga `spec.json` y es el modelo que leen todas las páginas.
  Consulta `GET /api/spec/version` al crearse y cada 2 s y, si cambia, lo vuelve a leer sin tapar
  la pantalla: `modelo` conserva el último bueno mientras carga o si la recarga falla, y
  `anotarVersion()` da por conocida la versión de una escritura propia para no recargar por ella
  (ADR-11 de [ADR.md](ADR.md)). En qué pantalla ocurre cada paso y si es una acción de la
  persona no se deciden en el front: se leen de `ocurreEn` y `esAccion` (`Paso` de
  `core/spec/modelo.ts`; el árbol del caso de uso, `construirArbol`, usa `esAccion` y no mira los
  verbos del texto); y las operaciones de una pantalla, con su «cuándo», salen de sus `acciones`
  (ADR-05 de [back/ADR.md](../back/ADR.md)). Como los calcula el back, la huella de revisión de un
  caso de uso o un escenario no cuenta el `ocurreEn` ni el `esAccion` de sus pasos
  (`sinCalculadoPorElBack`): regenerar `spec.json` no da por cambiado lo revisado.
- `core/revision/` y `core/vista/`: el revisado, los pendientes y las posiciones de los diagramas
  (`RevisionService`, `PendienteService`, `PosicionesService`). Parten de la `vista` de
  `spec.json` y guardan cada cambio con `VistaApi.guardar`; no usan `localStorage` ni hay botón
  de exportar (ADR-10 de [ADR.md](ADR.md)). Si falla el guardado avisan con un snackbar con los
  mensajes del back, y el revisado y los pendientes deshacen el cambio.
- `core/peticion/`: `PeticionService` monta el texto de la petición y lo envía; también lee el
  agente destino con `GET /api/Agente` (ADR-12 de [ADR.md](ADR.md)).

## shared/

- `ui/`: lo genérico, que no conoce esta app y podría llevarse a otra.
  - `componentes/`: componentes de interfaz, uno por carpeta.
  - `dialogos/`: diálogos reutilizables, uno por carpeta con su componente y su `-service.ts`
    (ver [Diálogos](dialogo/TEMA.md)).
  - `layout/`: contenedores que colocan a otros componentes (`mlt-pagina`,
    `mlt-layout-formulario`).
- `common/`: lo propio de esta app que no es una funcionalidad: el marco y lo que usan varias
  funcionalidades.
  - `main-layout`: `mat-sidenav-container` con el menú a la izquierda y el `<router-outlet>` a la
    derecha. En móvil el menú flota (`mode="over"`) y en escritorio se queda fijo (`mode="side"`).
    El menú y el `<router-outlet>` solo se crean cuando los datos que leen ya han cargado
    (ADR-09 de [ADR.md](ADR.md)).
  - `cabecera`: `mat-toolbar`, con el menú del usuario en un `mat-menu`.
  - `menu-lateral`: `mat-nav-list` con un `<a mat-list-item routerLink="...">` por opción.
  - `pie`.
  - `artefacto`: no es un componente, son las clases base de los que enseñan
    [artefactos](#artefactos).

### Cuándo se crea un componente en shared/ui/componentes

No hay un componente propio por cada componente de Material. Se crea uno solo en dos casos:

- **Material no lo tiene**: el título de una página, los mensajes de error, un campo de solo
  lectura.
- **El mismo código de Material se repite en muchas páginas**: una tabla de Material es un
  `matColumnDef`, un `matHeaderCellDef` y un `matCellDef` por columna, más las filas; con
  `mlt-tabla` es una línea por columna.

Un componente que solo envuelve a uno de Material sin aportar nada sobra: un `mlt-icono` que por
dentro es un `mat-icon` solo esconde la API de Material. Por eso `mat-icon` se usa directamente.

| Componente | Por dentro | Qué aporta |
|------------|------------|------------|
| `mlt-tabla` | `mat-card` y `mat-table` | Las columnas con `<mlt-columna>`, el `id` y el `data-ask` de cada fila (`idFila`, para el flash, y `askFila`, para el robot) y, sin tarjeta, desplazamiento horizontal si no cabe |
| `mlt-tarjeta` | `mat-card` | El título con icono y que se pueda plegar |
| `mlt-campo-edicion` | `mat-form-field` y `matInput` | Etiqueta, campo y el botón de ver la contraseña |
| `mlt-cargando` | `mat-progress-bar` | La barra mientras carga, los errores si falla y el contenido al terminar |
| `mlt-recurso` | `mlt-cargando` | Recibe un `httpResource` de `api/` y pasa sus datos a la tabla o la ficha de dentro. La barra y los errores salen solo mientras no ha tenido ningún valor: una recarga no tapa lo ya enseñado |
| `mlt-dialogo` | `mat-dialog-close` | El marco de todos los diálogos: título y botón de cerrar |
| `mlt-titulo`, `mlt-texto`, `mlt-mensajes`, `mlt-campo-lectura` | HTML propio | Material no tiene nada parecido |

**La excepción es el botón** (`<button boton>`): no usa `matButton`, tiene su propio CSS con BEM y
tokens (ADR-04 de [ADR.md](ADR.md)). Copia las medidas y los estados de los botones de Material 3,
pero no sus clases.

## features/

Una carpeta por funcionalidad del menú, en singular. Dentro van hasta tres carpetas, cada una con
una subcarpeta por componente y solo si tiene algo:

| Carpeta | Qué va | Selector | `.scss` |
|---------|--------|----------|---------|
| `paginas/` | Las que crea el router, y el fichero de rutas `<funcionalidad>.routes.ts` | No | Nunca |
| `dialogos/` | Las que se abren con su `-service.ts` (ver [Diálogos](dialogo/TEMA.md)) | No | Si lo necesita |
| `componentes/` | Componentes de negocio reutilizables: fichas, resúmenes | `mlt-*` | Sí: es lo que es solo de esta app |

- **Páginas**: lo que más hay y lo más sencillo. Un `.ts` que pide los datos a `api/` y un `.html`
  que coloca componentes de `shared/`. Lo que decide qué enseña (qué elemento está activo según la
  URL, los grupos de una lista, un resumen) va en un `.ts` puro al lado de la página, con su
  `.spec.ts`. En sus plantillas solo aparecen dos etiquetas de Material,
  `mat-icon` y `mat-progress-bar`; todo lo demás llega envuelto en un `mlt-*`:

  ```html
  <mlt-pagina>
    <mlt-titulo tamanyo-xl titulo="Productos" icono="inventory_2" descripcion="Todo lo que se vende." />

    <mlt-recurso [recurso]="recursoListado">
      <mlt-tabla pulsable (filaPulsada)="abrir($event)">
        <mlt-columna campo="nombre" titulo="Nombre" destacada />
        <mlt-columna campo="precio" titulo="Precio" numerica />
      </mlt-tabla>
    </mlt-recurso>
  </mlt-pagina>
  ```
- **Subfuncionalidades**: una funcionalidad con varias partes que tienen su propia opción en el
  menú lleva una carpeta por parte, cada una con sus propias `paginas/`, `dialogos/` y
  `componentes/`.
- Una funcionalidad puede usar los `componentes/` y los `dialogos/` de otra. Las `paginas/` de otra
  no se importan nunca: se llega a ellas navegando con el router.

## Artefactos

Un **artefacto** es una pieza de la especificación de un tipo concreto. Cada tipo tiene dos
componentes, en los `componentes/` de su funcionalidad (ADR-14 de [ADR.md](ADR.md)):

- **Singular** (`mlt-validacion`): enseña uno, con `estilo` `completo` (el de por defecto, con todo
  lo que tiene) o `resumido` (una línea o un chip).
- **Plural** (`mlt-validaciones`): enseña varios del mismo tipo. No pone título, que lo pone quien
  lo usa, y con la lista vacía no pinta nada: el título va dentro de un `@if` que mira si hay
  alguno.

No hay un `mlt-artefacto` que se use en las plantillas. Lo común está en las clases base abstractas
de `shared/common/artefacto/`:

| Clase | Inputs | Qué define cada tipo |
|-------|--------|----------------------|
| `Artefacto<T>` | `artefacto` (lo que se enseña) y `estilo` | `claveRevision` (la del check), `idDom` (el `id` que destaca el flash, o `null`) y `ask` (el `data-ask`) |
| `Artefactos<T>` | `artefactos` (la lista) y `conDonde` (decir dónde vive cada uno; por defecto no) | Su plantilla |

Los inputs se llaman igual en todos los tipos (`[artefacto]`, `[artefactos]`, no `[regla]` ni
`[operacion]`). El estilo propio de un tipo (sus columnas, sus tonos) va en sus componentes, en lo
que pintan ellos: `shared/ui` no recibe nada de negocio.

| Tipo | Singular | Plural |
|------|----------|--------|
| Validación (`VAL`) | `mlt-validacion` | `mlt-validaciones` |
| Regla de negocio (`RN`) | `mlt-regla-negocio` | `mlt-reglas-negocio` |
| Restricción (`RES`) | `mlt-restriccion` | `mlt-restricciones` |
| Campo calculado (`CC`) | `mlt-campo-calculado` | `mlt-campos-calculados` |
| Regla de pantalla (`RUI`) | `mlt-regla-pantalla` | `mlt-reglas-pantalla` |
| Operación | `mlt-operacion` | `mlt-operaciones` |

**Pendientes de seguir el patrón:** entidad, campo, caso de uso, escenario, pantalla, requisito,
actor y pendiente. Aunque alguno tenga ya un componente con su nombre (`mlt-escenario`), no hereda
de estas clases.

- **Reglas** (`features/regla/componentes/`): el plural es una tabla (`mlt-tabla` sin tarjeta) con
  el check de revisión en cada fila, y con `conDonde` añade la columna «Dónde»
  (`mlt-regla-donde`). Lo que es igual en los cinco tipos está en `artefacto-regla.ts` (las clases
  `ArtefactoRegla` y `ArtefactosRegla`, de las que heredan) y en `regla-comun.ts` (el `data-ask`,
  el enlace del «Dónde» y los títulos `CABECERAS_REGLAS`).
- **Operaciones** (`features/entidad/componentes/`): `mlt-operacion` completa es una tarjeta, con
  sus validaciones y reglas de negocio en tablas, y resumida es el chip «Entidad › Operación» que
  lleva a la entidad. `mlt-operaciones` es una lista de tarjetas: admite un
  `<ng-template let-operacion>` que pinta encima de cada una y un `askElemento` para el `data-ask`
  de cada bloque, y con `conDonde` cada tarjeta dice su entidad.
- **`sinId`**: quita el `id` cuando lo mismo puede estar dos veces en pantalla, como la ficha
  emergente de una regla abierta encima de la tabla que tiene su fila.
- La ficha emergente de una referencia (`ref-popover`) usa los singulares de las reglas, que a su
  vez usan `mlt-ref`, que abre esa ficha: por eso los importa con `forwardRef`.

### Las tablas de reglas piden ancho

Dentro de las fichas de entidad y de pantalla son tablas de hasta seis columnas:

- Cada plural de reglas compacta las celdas redefiniendo el token de diseño `--tabla-celda-padding`.
- Las dos fichas solo ponen sus dos paneles lado a lado desde 1280px de ancho **de la ficha**
  (`@container`, `$ancho-dos-columnas` en su `.scss`); por debajo, las operaciones van debajo de
  los datos (ADR-15 de [ADR.md](ADR.md)).
- Una `mlt-tabla` sin tarjeta va envuelta en `.c-tabla__desplazable`, que se desplaza en horizontal
  si no cabe. Su holgura (`--tabla-desplazable-holgura`, compensada con margen negativo) es para
  que no se recorte el halo del flash de una fila.
- La ficha recorta lo que sale de su marco (`--ficha-entidad-overflow`,
  `--ficha-pantalla-overflow`); su diálogo lo pone a `auto` para que se pueda llegar al final.

## Rutas

Las rutas de las páginas de una funcionalidad van en su `paginas/<funcionalidad>.routes.ts`,
relativas a la ruta de la funcionalidad, y cada página se carga con `loadComponent`:

```ts
export const routes: Routes = [
  { path: '', loadComponent: () => import('./producto-listado/producto-listado').then((m) => m.ProductoListado) },
  { path: ':id', loadComponent: () => import('./producto-formulario/producto-formulario').then((m) => m.ProductoFormulario) },
];
```

`app.routes.ts` no conoce las páginas: tiene una ruta por funcionalidad que carga su fichero con
`loadChildren`. Todas son hijas de `main-layout`, que pinta el marco y pone la página en su
`<router-outlet>`; lo que no lleva marco (un login) va fuera:

```ts
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./shared/common/main-layout/main-layout').then((m) => m.MainLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'productos' },
      { path: 'productos', loadChildren: () => import('./features/producto/paginas/producto.routes').then((m) => m.routes) },
      {
        path: 'administracion',
        children: [
          { path: 'usuarios', loadChildren: () => import('./features/administracion/usuario/paginas/usuario.routes').then((m) => m.routes) },
        ],
      },
    ],
  },
  { path: '**', redirectTo: 'productos' },
];
```

- Las URL van en plural y en kebab-case (`/productos`, `/pedidos/:id`), aunque las carpetas vayan
  en singular.
- Si `/productos` y `/productos/:id` enseñan la misma página (lista y panel), son **un solo
  `Route` con un `matcher`** de `core/navegacion/matchers.ts`, no dos (ADR-07 de [ADR.md](ADR.md)).
  Con `withComponentInputBinding` el segmento llega a la página como `input()`.
- El detalle de un elemento que se abre encima de una página (un diálogo) va en un parámetro de
  consulta (`?entidad=Cuenta`), no en un segmento (ADR-08 de [ADR.md](ADR.md)).
- Las subfuncionalidades cuelgan de una ruta sin página (`administracion`) que solo agrupa sus
  `children`.

## Quién usa a quién

Cada carpeta solo importa de las que tiene por debajo. Si una importación va al revés, el código
está en la carpeta equivocada.

| Carpeta | Puede importar de |
|---------|-------------------|
| `features/` | `shared/`, `core/`, `api/` y los `componentes/` y `dialogos/` de otra funcionalidad |
| `shared/common/` | `shared/ui/`, `core/` y `api/` |
| `core/` | `api/` y otro tema de `core/` si no hay ciclos |
| `shared/ui/` | Solo de `shared/ui/` |
| `api/` | Solo de `api/` |

El error típico es un componente de `shared/ui/` que importa un modelo de `api/`: una tabla que
recibe `Producto[]` en vez de una lista de cualquier cosa. En cuanto conoce la app ya no es
genérico, y su sitio es `features/<funcionalidad>/componentes/`.

## Compilar y trabajar con el back

El front lo usa la persona servido por **el back**, en su mismo puerto, y el build
sale directamente donde el back lo busca. `outputPath` de `front/angular.json` es `../back/public`,
así que `ng build` deja `back/public/browser/index.html` y sus ficheros (esa carpeta la ignora git).
El back reparte el `index.html` con el token de la API en un `<meta name="hm-token">`; ver
[Arquitectura del back](../back/arquitectura.md) y [API](../comun/api.md).

- **Compilar**: `cd front && npx ng build`.
- **Desarrollar**: dos procesos, el back arrancado (`HM_SPEC` y `HM_PANEL`, o con su comando
  `start`) y `cd front && npm start`, que es `ng build --watch --configuration development`. El
  back lee el `index.html` del disco en cada petición, así que basta recargar el navegador en
  `http://127.0.0.1:3000/`. No hay proxy ni mock: no se usa `ng serve` contra el back, porque la
  página tiene que venir del back para llevar el token y para que `Host` y `Origin` sean los suyos
  (ADR-13 de [ADR.md](ADR.md)).
- El front llama al API con rutas relativas (`/api/...`, `API_BASE_URL`), que son del mismo
  origen que la página.

## Skills

Para programar Angular y Angular Material se usan los skills del grupo `angular` del kit
(`angular-developer` y `angular-material-developer`; de dónde salen y cómo se actualizan, en
[`/skills/angular/AGENTS.md`](/skills/angular/AGENTS.md)), y para el back los del grupo `nestjs`.
Están enlazados con rutas relativas en `/human-markdown/.claude/skills`, que Claude Code descubre al
trabajar en los ficheros de `/human-markdown/`: el instalador no instala grupos de proyecto en el
propio kit.
