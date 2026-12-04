# Wiki de agent-kit

Skills y herramientas para los agentes de IA (Claude Code y OpenCode): `skills/` con los skills por
grupos (`global/`, `java/`, `angular/`…), `templates/` con las plantillas que se copian a los
proyectos, `bin/agent-kit-install.sh` con el instalador, y `software-factory/` con la Software
Factory en Go.

La wiki documenta lo que no se ve en el código: por qué es así, qué se descartó y cómo se trabaja.

## Software Factory

- [Cerrojos flock con lock](software-factory/lock.md) — Qué hay que respetar al coger o tocar los cerrojos de /run/lock (un solo usuario, ctx cancelado, ficheros que no se borran) y cómo se prueban las esperas y el cerrojo entre procesos.
- [Compilar, probar y pasar el linter en la Software Factory](software-factory/compilar-y-probar.md) — Cómo se compila y se prueba el módulo Go, qué reglas del linter no se tocan y las trampas de golangci-lint v2 que condicionan su configuración.
- [Configuración de una factoría y su token](software-factory/configuracion.md) — Qué hace falta para que el token no salga en fmt, slog, JSON ni en un error, y cómo se comporta encoding/json al leer el JSON de una factoría.
- [Decisiones de la Software Factory](software-factory/ADR.md) — Por qué la Software Factory en Go es como es y qué se descartó, decisión a decisión.
- [El Brain (paquete brain)](software-factory/brain.md) — Qué rechaza la carga de un Brain además de lo que pide la especificación (brain.json estricto, fases que chocan por su slug, {fase} fuera del agente fase), en qué se separa Slug del slug de bash, qué hay que hacer al tocar k-wiki-* o la carpeta agents/, cómo descomprimir el tar del home y qué no cubre el hash de la plantilla.
- [El cliente de GitHub (paquete github)](software-factory/github.md) — Qué hay que respetar al añadir llamadas a GitHub (GraphQL por client.query y client.mutate, tipos de $input, etiquetas de shurcooL, graphQLInt, errores por classify, 404 que no son error, ErrUnavailable, sin estado de cupo, el token solo en el transporte y su host, plazo por petición, nombres escapados en la ruta, nada de GetBranch), cómo se comportan de verdad go-github v93, githubv4 y la API (bloqueos, issue status, permisos, errores GraphQL con 200), qué queda por comprobar en la tarea 19 y cómo se prueba con httptest y respuestas grabadas.
- [El contrato con los agentes (paquete agent)](software-factory/agent.md) — Qué hay que respetar al tocar los esquemas JSON de los agentes y sus structs (todo required, sin $schema ni allOf en la raíz, if con required, la plantilla de decidir-fase), cómo se comportan jsonschema/v6, --json-schema y la salida de claude -p (cuota agotada incluida) y cómo se sacan sus testdata.
- [El git del Engine (paquete git)](software-factory/git.md) — Qué hay que respetar al lanzar git desde el Engine o sus pruebas (nunca con variables GIT_* que elijan repositorio, TestMain con ClearInheritedRepo, sin la configuración de la persona, LC_ALL=C, nada se fuerza), cómo deshacer un merge o un squash a medias y añadir los extra, cómo se clasifican sus errores (ErrLimit, RemoteError, ErrRejected, PushRefusedError) y cómo se comporta de verdad git en lo que condiciona el código.
- [El log del Engine](software-factory/log.md) — Qué hay que respetar al tocar el paquete logging (una línea con un solo Write, el tachado del token, el orden de los writers, la rotación) y cómo se comportan slog y strings.Replacer.
- [Entorno de la máquina para la Software Factory](software-factory/entorno.md) — Cómo cargar Go y golangci-lint en la shell, cómo se comporta sbx con los secretos al prepararlo o limpiarlo sin terminal y qué deja un sandbox de usar y tirar de claude.
- [La telemetría de un issue (paquete telemetry)](software-factory/telemetry.md) — Qué hay que respetar al escribir líneas de telemetria.jsonl, tocar sus cuentas (constantes de vuelta, fecha en segundos, qué va a null, líneas saltadas, la vuelta en curso) o el bloque de «Cerrado» (igual que telemetria.sh, números como jq), y cómo se prueba contra los jsonl y la salida reales de bash.
- [Lanzar órdenes del host con proc](software-factory/proc.md) — Qué tiene que respetar quien lanza una orden con proc (entrada, daemons, límite vencido, stderr), cómo se comportan de verdad os/exec, sbx y git al matar el grupo, y cómo se prueban los procesos reales.
- [Los comentarios de la fábrica (paquete comment)](software-factory/comment.md) — Qué hay que respetar al leer marcas o títulos de los comentarios de la fábrica (línea entera, \r normalizados, marca estricta), al meter texto ajeno en una plantilla (Sanitize campo a campo, una línea o varias, vallas, límites) y al recortar a MaxLen, qué no está cubierto, y cómo se prueban las plantillas con sus goldens.
