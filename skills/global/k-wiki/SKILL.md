---
name: k-wiki
description: Documentación del proyecto - el proyecto tiene una wiki con toda su documentación - qué hace y para quién (dominio), arquitectura de cada parte y cómo se comunican, cómo se compila, despliega y trabaja en él, decisiones (ADR), glosario y temas (asuntos grandes partidos en varias páginas). Cargar este skill SIEMPRE que haga falta saber algo del proyecto, antes de buscarlo en el código (al empezar cualquier tarea, ante cualquier duda sobre qué hace, cómo está construido o por qué es así, y antes de proponer o hacer un cambio que pueda chocar con una decisión documentada), y SIEMPRE antes de crear, cambiar, mover o borrar algo en ella (al documentar una funcionalidad, una decisión, un término o un tema, al crear la wiki de un proyecto que no la tiene, cuando un cambio en el código deja desfasada una página o cuando se pida actualizar la documentación). Este skill dice dónde está la wiki, cómo está organizada y cómo se lee y se escribe; no leerla ni escribirla sin cargarlo.
---

# k-wiki

La wiki documenta un proyecto de software para que un agente (o una persona) que llega a él
entienda qué hace, cómo está construido y por qué, sin tener que deducirlo del código. Es una
carpeta normal de Markdown en castellano. La fuente de todo lo que se escribe en ella es el código
del proyecto.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Dónde está

La carpeta de la wiki es la entrada `wiki` del `agents.config.json` de la raíz del repositorio; si
el fichero o la entrada no existen, es `agents_wiki`. En lo que sigue, `<wiki>` es esa carpeta.

**Si `<wiki>/index.md` no existe, el proyecto no tiene wiki**: al leer, no hay nada que leer y se
sigue con la tarea; al escribir, se crea con la primera página, junto con su `index.md`.

**Si `index.md` existe, el proyecto tiene wiki**, aunque aún no tenga ninguna página: el
instalador del kit la crea con un `index.md` que solo lleva el título. Al leer, si no lista
ninguna página, no hay nada más que leer; al escribir la primera página se completa ese
`index.md` con el resumen.

## Cómo está organizada

Lo que cuenta cada fichero se sabe por su carpeta y su nombre, sin abrirlo. Por ejemplo, la wiki
de una aplicación con front en Angular y back en Java:

```
<wiki>/
├─ index.md                  ← entrada: resumen del proyecto y todas las páginas
├─ dominio/                  ← intención: qué hace la aplicación y para quién
│  ├─ glosario.md            ← las palabras del dominio
│  ├─ usuarios.md            ← roles y qué puede hacer cada uno
│  ├─ cliente.md             ← un concepto del dominio por página
│  ├─ factura.md
│  ├─ cuenta-bancaria.md
│  └─ ventas.md              ← un proceso que cruza varios conceptos
├─ comun/                    ← lo técnico que es de todas las partes
│  ├─ ADR.md
│  ├─ arquitectura.md        ← visión general: qué partes hay y cómo se comunican
│  ├─ api.md                 ← contrato entre front y back: REST, errores, autenticación
│  ├─ compilar-y-arrancar.md
│  ├─ despliegue.md
│  ├─ e2e.md
│  └─ git.md                 ← commits, ramas, issues
├─ front/                    ← lo técnico de una parte
│  ├─ ADR.md
│  ├─ arquitectura.md
│  ├─ diseno-grafico.md
│  ├─ glosario.md            ← las palabras propias del front: qué es un «diálogo»
│  ├─ componente/            ← un tema: demasiado para una sola página
│  │  ├─ TEMA.md
│  │  ├─ templates/
│  │  └─ examples/
│  └─ dialogo/
│     ├─ TEMA.md
│     └─ examples/
└─ back/
   ├─ ADR.md
   ├─ arquitectura.md
   ├─ glosario.md            ← las palabras propias del back: qué es un «módulo»
   ├─ seguridad.md
   ├─ repository/
   │  ├─ TEMA.md
   │  ├─ templates/
   │  └─ examples/
   └─ servicio/
      ├─ TEMA.md
      └─ examples/
```

### Carpetas

