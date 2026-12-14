---
description: Fase 5 - limpieza - la config pierde red, el lanzador sus preguntas, el Brain su plantilla, el instalador pone agent-sandbox con la Software Factory, y se actualizan README, DETALLES, SOFTWARE-FACTORY.md, INSTALACION.md, AGENTS.md, AGENT-SANDBOX.md y la wiki.
---

# Fase 5 · Limpieza

Al acabar, no queda en la SF nada de la red, de la plantilla del Brain ni de los requisitos de sbx propios. El
instalador deja agent-sandbox junto con la SF, y la documentación del kit cuenta la SF como es ahora.

Antes de empezar, leer [tareas.md](tareas.md) y [refactorizacion.md](refactorizacion.md). Analizar con un subagente
`Explore` los ficheros de cada tarea. Las líneas de abajo son las de antes de la fase 4, así que se buscan por su
contenido.

- [✅] **Quitar `red` de la config.**
  - `software-factory/engine/internal/protocolos/config/config.go`: el campo `Network`, la clave `red` de `file` y
    su comprobación (`checkRequired`, líneas ~141-142).
  - Con `DisallowUnknownFields`, una config con `red` pasa a dar error. Es lo que se quiere: no hay
    compatibilidad. El mensaje del error dice qué clave sobra.
  - Tests:
    - `config_test.go`: sin `red`, y con `red`, que es un error;
    - `cmd/software-factory/main_test.go:82`;
    - `factory/env_test.go:148`, si queda algo.
  - **La config de las pruebas reales**: se quita la clave `red` de `~/factorias/prueba-bucle-ralph.json`, antes
    copiándola a `~/factorias/prueba-bucle-ralph.json.bak`. Se edita con python y el módulo `json`, conservando el
    resto y el modo 600, y sin escribir el token en la salida.
  - Hecho cuando pasan `go test ./engine/internal/protocolos/config/... ./engine/cmd/...` y la config de pruebas
    carga (`go run ./engine/cmd/software-factory --config ~/factorias/prueba-bucle-ralph.json --run-once` no falla
    por la config).
- [✅] **El lanzador** (`software-factory/bin/software-factory`).
  - Se quitan:
    - la pregunta «Red» y su texto (líneas ~123-132);
    - la línea del resumen (~146);
    - la de `"red"` en el JSON (~163).
  - El texto del token se queda: sigue siendo un token clásico con `repo`, `project` y `workflow`.
  - Hecho cuando `bash -n` no da errores y, lanzado en un `mktemp -d` con `XDG_CONFIG_HOME` y `XDG_DATA_HOME`
    apuntando allí, `SOFTWARE_FACTORY_ENGINE=/bin/true` y las respuestas por stdin con un pseudo-terminal
    (`script -qc`), escribe un JSON sin `red` que carga con `config.Load`.
- [✅] **La plantilla del Brain.**
  - Se borra `software-factory/brain/java-angular/plantilla/`.
  - Se quitan las referencias que queden en el código (`grep -rn plantilla software-factory/engine
    software-factory/brain`), salvo las «plantillas de comentarios» de `protocolos/comment`, que son otra cosa.
  - `.goreleaser.yaml`: el comentario de la línea 1 deja de decir que depende de KVM, sbx y docker. Ahora depende
    de agent-sandbox.
  - Hecho cuando `go test ./...` pasa y el Brain embebido carga (`protocolos/brain/embedded_test.go`).
- [✅] **El instalador** (`bin/lib/agent-kit-install.py`).
  - En `resolver_aplicaciones`, agent-sandbox se instala también si:
    - se pasa `--con-factory`;
    - o `software-factory` está en el config;
    - o la SF ya está instalada.

    Como siempre, no se guarda en `agents.config.json`.
  - En una máquina que no admite agent-sandbox, se avisa como ahora.
  - `instalar_software_factory`:
    - deja de avisar de `/dev/kvm`, docker, sbx y el secreto `anthropic`: ya lo hace `instalar_agent_sandbox`,
      que dice que hay que lanzar `agent-sandbox.sh setup`;
    - se queda el aviso de git 2.38 y de `/run/lock`.
  - El docstring del módulo y la ayuda de `--con-factory`.
  - Tests en `bin/tests/test_agent_kit_install.py`:
    - `test_factory_baja_el_engine_y_enlaza_el_lanzador` comprueba también el enlace `agent-sandbox.sh`;
    - una SF ya instalada instala agent-sandbox sin `--con-*`;
    - `software-factory` en el config instala agent-sandbox y no lo guarda;
    - en Windows, los tests de la SF siguen igual.
  - Hecho cuando pasa `python3 -m unittest discover -s bin/tests`.
