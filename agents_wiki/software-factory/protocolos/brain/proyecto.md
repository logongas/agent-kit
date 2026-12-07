---
description: Qué es la carpeta proyecto/ del Brain (el README para los proyectos, la plantilla de issue opcional y el do-software-factory-build de ejemplo), por qué va embebida pero no se copia al sandbox ni entra en el hash de la plantilla, y las reglas del do-software-factory-build de ejemplo (POSIX sh, códigos de salida, filtro de test solo a -Dtest, verificar, red y tiempos).
---

# `proyecto/` y el `do-software-factory-build` de ejemplo

[`brain/java-angular/proyecto/`](/software-factory/brain/java-angular/proyecto/) es lo que el Brain
da a los proyectos, no a los sandboxes. Tiene tres cosas:

- [`README.md`](/software-factory/brain/java-angular/proyecto/README.md): la documentación para los
  proyectos. Qué tiene que tener un repositorio para usar la fábrica (el skill `do-software-factory-build`, su
  interfaz y quién puede cambiarlo) y la plantilla de issue. Es lo que se le da a quien prepara un
  proyecto; la wiki no lo repite.
- [`ISSUE_TEMPLATE/fabrica.yml`](/software-factory/brain/java-angular/proyecto/ISSUE_TEMPLATE/fabrica.yml):
  la plantilla de issue «Trabajo para la fábrica», que el proyecto copia a su
  `.github/ISSUE_TEMPLATE/`. Es **opcional**: es de GitHub, no de la fábrica, que solo lee la
  sección `Planes` del cuerpo del issue.
- [`do-software-factory-build/`](/software-factory/brain/java-angular/proyecto/do-software-factory-build/): el skill
  `do-software-factory-build` de ejemplo para un proyecto Java + Angular, `SKILL.md` y `proyecto.sh`, con las
  acciones `compilar`, `test [filtro]` y `verificar`. No es del Brain sino de cada proyecto, que lo
  tiene en su `.claude/skills/do-software-factory-build/`; los agentes no lo tocan nunca (`contrato.md`, en
  [skills de la fábrica](/agents_wiki/software-factory/protocolos/brain/skills-de-la-fabrica.md)).

Reglas:

- **Todo `proyecto/` va embebido** (el `//go:embed all:brain` de
  [`brains.go`](/software-factory/brains.go) lo coge todo), pero **no se copia al sandbox, no lo mira
  la carga y no entra en el hash de la plantilla**: `WriteHomeTar` solo lleva `skills/` y `agents/`
  ([`hometar.go`](/software-factory/engine/internal/protocolos/brain/hometar.go)), `Load` solo mira
  `brain.json`, `plantilla/Dockerfile` y los `SKILL.md` de `skills/`, y el hash de la plantilla
  solo cubre `plantilla/` (`Template` en
  [`brain.go`](/software-factory/engine/internal/protocolos/brain/brain.go)). Así, cambiar el README, la
  plantilla de issue o el ejemplo no reconstruye la plantilla del sandbox.
- **El `do-software-factory-build` de ejemplo lo usa el banco de skills**, que lo pone en un commit encima de la
  `base` de un caso que no lo trae (ADR-03 de `factory/banco-de-skills/ADR.md`), salvo si el caso lleva
  `sin_do_proyecto` (ADR-06 de `factory/banco-de-skills/ADR.md`).
- **`proyecto.sh` es POSIX `sh`**: se lanza con `sh`, que puede ser dash, así que nada de bashismos.
  `[ a -nt b ]` no es POSIX (shellcheck SC3013): para saber si un fichero es más nuevo que otro se
  usa `find a -newer b`, como en `dependencias_cliente`, que solo hace `npm ci` si falta
  `node_modules/.package-lock.json` o si `package-lock.json` es más nuevo. Se comprueba con
  `bash -n`, `dash -n` y `shellcheck`.
- **Códigos de salida**: 0 si va bien, el de la orden que falla, o 2 con el uso en stderr si falta la
  acción, no la conoce o sobran argumentos.
- **El filtro de `test` va solo a `-Dtest` del servidor** (ADR-09): con filtro no se pasan los tests
  del cliente, y uno vacío vale lo mismo que no darlo. Lo descartado, en el ADR.
- **`verificar`** lo lanza la red de seguridad en un sandbox limpio, no los agentes: hace `npm ci`
  siempre y es la más lenta.
- **El build del cliente necesita red**: descarga la hoja de Material Icons de
  `fonts.googleapis.com`.
- **`compilar` tarda unos 35 s** en un sandbox nuevo con la plantilla real (Maven, `npm ci` y
  `ng build`). Lo comprueba cada vez el caso `do-software-factory-build-compilar` del banco.
