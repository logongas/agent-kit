---
name: k-wiki-read
description: Documentación del proyecto - el proyecto tiene una wiki con toda su documentación - qué hace y para quién, arquitectura, cómo se compila, despliega y trabaja en él, decisiones (ADR) y glosario. Cargar este skill SIEMPRE que haga falta saber algo del proyecto, antes de buscarlo en el código - al empezar cualquier tarea, ante cualquier duda sobre qué hace, cómo está construido o por qué es así, y antes de proponer o hacer un cambio que pueda chocar con una decisión documentada. Este skill dice dónde está la wiki y cómo leerla y buscar en ella; no buscarla ni leerla sin cargarlo.
---

# k-wiki-read

La wiki documenta un proyecto de software para que un agente (o una persona) que llega a él
entienda qué hace, cómo está construido y por qué, sin tener que deducirlo del código. Es una
carpeta normal de Markdown en castellano. Cómo se escribe en ella está en el skill
`k-wiki-update`.

## Dónde está

La carpeta de la wiki es la entrada `wiki` del `agents.config.json` de la raíz del repositorio; si
el fichero o la entrada no existen, es `agents_wiki`. En lo que sigue, `<wiki>` es esa carpeta.

**Si `<wiki>` no existe, el proyecto no tiene wiki**: no hay nada que leer y se sigue con la
tarea.

## Qué hay en ella

Lo que cuenta cada fichero se sabe por su nombre:

| Fichero | Qué contiene | Cuándo leerlo |
|---------|--------------|---------------|
| `<wiki>/index.md` | Resumen del proyecto y todas las páginas, cada una con su descripción | Siempre, lo primero |
| `<wiki>/glosario.md` | Las palabras del proyecto, cada una con lo que significa | Ante un término que no se entiende y al poner nombres en el código |
| `ADR.md` | Las decisiones de lo que hay en su carpeta y las alternativas descartadas (ver [Decisiones](#decisiones)) | Antes de proponer o hacer un cambio en lo que trata |
| `TEMA.md` | La entrada de un tema (ver [Temas](#temas)) | Para trabajar en ese asunto |
| Cualquier otro | Una página por concepto, con su nombre (`arquitectura.md`, `despliegue.md`, `usuarios.md`): de **intención** (qué hace la aplicación, para quién, conceptos del dominio, pantallas) o **técnica** (cómo está hecha o cómo se trabaja en ella) | Cuando su descripción toca la tarea |

Las carpetas de la wiki son las partes del proyecto (`comun/`, `back/`, `front/`…); cada una
puede tener su `ADR.md`.

## Cómo se busca

- Se empieza por `<wiki>/index.md`. Con la descripción de cada página se elige qué leer sin abrir
  ninguna.
- Cada página, salvo `index.md`, empieza con un frontmatter que solo tiene su `description`, la
  misma frase que en el índice. Con `grep` se ven todas sin abrirlas:

  ```bash
  grep -r --include=*.md "^description:" <wiki>/
  ```

- Las decisiones y los temas se encuentran por su nombre:

  ```bash
  find <wiki> -name ADR.md
  find <wiki> -name TEMA.md
  ```

- La wiki cuenta solo cómo es ahora el proyecto y por qué. Lo que dice está vigente; no hay
  histórico (está en git).
- Si una página contradice al código, manda el código.
- Una ruta con `/` inicial parte siempre de la raíz del repositorio (`/<wiki>/index.md`,
  `/back/src/...`); sin `/` inicial, de la carpeta del fichero que la contiene.
- Lo que no está en la wiki se busca en el código: la wiki no copia listas que ya están en él
  (endpoints, componentes, ficheros).

Los planes no son de la wiki: están en la carpeta `planes` de `agents.config.json` y los escriben
y aplican los skills de planes.

## Glosario

`<wiki>/glosario.md` tiene un término por línea, en orden alfabético, con lo que significa en este
proyecto. El código y lo que se escriba usan esos términos, con ese sentido, y no sinónimos.

## Temas

Un tema es una carpeta con todo lo necesario sobre un asunto amplio: qué es, cómo se hace y por
qué.

- Para trabajar en un tema se lee su `TEMA.md`: lo primero que tiene es un índice de todos los
  ficheros del tema, cada uno con una frase de lo que contiene. Desde él se abre lo que haga falta.
- Solo su `TEMA.md` aparece en `index.md`; al resto de ficheros se llega desde el `TEMA.md`.
- Subcarpetas que puede tener:
  - `templates/`: plantillas literales con huecos, para generar un fichero.
  - `examples/`: cómo queda lo que hay que generar.
  - `references/`: documentación de referencia, como la documentación oficial de una librería.
  - `scripts/`: scripts que hacen parte de la tarea; si existe uno para algo, se usa en vez de
    hacerlo a mano.
  - `assets/`: esquemas, XSD, imágenes…

## Decisiones

Un `ADR.md` explica por qué algo es como es y qué se descartó, para no volver a probarlo.

- Hay que leerlo entero antes de proponer un cambio en lo que trata, para no repetir algo ya
  descartado.
- Cada decisión es una sección `ADR-nn · Título que dice la decisión` con contexto, decisión,
  alternativas descartadas y consecuencias. Se citan por su número: "ADR-03 de `carpeta/ADR.md`".
- Todas las decisiones de un fichero están vigentes.