- [✅] **La documentación de la SF.**
  - `software-factory/README.md`:
    - requisitos y pasos: KVM, Docker, sbx, login de Claude y «Preparar sbx» pasan a ser «instalar con
      `--con-factory` y lanzar `agent-sandbox.sh setup`»;
    - el disco que ocupa la plantilla;
    - los avisos del instalador;
    - las ramas `issue_N_slug` y los worktrees en la carpeta de trabajo;
    - la fila `red`, el ejemplo con `"red"` y su párrafo;
    - lo que pregunta el lanzador;
    - los códigos de salida.
  - `software-factory/DETALLES.md`:
    - los pasos del arranque;
    - las esperas;
    - `issue-N`, la carpeta de trabajo (clon y worktrees) y los `plantilla-*.tar`;
    - los nombres de las sandboxes;
    - las pruebas de integración (ya no hay `integration` de sbx; está la de `agentsandbox`, de la fase 3);
    - el banco de skills (`SF_SKILLS`);
    - el e2e;
    - «Cómo añadir un Brain nuevo», sin plantilla;
    - el glosario;
    - las rutas viejas (`./engine/internal/sbx/...`).
  - Hecho cuando `grep -n "sbx\|docker\|KVM\|kvm\|plantilla\|\"red\"\|issue-N" software-factory/README.md
    software-factory/DETALLES.md` solo da menciones que siguen siendo ciertas, por ejemplo «agent-sandbox usa sbx».
- [✅] **La documentación del kit.**
  - `SOFTWARE-FACTORY.md`:
    - los requisitos (línea ~9) pasan a ser los de agent-sandbox;
    - `--con-factory` instala también agent-sandbox (~17);
    - hay que lanzar `agent-sandbox.sh setup` (~23).
  - `INSTALACION.md`: dónde explica `--con-factory` y `--con-agent-sandbox` (~28-29, 69-77) y el árbol si cambia.
  - `AGENTS.md` raíz:
    - el punto «Software Factory» (~38): instala también agent-sandbox, y la SF usa las cuatro órdenes del kit;
    - el punto «agent-sandbox» (~40): también se instala con `--con-factory` o con la SF ya instalada;
    - los puntos «github» y «git-manager», si dicen quién las usa.
  - `AGENT-SANDBOX.md` (~27, 31): lo mismo que `AGENTS.md`.
  - `README.md` raíz (~199): la línea de la Software Factory.
  - `github/README.md` y `git-manager/README.md`: si dicen que la SF no los usa, se corrige.
  - Hecho cuando esas frases cuentan lo de ahora.
- [✅] **Comprobar que todo funciona.**
  - Desde `software-factory/`, con `source ~/.profile`:

    ```
    go build ./... && go vet ./... && go test ./... && golangci-lint run
    for tag in integration skills e2e; do go vet -tags $tag ./... && golangci-lint run --build-tags $tag; done
    ```

  - `python3 -m unittest discover -s bin/tests` pasa.
  - `bash -n software-factory/bin/software-factory` sin errores.
  - `goreleaser release --snapshot --clean` (desde `software-factory/`), si está instalado; si no, se apunta.
  - `agent-kit-install.sh --solo-global` sigue funcionando en esta máquina (la SF ya está instalada, así que deja
    también `~/.local/bin/agent-sandbox.sh`).
- [✅] **Actualizar la wiki**, con lo que dice la fase 5 en «Documentación» de [tareas.md](tareas.md):
  - `protocolos/config/configuracion.md`, `protocolos/brain/`, `comun/entorno.md` y `comun/compilar-y-probar.md`;
  - `agents_wiki/agent-sandbox/implementacion/instalador.md`;
  - `agents_wiki/git-manager/ADR.md` y la línea de git-manager en `agents_wiki/index.md`;
  - el ADR-12 de `agents_wiki/software-factory/comun/ADR.md` y el ADR-23 de `agents_wiki/agent-sandbox/ADR.md`;
  - un `grep -rn "sbx\|plantilla\|\"red\"\|issue-N" agents_wiki/software-factory/` para lo que se haya quedado
    desfasado.

  Se carga antes el skill `k-wiki`.
