---
name: k-wiki-update
description: Reglas obligatorias para escribir en la wiki del proyecto, donde está toda su documentación (qué hace, arquitectura, cómo se trabaja, decisiones (ADR), glosario y temas). Cargar este skill antes de crear, cambiar, mover o borrar cualquier cosa de la wiki - al documentar una funcionalidad, una decisión, un término o un tema, al crear la wiki de un proyecto que no la tiene, cuando un cambio en el código deja desfasada una página o cuando se pida actualizar la documentación del proyecto. Este skill dice dónde está la wiki y cómo se decide qué página escribir, su nombre, su carpeta y su contenido; no escribir en ella sin cargarlo.
---

# k-wiki-update

Cómo está organizada la wiki y cómo se lee está en el skill `k-wiki-read`, que hay que conocer
antes de escribir. La fuente de todo lo que se escribe es el código del proyecto.

## Dónde está

La carpeta de la wiki es la entrada `wiki` del `agents.config.json` de la raíz del repositorio; si
el fichero o la entrada no existen, es `agents_wiki`. En lo que sigue, `<wiki>` es esa carpeta.

Si `<wiki>` no existe, se crea al escribir la primera página, junto con su `index.md` (ver
[Índice](#índice)).

## Qué se documenta

- Qué hace la aplicación, para quién y con qué conceptos del dominio.
- Cómo está construida: arquitectura de cada parte, cómo se comunican, modelo de datos,
  convenciones.
- Por qué es así: decisiones tomadas y alternativas descartadas.
- Qué significan las palabras del proyecto.
- Cómo se compila, configura, arranca y despliega, y cómo se trabaja (commits, issues).

**Fuera:**
- Lo que ya dice el código y se consulta en él.
- El histórico de cambios.
- Las instrucciones generales para agentes, que van en `AGENTS.md`.
- Los planes, que van en la carpeta `planes` de `agents.config.json`. La wiki nunca los enlaza ni
  los menciona: no se mantienen y quedan desfasados. Lo que valga de ellos (el porqué, lo
  descartado) se reescribe en la wiki para que se entienda sin leerlos.

## Cómo se escribe

Antes de tocar un fichero se decide todo, en este orden:

1. **Qué páginas**: qué hay que contar y de qué clase es cada cosa. Para cada una, si se crea, se
   cambia, se mueve o se borra. Antes de crear una se mira en `index.md` si ya hay una que lo
   cuente: entonces se cambia esa.

   | Clase | Qué cuenta |
   |-------|------------|
   | Intención | Qué hace la aplicación, para quién y por qué: usuarios, conceptos del dominio, pantallas |
   | Técnica | Cómo está hecha o cómo se trabaja en ella: arquitectura, tecnología, diseño gráfico, despliegue, commits… |
   | Glosario | Un término del proyecto y lo que significa |
   | Decisión | Por qué algo es como es y qué se descartó |
   | Tema | Un asunto amplio que necesita varios ficheros: qué es, cómo se hace y por qué |

2. **El nombre del fichero**, que dice lo que contiene:

   | Clase | Nombre |
   |-------|--------|
   | Intención y técnica | El concepto del que trata, en minúsculas y con `-` entre palabras (`arquitectura.md`, `despliegue.md`, `usuarios.md`) |
   | Glosario | `glosario.md` |
   | Decisión | `ADR.md` |
   | Tema | Una carpeta con el nombre del asunto (`bem/`) y dentro su `TEMA.md` |

   `index.md`, `glosario.md`, `ADR.md` y `TEMA.md` son nombres reservados: no se usan para otra
   cosa.

3. **La carpeta**:
   - Las carpetas son las partes del proyecto (`comun/`, `back/`, `front/`…). Si el proyecto
     tiene una sola parte, se usa la raíz de `<wiki>`.
   - Una página de intención o técnica va en la carpeta de la parte que describe.
   - Una decisión va en el `ADR.md` de la carpeta de lo que decide, o en el de su tema si es de
     un tema. Hay como mucho un `ADR.md` por carpeta.
   - El glosario es uno solo, en `<wiki>/glosario.md`.
   - Un tema va en la carpeta de la parte a la que pertenece, y lo suyo dentro de él.

4. **El contenido de cada fichero**, siguiendo el formato de su clase (ver las secciones de
   abajo). Al terminar se actualiza `index.md` (ver [Índice](#índice)).

## Formato de una página

Cada página, salvo `index.md`, empieza por un frontmatter que solo lleva su descripción, y
después su título:

```markdown
---
description: Una frase que dice qué contiene la página
---

# Título legible
```

- `description` es lo que se lee para decidir si se abre la página: tiene que decir qué contiene,
  no solo de qué trata. Es la misma frase que acompaña a la página en `index.md`; si cambia una,
  se cambia la otra.
- El frontmatter tiene que ser YAML válido: si la frase lleva `: ` o empieza por un carácter
  especial, va entre comillas.

## Rutas

- Una ruta con `/` inicial parte siempre de la raíz del repositorio (`/<wiki>/front/bem/TEMA.md`,
  `/back/src/main/App.java`).
- Sin `/` inicial, parte de la carpeta del fichero que la contiene (`../front/ADR.md`).
- Con un esquema es una URL (`https://angular.dev/guide/signals`).
- Se usa la forma que quede más corta y clara.
- Solo `[texto](destino)` es un enlace. Los `[[wikilinks]]` no lo son.

## Cómo se añade o cambia una página

- Cuando algo cambia se reescribe la página que lo describe, sin entradas "antes era X, ahora es
  Y" ni nombres o rutas que ya no existen.
- Se cita el código con su ruta, y con línea cuando ayuda. Lo que no se pueda comprobar en el
  código no se afirma.
- No se copian listas que ya están en el código: se dice dónde consultarlas.
- La regla que sale de una decisión se escribe también en la página que la aplica, citando el
  ADR por su número.
- Si una página contradice al código, se corrige la página. Si contradice a otra página, se
  corrigen las dos para que digan lo mismo.

## Glosario

`<wiki>/glosario.md` lleva el frontmatter de cualquier página y después un término por línea, en
orden alfabético:

```markdown
- **Término**: lo que significa en este proyecto.
```

- Solo entran las palabras con un sentido propio en el proyecto, no las de uso general.
- El código usa esos términos con ese sentido. Si el código y el glosario no coinciden, se dice
  al usuario en vez de cambiar uno de los dos sin más.

## Temas

Un tema es una carpeta con todo lo necesario sobre un asunto amplio: qué es, cómo se hace y por
qué.

- Su única entrada es `TEMA.md`. No hay `index.md` de carpeta: la idea del tema y la lista de sus
  ficheros van juntas en `TEMA.md`.
- Lo primero del contenido de `TEMA.md`, tras su título, es un índice de todos los ficheros del
  tema, cada uno con una frase de lo que contiene.
- Es cerrado: desde fuera solo se enlaza su `TEMA.md`, y solo él aparece en `index.md`. Dentro, los
  ficheros pueden enlazarse entre sí.
- No contiene otros temas: no hay ningún `TEMA.md` en sus subcarpetas.
- Sus páginas siguen las mismas reglas de nombre y formato que el resto.
- Si el tema es largo, se parte en varios ficheros en su carpeta.
- Si en el tema se han tomado decisiones, van en su `ADR.md`.
- Subcarpetas, todas opcionales:
  - `templates/`: plantillas literales con huecos, para cuando hay que generar un fichero.
  - `examples/`: cómo queda lo que hay que generar. Mejor un buen ejemplo que una buena
    descripción.
  - `references/`: documentación de referencia, como la documentación oficial de una librería.
  - `scripts/`: scripts (bash, Python…) que hacen parte de la tarea. Si algo se puede hacer con un
    script en vez de gastar tokens, se hace con un script.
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

- El número es correlativo dentro del fichero (`ADR-01`, `ADR-02`…) y no se reutiliza: sirve para
  citar la decisión desde otras páginas ("ADR-03 de `carpeta/ADR.md`"). Una decisión nueva va al
  final con el número siguiente.
- El título dice la decisión, no el tema: "Las rutas usan hash", no "Rutas".
- Si una decisión cambia, se reescribe; si deja de valer, se quita. No se dejan dos decisiones que
  se contradigan ni se escribe "antes era…": el fichero cuenta solo lo vigente.

## Índice

`<wiki>/index.md` es la entrada de la wiki y no lleva frontmatter. Empieza con un título, un
resumen del proyecto (qué es, para quién y cómo está organizado: carpetas principales y
tecnologías) y qué documenta la wiki; después lista todas las páginas agrupadas por carpeta (de
cada tema, solo su `TEMA.md`), una por línea, con su `description`:

```markdown
# Wiki de <proyecto>

Resumen del proyecto.

- [Glosario](glosario.md) — description del glosario

## Común

- [Título](comun/pagina.md) — description de la página
```

Al crear, mover o borrar una página, o al cambiar su `description`, se actualiza `index.md`. Si
no existe, se crea con el resumen sacado del código; lo que no se pueda saber del código se le
pregunta al usuario.
