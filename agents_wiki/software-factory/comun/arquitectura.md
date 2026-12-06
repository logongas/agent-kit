---
description: Las cinco capas del Engine (Primitivas, Integraciones, Protocolos, Managers y SoftwareFactory) con su diagrama, qué paquete va en cada una, la regla de imports no estricta y cómo se cumple y se vigila (depguard, la prueba de arquitectura y los fakes).
---

# Capas del Engine

![Capas del Engine de la Software Factory](assets/capas.svg)

El Engine se organiza en cinco capas, como los scripts de bash de los que sale (`util/`, `lib/` y
los scripts de arriba), pero más fino. El diagrama lo genera `assets/capas.py`
(`python3 capas.py > capas.svg`). Cada capa es una carpeta de `/software-factory/engine/internal/` y,
en esta wiki, una carpeta con el mismo nombre con una subcarpeta por paquete y su `ADR.md`: el paquete
`git` está en `/software-factory/engine/internal/integraciones/git/` y se cuenta en
`integraciones/git/` de la wiki.

| Capa | Carpeta del código | Qué es | Paquetes |
|------|---------|--------|----------|
| 5 · SoftwareFactory | `internal/factory/` | La propia SF: el bucle, la vuelta, las fases, la vuelta de respuesta, el cierre y el descarte, los fallos y el tope | `factory` |
| 4 · Managers | `internal/managers/` | Dan a la SF el issue, el clon y los sandboxes en términos de la fábrica | `infra`, `workspace`, `issues`, `sandboxes` |
| 3 · Protocolos | `internal/protocolos/` | Formatos y contratos de la SF, sin I/O externo | `config`, `brain`, `comment`, `telemetry`, `agent` |
| 2 · Integraciones | `internal/integraciones/` | Un cliente por herramienta o servicio externo, sin saber nada de la SF | `git`, `github`, `sbx`, `claude` |
| 1 · Primitivas | `internal/primitivas/` | Lo más bajo: procesos, cerrojos, log y el secreto | `proc`, `lock`, `logging`, `secret` |

`cmd/software-factory` está fuera de las capas: es la raíz de composición, crea todos los paquetes
y los conecta (`newManagers` en
[`main.go`](/software-factory/engine/cmd/software-factory/main.go)), y nadie lo importa.
[`internal/fakes`](/software-factory/engine/internal/fakes/doc.go) (los dobles de prueba de GitHub, de
los sandboxes y de git) tampoco es de ninguna capa: solo lo importan los `*_test.go`. Los paquetes
nuevos van en la carpeta de su capa y en la tabla de la prueba de arquitectura.

## La regla de imports

**Una capa importa de cualquiera de las de debajo, nunca de las de encima** (capas no estrictas,
ADR-05 de [ADR.md](ADR.md)). Dentro de una capa se puede importar sin ciclos (`brain` y `comment`
importan `agent`; `sandboxes` importa `infra`).

- Lo que `factory` hace con el issue, el clon y los sandboxes pasa por su manager, como en bash
  todo lo del issue pasaba por `lib/issue_manager.sh`.
- De `integraciones` coge solo tipos y errores (`github.Issue`, `git.Commit`, `sbx.Exit`,
  `git.ErrRejected`…): no usa `proc` ni `lock`, ni construye ni pide los clientes (`github.New`,
  `github.Client`, `sbx.New`, `sbx.Client`). Los crea `main`, y `factory` recibe los managers ya
  hechos (`factory.Managers`).
- Las capas estrictas (cada una solo usa la de justo debajo) se descartan: con `git`, `github` y
  `sbx` en Integraciones, las capas de encima tendrían que repetir unos 63 métodos de interfaz y
  unos 35 tipos y errores solo para pasarlos de largo. Tampoco el bash era estricto:
  `factory.sh` lanza `git` y `gh` directamente.

## Cómo se cumple y se vigila

El código ya está en las carpetas de sus capas y el grafo de imports no tiene ciclos. La regla la
vigilan tres cosas, y ninguna se salta con una excepción por paquete:

- **depguard** (`/software-factory/.golangci.yml`, con `golangci-lint run`). Reglas de capa en modo
  `lax`: `capa-primitivas`, `capa-integraciones`, `capa-protocolos` y `capa-managers` (cada una
  prohíbe importar de las capas de encima), `nadie-importa-cmd` y `fakes-solo-en-pruebas`
  (`fakes` solo desde los `*_test.go`). Además, `github` (go-github y githubv4 solo en
  `integraciones/github`), `exec` (`os/exec` solo en `primitivas/proc`), `protocolos` (`agent`,
  `comment`, `telemetry` y `brain` no lanzan órdenes ni importan `git`, `github`, `sbx` ni
  managers) y `config` (`protocolos/config` tiene tipos de `git` y `github`, pero no lanza órdenes
  ni importa `sbx` ni managers). Lo que depguard no puede comprobar con un glob, lo comprueba la
  prueba de arquitectura.
- **La prueba de arquitectura**,
  [`engine/internal/arquitectura/arquitectura_test.go`](/software-factory/engine/internal/arquitectura/arquitectura_test.go):
  con `go list` compara los imports de cada paquete de `engine/` (también los de sus pruebas) con la
  tabla `layers` (paquete → capa). Falla con un paquete sin capa en la tabla, o en una carpeta que
  no es la de su capa, con un import de una capa superior, con `cmd` importado por alguien o con
  `fakes` importado fuera de una prueba; y que `factory` no importe `proc` ni `lock` ni use
  `github.New`, `github.Client`, `sbx.New` ni `sbx.Client`. Lleva un caso negativo que comprueba
  que detecta cada violación, así que una regla con un glob mal escrito no queda en silencio. Cómo
  se lanza, en [compilar y probar](compilar-y-probar.md#la-prueba-de-arquitectura).
- **Los fakes** de GitHub, de los sandboxes y de git están en `internal/fakes`
  (`fakes.GitHub`, `fakes.Sandboxes`, `fakes.RunGit`, `fakes.ClaudeOutput`, `fakes.AgentCommit`), fuera
  de las capas: lo compartido entre las pruebas de `factory` y de los managers no está dentro de
  `factory`. Cómo son, en el
  [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md) (página «Los fakes de las pruebas»).

Lo que `factory` conserva de los managers son envoltorios finos para no repetir argumentos
(`f.infra`, `prepareBox`, `resetBox`, `ensureTemplate`, `cleanLoop`): no hacen nada que no haga el
manager.
