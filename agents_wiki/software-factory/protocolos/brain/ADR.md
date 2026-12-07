---
description: Por qué el Brain se valida, se identifica por slug y se empaqueta como se hace y qué se descartó.
---

# Decisiones del Brain

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `brain.json` se valida en modo estricto

**Contexto:** `Load` valida lo que tiene que haber en `brain.json`, pero había que decidir qué
hacer con lo que sobra: campos que no conoce, un tipo de agente de más (el `conflictos` de la versión en bash,
que en Go no existe) o `{fase}` en un agente al que no se llama
con fase.
**Decisión:** la carga falla con un campo desconocido (`DisallowUnknownFields`), con contenido
después del objeto, con `nombre` vacío, con un tipo de agente que no es de los cinco y con `{fase}`
en el skill de un agente que no es `fase` (`/software-factory/engine/internal/protocolos/brain/load.go`). El
`nombre` no se valida como etiqueta de Docker.
**Alternativas descartadas:** el modo tolerante de `encoding/json`: una errata en un campo o un
agente que sobra pasarían en silencio y el Brain se usaría con valores que nadie ha escrito.
Validar el `nombre` como etiqueta de Docker: lo hará `docker build` al construir la imagen.
**Consecuencias:** `nombre` es obligatorio porque forma la etiqueta `software-factory-<brain>:<hash>`
de la imagen. Un campo nuevo en `brain.json` hay que añadirlo al `manifest` de `load.go` antes de
usarlo en un Brain. Un `brain.json` de la versión en bash no carga sin quitarle `conflictos`.

## ADR-02 · Las fases se comparan por su `Slug`, no por su texto

**Contexto:** `Load` tiene que rechazar fases repetidas y con nombre reservado.
El skill de cada fase sale de `do-factory-fase-{fase}` con el `Slug` de su nombre, así que dos
fases que solo cambian en mayúsculas, acentos o signos comparten skill.
**Decisión:** la repetición y los nombres reservados se comparan por `Slug`: se rechazan dos fases
con el mismo slug, una cuyo slug es el de un reservado («hecho», «HUMANO») y una con slug vacío.
`IsPhase` sigue comparando el nombre exacto.
**Alternativas descartadas:** comparar el texto exacto o con `strings.EqualFold`: dejarían pasar
«Creando tests» y «creando-tests», que comparten skill, o «Hécho» frente a «Hecho».
**Consecuencias:** una fase que no tiene letras latinas ni cifras no se puede usar.

## ADR-03 · `Slug` hace un guion por cada tanda de lo que no es `[a-z0-9]`, como el `slug` de bash

**Contexto:** `Slug` da «sin acentos, minúsculas, guiones» y también la
carpeta del issue (`carpeta_issue`), que en la versión en bash salía de
`slug` (`iconv -t ascii//TRANSLIT | tr | sed -E 's/[^a-z0-9]+/-/g; s/^-|-$//g'`).
**Decisión:** tras quitar las marcas, cada tanda de caracteres que no sean letra o cifra ASCII es
un solo guion, y no hay guiones en los extremos (`/software-factory/engine/internal/protocolos/brain/slug.go`).
**Alternativas descartadas:** convertir solo los espacios en guiones: un `/` u otro signo del título
de un issue acabaría en `carpeta_issue` y rompería la ruta.
**Consecuencias:** las carpetas de issue que creaba la versión en bash salen igual, salvo las
letras de ADR-04. `Slug` puede dar `""`: quien forme con él una ruta tiene que tratarlo.

## ADR-04 · `Slug` descompone con NFKD, no con NFD

**Contexto:** para quitar los acentos se usa `golang.org/x/text/unicode/norm`. NFD separa la letra de su acento (ñ = n + virgulilla), pero deja tal cual las formas de
compatibilidad (º, ligaduras como ﬁ, superíndices), que el `iconv //TRANSLIT` de bash sí convertía.
**Decisión:** `Slug` usa `norm.NFKD` y se salta las marcas (`unicode.Mn`): º da `o` y ﬁ da `fi`.
**Alternativas descartadas:** NFD: más lejos de lo que hacía bash. Una tabla de transliteración
para las letras que no se descomponen: código de más para casos raros.
**Consecuencias:** las letras que no se descomponen (ß, æ, ø, œ, ł) cuentan como separador:
«Straße» da `stra-e`, cuando bash daba `strasse`.

## ADR-05 · El Brain no lleva carpeta `agents/` mientras no tenga subagentes

**Contexto:** un Brain puede llevar `brain/<nombre>/agents/` para los subagentes, que se copian a
`~/.claude/agents/` del sandbox, pero `java-angular` aún no tiene ninguno. Ni git ni `go:embed`
guardan una carpeta vacía.
**Decisión:** la carpeta no existe hasta que haya un subagente, y quien copia los subagentes al
sandbox la trata como opcional.
**Alternativas descartadas:** crearla con un `.gitkeep`: se embebería y acabaría copiado en
`~/.claude/agents/` del sandbox.
**Consecuencias:** el primer subagente del Brain crea la carpeta; la carga no la comprueba.

## ADR-06 · Un extra de `WriteHomeTar` que choca con un fichero del Brain da error

