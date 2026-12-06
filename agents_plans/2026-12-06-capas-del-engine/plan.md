---
type: plan
title: Capas del Engine y wiki de la Software Factory por partes
description: Cómo pasar el código del Engine a tres capas (util, lib, factory) con depguard, y cómo partir la wiki de la SF en una carpeta por capa y por parte, con un ADR.md en cada una en lugar de los 156 ADR juntos.
---

# Capas del Engine y wiki por partes

El diagrama y la regla están en `/agents_wiki/software-factory/arquitectura.md`. Este plan dice
cómo llegar a ellos. Sale de juntar cinco propuestas: capas estrictas con el menor cambio, partir
`factory` en managers, pasar fielmente las capas del bash a Go, reorganizar la wiki y una crítica
de estricta frente a no estricta.

## Decisiones

| Asunto | Decisión | Por qué / descartado |
|--------|----------|----------------------|
| Estricta o no | **No estricta**: cada capa importa de cualquiera de las de debajo | La estricta solo es barata (~150 líneas) si `git`, `github` y `sandbox` suben a la capa 2. Entonces la capa 1 se queda en `proc`, `lock` y `logging`, y "util" deja de significar lo que significa en el bash. Con `git`, `github` y `sbx` genéricos en la capa 1, la estricta obliga a repetir 63 métodos (`git.Repo` 24, `sandbox.Sandboxes` 21, `github.Client` 18) y unos 35 tipos y errores. Hacerlo con alias contenta a depguard, pero la dependencia sigue ahí |
| Compensación | Fachada por tema: lo del issue, el clon y el sandbox pasa por su manager. `factory` solo coge de `util` tipos y errores | Es la única regla estricta que tenía el bash (todo lo del issue pasa por `issue_manager.sh`) |
| Tipos genéricos de `config` | `Secret`, `Repo` y `Author` pasan al paquete `secret` (capa 1). `config` los reexporta con alias durante la migración | Si no, `git`, `github` y `sandbox` no pueden ser de la capa 1 |
| `sandbox` | Se parte: `util/sbx` (sbx y docker con nombres ya hechos) y `lib/sandboxes` (nombres `issue-N`, `Ours`, `Prepare`, los cerrojos del daemon y de la plantilla) | Los cerrojos son cosa de sbx: así `factory` deja de importar `lock` |
| Managers | `infra` (de `retry.go`), `sandboxes`, `workspace` (de `clone.go`, `devbranch.go` y las ramas), `issues` (de `board.go`, `publish`, las rondas, la etiqueta y el cierre en GitHub) | Hay que sacar primero `infra`: lo usan todos (~37 llamadas a `f.infra`) |
| `main` | Raíz de composición, fuera de las capas | Lo habitual: envolver `proc`, `lock` y `logging` para `main` no aporta nada |
| Tests | Fuera de la regla de la capa 3 (`!$test`). Los fakes pasan a `internal/fakes` cuando haga falta compartirlos | `fake_test.go` (1215 líneas) solo se puede usar desde `factory` |
| Carpetas | `engine/internal/util/…`, `engine/internal/lib/…`, `engine/internal/factory` | Con la capa en la ruta, depguard compara por prefijo y no hay que enumerar paquetes |

## Pasos en el código

Cada paso compila y pasa las pruebas y el linter.

1. Crear `util/secret` con `Secret`, `Repo` y `Author`, y alias en `config`. Cambiar `git`, `github`
   y `sandbox` para que usen `secret`.
2. Partir `sandbox` en `util/sbx` y `lib/sandboxes`. Llevar a `lib/sandboxes` los cerrojos del
   daemon (`startup.go:279`, `turn.go:121`) y de la plantilla (`template.go:62`).
3. Pasar como parámetros el título y la vista de `github.EnsureBoard`, y la etiqueta por defecto de
   `logging`.
4. Mover las carpetas a `util/` y `lib/` (`git mv` y cambiar los imports). Añadir a
   `.golangci.yml` las reglas de capa (abajo). Poner las rutas nuevas en `github`, `exec` y
   `dominio`.
5. Una prueba de arquitectura: `go list -deps` contra una tabla paquete→capa. Falla con un paquete
   sin capa o con un import prohibido, y así no queda en silencio una regla con un glob mal escrito.
6. Sacar `infra` de `factory/retry.go` (`Retrier.Do`; el daemon le llega como interfaz). `f.infra`
   queda como envoltorio, así que las llamadas no se tocan.
7. Sacar `workspace`, después `issues` (devuelven valores y no tocan `turnCtx`) y los constructores
   de líneas de telemetría a `telemetry`.
8. `main` crea los managers y se los pasa a `factory.New`.

```yaml
# .golangci.yml, linters.settings.depguard.rules (M = github.com/logongas/agent-kit/software-factory/engine)
capa-util:
  list-mode: lax
  files: ["**/engine/internal/util/**"]
  deny:
    - {pkg: M/internal/lib, desc: util no sabe nada de la SF}
    - {pkg: M/internal/factory, desc: util no sabe nada de la SF}
capa-lib:
  list-mode: lax
  files: ["**/engine/internal/lib/**"]
  deny:
    - {pkg: M/internal/factory, desc: lib no conoce la capa 3}
nadie-importa-cmd:
  list-mode: lax
  files: [$all]
  deny:
    - {pkg: M/cmd, desc: cmd es la raíz de composición}
```

