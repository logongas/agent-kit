# Wiki de agent-kit

Skills y herramientas para los agentes de IA (Claude Code y OpenCode): `skills/` con los skills por
grupos (`global/`, `java/`, `angular/`…), `templates/` con las plantillas que se copian a los
proyectos, `bin/agent-kit-install.sh` con el instalador, y `software-factory/` con la Software
Factory en Go.

La wiki documenta lo que no se ve en el código: por qué es así, qué se descartó y cómo se trabaja.

## Software Factory

- [Decisiones de la Software Factory](software-factory/ADR.md) — Por qué la Software Factory en Go es como es y qué se descartó, decisión a decisión.
- [Entorno de la máquina para la Software Factory](software-factory/entorno.md) — Cómo cargar Go y golangci-lint en la shell y cómo se comporta sbx con los secretos al prepararlo o limpiarlo sin terminal.