**Contexto:** `WriteHomeTar` junta en un tar los ficheros del Brain (`.claude/skills/`,
`.claude/agents/`) y los `extra` que le pasa quien llama. Nada impide que un
extra caiga en la ruta de un fichero del Brain o que una ruta sea a la vez fichero y carpeta.
**Decisión:** la llamada falla si un extra tiene la ruta de un fichero del Brain, si no es una ruta
válida de `fs.FS` (absoluta, con `..`, o `.`) o si una ruta del tar es fichero y a la vez carpeta
de otra (`/software-factory/engine/internal/protocolos/brain/hometar.go`).
**Alternativas descartadas:** dejar que el extra pise: sustituía en silencio el fichero de un
skill, y `{"factory", "factory/x"}` o un extra `.claude` daban un tar con un fichero y una carpeta
en la misma ruta, que no se descomprime bien.
**Consecuencias:** los extra solo pueden ir fuera de lo que ocupa el Brain (hoy, `factory/`).

## ADR-07 · El hash de la plantilla es SHA-256 de `ruta\0longitud\0contenido` de cada fichero, sin permisos

**Contexto:** la etiqueta de la imagen sale de un hash de «las rutas y contenidos de `plantilla/`
en orden», y había que decidir cómo se juntan.
**Decisión:** por cada fichero, en el orden de `fs.WalkDir` (alfabético), entra en el SHA-256
`ruta\0longitud\0` y el contenido; la etiqueta usa los 12 primeros hexadecimales
(`/software-factory/engine/internal/protocolos/brain/template.go`). Los permisos no entran.
**Alternativas descartadas:** solo `ruta\0contenido`: es ambiguo, porque un fichero `a` con
`"xb\0y"` daría los mismos bytes que `a` = `"x"` y `b` = `"y"`. Meter los permisos: con el Brain embebido todos son 0444.
**Consecuencias:** con un `--brain` local, un `chmod +x` en `plantilla/` cambia lo que copia el
`COPY` del Dockerfile sin cambiar la etiqueta, así que no se reconstruye la imagen. Con el Brain
embebido no pasa.

## ADR-08 · El tar del home se escribe a mano, sin `tar.Writer.AddFS`

**Contexto:** `archive/tar` trae `AddFS`, que escribe un `fs.FS` entero.
**Decisión:** `writeTar` arma cada cabecera: ruta con prefijo, modo, fecha y dueño
(`/software-factory/engine/internal/protocolos/brain/hometar.go`).
**Alternativas descartadas:** `AddFS`: toma el modo y la fecha del `fs.FileInfo` (embed da 0444 y
fecha cero: la fecha fija es `time.Unix(0, 0)`, ver [brain.md](brain.md)) y no deja poner el prefijo `.claude/` ni mezclar los extra.
**Consecuencias:** los permisos (0755 a carpetas y `.sh`, 0644 al resto) los decide el nombre, no
el `fs.FS`: un ejecutable que no acabe en `.sh` sale sin bit de ejecución.

## ADR-09 · En el `do-software-factory-build` de ejemplo, el filtro de `test` va solo a `-Dtest` del servidor, y con filtro no se pasan los tests del cliente

**Contexto:** `proyecto.sh test [filtro]` tiene que pasar, con filtro, solo los tests que casan. El
proyecto de ejemplo tiene tests del servidor (JUnit, con Maven) y del cliente (`ng test`), con
filtros de forma distinta. El único skill que filtra es el de la fase de crear tests, que filtra por
clase JUnit.
**Decisión:** con un filtro no vacío, `test` lanza solo `./mvnw test -Dtest=<filtro>`; sin filtro, o
con uno vacío, el servidor y el cliente
([`proyecto.sh`](/software-factory/brain/java-angular/proyecto/do-software-factory-build/proyecto.sh)). Un filtro
que no casa con ningún test falla, y un `.spec.ts` no vale como filtro.
**Alternativas descartadas:** repartir el filtro por la forma: un `*.spec.ts` a
`npx ng test --include` y lo demás a `-Dtest`. Funcionaría (`--include` existe en el builder de
karma, toma globs relativos a `cliente/` y falla si no casa ninguno), pero añade algo que no usa
ningún skill y obliga al agente a conocer dos tipos de filtro y cómo escribir las rutas. Pasar el
cliente entero también con filtro: no cumple «con filtro, solo los que casan».
**Consecuencias:** los tests del cliente se prueban con `test` sin filtro o con `verificar`. Un
proyecto que necesite filtrar los del cliente lo pone en su propio `proyecto.sh`: el `SKILL.md` de
`do-software-factory-build` es de cada proyecto, y `contrato.md` remite a él para saber qué admite el filtro.

## ADR-10 · Un cambio de `prd.md` que pide la persona al revisar el cierre lleva `· Aprobado por la persona (revisión)`, y planeando lo aplica

**Contexto:** `prd.md` solo lo puede cambiar la persona: `do-factory-fase-planeando` solo aplicaba un
cambio de `prd.md` de `cambios-plan.md` si llevaba `· Aprobado por la persona (D-nn)`, que pone
`do-factory-dudas`; si no, lo pasaba a `dudas.md`. En la versión en bash, `do-factory-cerrar`
apuntaba lo que pedía la persona en la revisión con `· Aprobado por la persona`, sin `(D-nn)`, así
que un cambio de `prd.md` pedido al revisar el cierre no se aplicaba nunca.
**Decisión:** `do-factory-cerrar` lo apunta con `· Aprobado por la persona (revisión)` (y `· Prueba:
revisión de la persona (<url de la ronda>)`), y `formatos.md` de `do-factory-comun` y
`do-factory-fase-planeando` aceptan las dos formas.
**Alternativas descartadas:** ponerle un `D-nn`: no hay ninguna duda de `dudas.md` con ese número.
Mandarlo a `dudas.md`: preguntaría otra vez lo que la persona ya ha decidido en la revisión.
**Consecuencias:** una forma nueva de aprobar
un cambio de `prd.md` se añade a la vez en `formatos.md` y en planeando.