## La wiki

Una carpeta por capa y dentro una por parte, cada una con su `ADR.md`. La capa 3 es un tema
(`factory.md` tiene 675 líneas y le corresponden 56 ADR).

```
agents_wiki/software-factory/
├─ ADR.md                 go.mod, linter, capas, versiones
├─ arquitectura.md        las capas y el diagrama (assets/capas.svg)
├─ compilar-y-probar.md   sin el banco de skills ni la e2e
├─ entorno.md
├─ util/
│  ├─ proc/      proc.md
│  ├─ lock/      lock.md, ADR.md
│  ├─ logging/   log.md, ADR.md
│  ├─ git/       git.md, comportamiento-de-git.md, ADR.md
│  ├─ github/    github.md, comportamiento-de-la-api.md, pruebas.md, ADR.md
│  └─ sbx/       sbx.md, comportamiento-de-sbx.md, pruebas.md, ADR.md
├─ lib/
│  ├─ config/    configuracion.md, ADR.md
│  ├─ agent/     agent.md, ADR.md
│  ├─ brain/     brain.md, skills-de-la-fabrica.md, proyecto.md, ADR.md
│  ├─ comment/   comment.md, ADR.md
│  ├─ telemetry/ telemetry.md, formato-telemetria.md, ADR.md
│  └─ sandboxes/ sandboxes.md, ADR.md          (y issues/, workspace/, infra/ cuando existan)
└─ factory/                                   tema
   ├─ TEMA.md, ADR.md
   ├─ arranque.md, bucle-y-vuelta.md, escrituras-en-github.md, sesiones.md
   ├─ rama-de-desarrollo.md, terminado-y-red.md, vuelta-de-respuesta.md, cierre-y-descarte.md
   ├─ tablero-y-eleccion.md, medido.md, fakes.md, pruebas.md
   └─ banco-de-skills.md, main-y-e2e.md
```

Mientras no se muevan las carpetas del código, la wiki puede ir por delante: las carpetas de la
wiki siguen las capas y las páginas citan las rutas de código de hoy.

### Reparto de los ADR (viejo → carpeta, nuevo)

| Carpeta | ADR viejos → nuevos |
|---------|---------------------|
| `software-factory/` | 01→01, 03→02, 04→03, 05→04, 156→05 (+ uno nuevo: «Las capas del Engine no son estrictas») |
| `util/lock` | 12-13 → 01-02 |
| `util/logging` | 08-11 → 01-04 |
| `util/git` | 55-65 → 01-11 |
| `util/github` | 66-82 → 01-17 |
| `util/sbx` y `lib/sandboxes` | 83-97: los de los nombres, `Ours`, `Prepare` y la red (83, 85, 87, 91) van a `sandboxes`; el resto, a `sbx` |
| `lib/config` | 07 → 01 |
| `lib/agent` | 14-22 → 01-09, 146 → 10 |
| `lib/brain` | 02 → 01, 23-31 → 02-10, 144 → 11, 151 → 12 |
| `lib/telemetry` | 32-41 → 01-10 |
| `lib/comment` | 42-54 → 01-13 |
| `factory/` | 06 → 01, 98-143 → 02-47, 145 → 48, 147-150 → 49-52, 152-155 → 53-56 |

Al partirlos, revisar si siguen siendo ADR según `k-wiki` los que son un valor del código o no
tienen alternativas (02, 10, 30, 32, 34, 53, 74, 85, 86, 97, 99, 156), y pasar a `fakes.md` o
`pruebas.md` los que solo tratan de cómo son las pruebas (101, 102, 111).

### Referencias cruzadas

Hay unas 250 citas `ADR-NN` en las páginas, 97 entre ADR, unos 90 enlaces entre páginas y 18
comentarios en el código Go. Se reescriben con un script Python de una sola pasada, no con `sed`,
porque las renumeraciones se pisarían:

1. `renumeracion.tsv` con viejo → carpeta y nuevo.
2. Partir `ADR.md` por `^## ADR-` y escribir cada sección en su carpeta.
3. `re.sub(r'ADR-(\d+)', …)`: si la cita está en la misma carpeta, `ADR-MM`; si no,
   ``ADR-MM de `<capa>/<parte>/ADR.md` ``. En el código Go, la ruta de la wiki entera.
4. Un mapa de página vieja (y ancla) a ruta nueva. Desde fuera del tema `factory/` solo se enlaza
   su `TEMA.md`.
5. Comprobar que no queda `ADR-1[0-9][0-9]`, ni enlaces a `factory.md`, ni citas a un número que
   no existe. No tocar `factory/testdata/skills/*/entrada.json` ni los `SKILL.md` de `k-wiki`,
   que hablan de otras wikis.
6. Rehacer `index.md`.
