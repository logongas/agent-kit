---
description: Por qué en la raíz de cada herramienta del kit solo está lo que se lanza y su código va en lib/, y por qué los README son solo para el usuario y lo interno va en la wiki, con una regla en el AGENTS.md de la raíz que manda leer el ADR de cada parte, y qué se descartó en cada caso
---

# Decisiones comunes

Las decisiones que valen para todo el kit. Cada una lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · En la raíz de cada herramienta solo está lo que se lanza, y su código va en `lib/`

**Contexto:** quien entra en la carpeta de una herramienta tiene que ver qué hace sin perderse en los detalles.
**Decisión:** en la raíz del kit (el instalador) y en las de `agent-progress/`, `github/`, `git-manager/`, `agent-sandbox/`,
`agent-cloud/`, `human-markdown/` y `human-code/` solo están:
- el comando: bash para Linux y Git Bash y, en las que también se lanzan desde PowerShell y cmd, un `.cmd`;
- `tests/`, `example/` y, en agent-cloud, `plantilla/` (lo que se copia a los proyectos);
- un `README.md`, solo si hay algo que contar al usuario ([ADR-02](#adr-02--los-readme-son-para-el-usuario-y-lo-interno-va-en-la-wiki)).

Todo lo demás va en `lib/`. En la raíz del kit están además el `AGENTS.md` y el `justfile`, `justfile.extension` y
`scripts/`, donde los pone el skill `k-just` en todos los proyectos. `bin/` solo lleva lo que se usa para desarrollar el kit
(los tests del instalador y el script de las capturas), e `img/`, las capturas de los README.
**Alternativas descartadas:** llamar `src/` a la carpeta del código: no encaja con tests, ejemplos ni una app compilada.
**Consecuencias:**
- Los comandos de bash acaban siempre en `.sh`, y los `.cmd` llevan el mismo nombre sin `.sh` (`agent-kit-install.sh` y
  `agent-kit-install.cmd`).
- Los `.cmd` están en el repositorio y encuentran `lib\` con `%~dp0`. En `~/.local/bin` el instalador deja otro `.cmd`,
  mínimo, que los llama por su ruta absoluta, porque un `.cmd` enlazado no sabe dónde está el kit
  ([El instalador](../instalador/arquitectura.md#windows)).

## ADR-02 · Los README son para el usuario y lo interno va en la wiki

**Contexto:** los README y `docs/` mezclaban cómo se usa el kit con cómo está hecho, y `AGENTS.md` lo repetía. Se midió con 64 ejecuciones de Sonnet dónde encuentra mejor un agente las decisiones antes de un cambio.
**Decisión:** un `README.md` solo cuenta lo que necesita quien usa el kit, y no existe donde no hay nada para él. Lo interno va en `agents_wiki/`. El `AGENTS.md` de la raíz es corto y manda leer el `ADR.md` de una parte antes de cambiarla.
**Alternativas descartadas:**
- *Todo en el `AGENTS.md` de cada carpeta*: 9 de 16 leyeron la decisión; muchos agentes van directos al código y no lo abren.
- *La wiki sin la regla en la raíz*: 8 de 16.
- *Un `AGENTS.md` corto en cada carpeta que apunte a la wiki*: 13 de 16, y más ficheros que mantener.

**Consecuencias:** con la regla en la raíz la leyeron 16 de 16. La regla no se quita del `AGENTS.md` al acortarlo.
