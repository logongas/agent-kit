# Wiki de agent-kit

Skills y herramientas para los agentes de IA (Claude Code y OpenCode): `skills/` con los skills por
grupos (`global/`, `java/`, `angular/`…), `templates/` con las plantillas que se copian a los
proyectos, `bin/agent-kit-install.sh` con el instalador, y `software-factory/` con la Software
Factory en Go.

La wiki documenta lo que no se ve en el código: por qué es así, qué se descartó y cómo se trabaja.

## Software Factory

- [Compilar, probar y pasar el linter en la Software Factory](software-factory/compilar-y-probar.md) — Cómo se compila y se prueba el módulo Go, qué reglas del linter no se tocan y las trampas de golangci-lint v2 que condicionan su configuración.
- [Configuración de una factoría y su token](software-factory/configuracion.md) — Qué hace falta para que el token no salga en fmt, slog, JSON ni en un error, y cómo se comporta encoding/json al leer el JSON de una factoría.
- [Decisiones de la Software Factory](software-factory/ADR.md) — Por qué la Software Factory en Go es como es y qué se descartó, decisión a decisión.
- [Entorno de la máquina para la Software Factory](software-factory/entorno.md) — Cómo cargar Go y golangci-lint en la shell y cómo se comporta sbx con los secretos al prepararlo o limpiarlo sin terminal.