| Carpeta | Qué contiene |
|---------|--------------|
| `dominio/` | Intención: qué hace la aplicación, para quién y por qué. Una página por concepto del dominio (`factura.md`), y una por cada proceso que cruza varios conceptos (`ventas.md`). Los usuarios y sus roles, en `usuarios.md`. Aquí no se habla de código |
| Una por parte del proyecto | Lo técnico de esa parte: cómo está hecha y cómo se trabaja en ella. Se llama como se conoce a la parte (`front/`, `back/`, `app/`) |
| `comun/` | Lo técnico que es de todas las partes. Solo existe si el proyecto tiene más de una |

### Ficheros

| Nombre | Qué es |
|--------|--------|
| `index.md` | La entrada de la wiki. Solo en la raíz (ver [Índice](#índice)) |
| `glosario.md` | Las palabras propias de lo que hay en su carpeta. Como mucho uno por carpeta (ver [Glosario](#glosario)) |
| `ADR.md` | Las decisiones de lo que hay en su carpeta. Como mucho uno por carpeta (ver [Decisiones](#decisiones)) |
| `TEMA.md` | La entrada de un tema (ver [Temas](#temas)) |
| Cualquier otro | Una página sobre un concepto, con su nombre en minúsculas y `-` entre palabras (`arquitectura.md`, `cuenta-bancaria.md`) |

`index.md`, `glosario.md`, `ADR.md` y `TEMA.md` son nombres reservados: no se usan para otra cosa.

### Página o tema

Es solo una cuestión de tamaño. Un asunto se cuenta en una **página**; cuando es tan grande que no
cabe en una, se convierte en un **tema**: una carpeta con el nombre del asunto, con varias páginas
y un `TEMA.md` que las presenta (ver [Temas](#temas)).

## Cómo se lee

- Se empieza por `<wiki>/index.md`. Con la descripción de cada página se elige qué leer sin abrir
  ninguna.
- La carpeta dice qué clase de cosa es: el dominio en `dominio/`, lo técnico en la carpeta de su
  parte o en `comun/`.
- Antes de proponer o hacer un cambio en algo, se lee entero el `ADR.md` de su carpeta (y el de su
  tema, si lo tiene), para no repetir algo ya descartado.
- En un tema se entra siempre por su `TEMA.md`: sus páginas no se entienden sin él. Si tiene
  plantillas, ejemplos o scripts, se usan.
- Ante un término que no se entiende, y al poner nombres en el código, se mira el `glosario.md`
  de su carpeta y el de `dominio/`:

  ```bash
  find <wiki> -name glosario.md
  ```
- Cada página, salvo `index.md`, empieza con un frontmatter que solo tiene su `description`. Con
  `grep` se ven todas sin abrirlas, también las de dentro de los temas, que no están en el índice:

  ```bash
  grep -r --include=*.md "^description:" <wiki>/
  find <wiki> -name ADR.md
  find <wiki> -name TEMA.md
  ```

- La wiki cuenta solo cómo es ahora el proyecto y por qué. Lo que dice está vigente; no hay
  histórico (está en git).
- Si una página contradice al código, manda el código.
- Lo que no está en la wiki se busca en el código: la wiki no copia listas que ya están en él
  (endpoints, componentes, ficheros).

## Cómo se escribe

### Qué se documenta

- Qué hace la aplicación, para quién y con qué conceptos del dominio.
- Cómo está construida: arquitectura de cada parte, cómo se comunican, modelo de datos,
  convenciones.
- Por qué es así: decisiones tomadas y alternativas descartadas.
- Qué significan las palabras del proyecto.
- Cómo se compila, configura, arranca y despliega, y cómo se trabaja (commits, issues).

**Fuera:**
- Lo que ya dice el código y se consulta en él. Una página no lista los componentes o los
  endpoints que hay: dice cómo se hacen y dónde consultarlos.
- El histórico de cambios.
- Las instrucciones generales para agentes, que van en `AGENTS.md`.
- Los planes, que van en la carpeta `planes` de `agents.config.json`. La wiki nunca los enlaza ni
  los menciona: no se mantienen y quedan desfasados. Lo que valga de ellos (el porqué, lo
  descartado) se reescribe en la wiki para que se entienda sin leerlos.

### En qué orden

Antes de tocar un fichero se decide todo, en este orden:

1. **Qué páginas**: qué hay que contar y de qué clase es cada cosa (dominio, técnica, glosario o
   decisión). Para cada una, si se crea, se cambia, se mueve o se borra. Antes de crear una se
   mira en `index.md` si ya hay una que lo cuente: entonces se cambia esa. Si algo no cabe en una
   página, o una página ha crecido demasiado, se decide aquí convertirlo en tema.
2. **El nombre de cada fichero** (ver [Ficheros](#ficheros)).
3. **La carpeta de cada fichero** (ver [Carpetas](#carpetas)). Una decisión va en el `ADR.md` de
   la carpeta de lo que decide, o en el de su tema si es de un tema. Un término va en el
   `glosario.md` de la carpeta de lo que nombra: en `dominio/` si es del negocio, en la de su
   parte si es un término técnico propio de ella.
4. **El contenido de cada fichero**, siguiendo su formato. Al terminar se actualiza `index.md`.

### Reglas al escribir

- Cuando algo cambia se reescribe la página que lo describe, sin entradas "antes era X, ahora es
  Y" ni nombres o rutas que ya no existen.
- Se cita el código con su ruta, y con línea cuando ayuda. Lo que no se pueda comprobar en el
  código no se afirma.
- Las páginas de `dominio/` no hablan de código.
- La regla que sale de una decisión se escribe también en la página que la aplica, citando el
  ADR por su número.
- Si una página contradice al código, se corrige la página. Si contradice a otra página, se
  corrigen las dos para que digan lo mismo.

## Formato de una página

Cada página, salvo `index.md`, empieza por un frontmatter que solo lleva su descripción, y
después su título:

```markdown
---
description: Una frase que dice qué contiene la página
---

# Título legible
```

- `description` es lo que se lee para decidir si se abre la página: dice qué contiene, no solo de
  qué trata. Si la página está en `index.md`, es la misma frase que la acompaña allí; si cambia
  una, se cambia la otra.
- El frontmatter tiene que ser YAML válido: si la frase lleva `: ` o empieza por un carácter
  especial, va entre comillas.

## Rutas

- Una ruta con `/` inicial parte siempre de la raíz del repositorio (`/<wiki>/front/componente/TEMA.md`,
  `/back/src/main/App.java`).
- Sin `/` inicial, parte de la carpeta del fichero que la contiene (`../comun/ADR.md`).
- Con un esquema es una URL (`https://angular.dev/guide/signals`).
- Se usa la forma que quede más corta y clara.
- Solo `[texto](destino)` es un enlace. Los `[[wikilinks]]` no lo son.

## Glosario

Puede haber un `glosario.md` en cada carpeta, con las palabras propias de lo que hay en ella. Lo
normal es uno en `dominio/`, porque las palabras nuevas suelen ser las del negocio; pero una parte
puede tener el suyo para sus términos técnicos propios: en `front/`, qué es un «diálogo»; en
`back/`, qué se llama «módulo» en este proyecto.

Lleva el frontmatter de cualquier página, su título y después **un término por línea**, en orden
alfabético:

```markdown
---
description: Las palabras de la facturación y qué significan
---

# Glosario

- **Factura emitida**: la que ya tiene número. No se modifica ni se borra; se corrige con una rectificativa.
- **Rectificativa**: factura que corrige una emitida. Lleva su propia serie y cita la factura que corrige.
- **Serie**: secuencia de numeración de un tipo de factura (`F` para las normales, `R` para las rectificativas). El número es correlativo por serie y año.
```

- **Solo las palabras con un sentido propio en el proyecto**: «rectificativa», o lo que el front
  llama «diálogo» y el back «módulo», sí; «endpoint» o «DTO», no.
- **El código y lo que se escriba usan esos términos, con ese sentido, y no sinónimos**: si el
  glosario dice «rectificativa», la clase es `FacturaRectificativa`, no `FacturaCorreccion`. Si el
  código y el glosario no coinciden, se le dice al usuario en vez de cambiar uno de los dos sin más.

## Temas

Un tema es un asunto demasiado grande para una página, partido en varias páginas dentro de una
carpeta con su nombre. Va donde iría la página: en `dominio/`, en la carpeta de su parte o en
`comun/`. Cuando una página crece tanto que hay que partirla, se convierte en tema: se crea la
carpeta con su nombre, el contenido se reparte entre `TEMA.md` y las páginas nuevas, y en
`index.md` la página se sustituye por el `TEMA.md`.

- Su única entrada es `TEMA.md`. Lo primero de su contenido, tras el título, es un índice de todos
  los ficheros del tema, cada uno con una frase de lo que contiene. Desde él se abre lo que haga
  falta.
- **NUNCA se pone en `index.md` nada de lo que hay en la carpeta de un `TEMA.md` ni en sus
  subcarpetas**: de un tema, `index.md` solo enlaza su `TEMA.md`. Las páginas de un tema no tienen
  sentido sin leer antes su `TEMA.md`.
- Es cerrado: desde fuera solo se enlaza su `TEMA.md`. Dentro, los ficheros pueden enlazarse
  entre sí.
- No contiene otros temas: no hay ningún `TEMA.md` en sus subcarpetas.
- Sus páginas siguen las mismas reglas de nombre y formato que el resto.
- Si en el tema se han tomado decisiones, van en su `ADR.md`.
- Subcarpetas, todas opcionales:
  - `templates/`: plantillas literales con huecos, para cuando hay que generar un fichero.
  - `examples/`: cómo queda lo que hay que generar, con nombres que digan de qué es cada ejemplo.
    Mejor un buen ejemplo que una buena descripción.
  - `references/`: documentación de referencia, como la documentación oficial de una librería.
  - `scripts/`: scripts (bash, Python…) que hacen parte de la tarea. Si algo se puede hacer con un
    script en vez de gastar tokens, se hace con un script; si existe uno, se usa.
  - `assets/`: esquemas, XSD, imágenes…

## Decisiones

Un `ADR.md` explica por qué algo es como es y qué se descartó, para no volver a probarlo. Cada
decisión es una sección con este formato:

```markdown
## ADR-01 · Título que dice la decisión

**Contexto:** qué problema había.
**Decisión:** qué se hace.
**Alternativas descartadas:** qué se probó o se pensó y por qué no.
**Consecuencias:** qué implica.
```

- **Solo es un ADR lo que no es obvio.** Hace falta que hubiera una elección de verdad, con
  alternativas razonables, y un porqué que no se deduce del código: algo que otro podría proponer
  cambiar y que, sabiendo por qué no, se ahorra volver a probarlo. Si no hay alternativa que
  descartar, no es una decisión.
- **No son ADR**: un valor o una constante que se ve en el código ("El tamaño máximo de un código
  es de 32 caracteres"), lo que hace el código contado con otras palabras, lo que es la forma
  habitual de hacerlo con esa tecnología, ni un cambio respecto a lo anterior ("antes eran 64"),
  que es histórico y está en git. Si un valor tiene un porqué que no es evidente, se escribe como
  comentario junto al código o en la página técnica que lo aplica.
- El número es correlativo dentro del fichero (`ADR-01`, `ADR-02`…) y no se reutiliza: sirve para
  citar la decisión desde otras páginas ("ADR-03 de `back/ADR.md`"). Una decisión nueva va al
  final con el número siguiente.
- El título dice la decisión, no el tema: "Las rutas usan hash", no "Rutas".
- Todas las decisiones de un fichero están vigentes. Si una cambia, se reescribe; si deja de
  valer, se quita. No se dejan dos decisiones que se contradigan ni se escribe "antes era…".

## Índice

`<wiki>/index.md` es la entrada de la wiki y no lleva frontmatter. Empieza con un título, un
resumen del proyecto (qué es, para quién y cómo está organizado: carpetas principales y
tecnologías) y qué documenta la wiki; después lista las páginas agrupadas por carpeta, una por
línea, con su `description`. De cada tema, solo su `TEMA.md` (ver [Temas](#temas)):

```markdown
# Wiki de <proyecto>

Resumen del proyecto.

## Dominio

- [Glosario](dominio/glosario.md) — description del glosario
- [Factura](dominio/factura.md) — description de la página

## Front

- [Componentes](front/componente/TEMA.md) — description del tema
```

Al crear, mover o borrar una página, o al cambiar su `description`, se actualiza `index.md`. Si
no existe o aún no tiene el resumen, se escribe con el resumen sacado del código; lo que no se
pueda saber del código se le pregunta al usuario.
