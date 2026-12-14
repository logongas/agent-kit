# Software Factory

La Software Factory lleva los issues de un repositorio de GitHub desde que tú los apruebas hasta que se fusionan en la rama de desarrollo. Cada issue pasa por las fases de un proceso (planear, implementar, crear tests, depurar), en un worktree por issue y con agentes de Claude Code que corren cada uno en una VM nueva de [agent-sandbox](AGENT-SANDBOX.md). Cuando la fábrica no puede decidir algo, o cuando da el issue por terminado, te pregunta en el propio issue y espera tu respuesta.

Se maneja desde GitHub: abres un issue, entra en el tablero del proyecto en Backlog y, para aprobarlo, mueves su tarjeta a **Pendiente**.

## En qué máquinas funciona

Solo en Linux x86_64, con [los requisitos de agent-sandbox](AGENT-SANDBOX.md#requisitos) (`/dev/kvm`, Docker Engine, `sbx` con la sesión de Docker iniciada, `git` y python 3.10 o posterior), además de `git` 2.38 o posterior y `gh`. **No funciona en Windows**: allí el instalador lo avisa y no la instala.

## Cómo se instala

```bash
agent-kit-install.sh --con-factory
```

Deja el comando `software-factory`: baja el Engine de la última release de GitHub y enlaza el lanzador en `~/.local/bin`. Instala también [agent-sandbox](AGENT-SANDBOX.md) (comando `agent-sandbox.sh`), que es quien lanza las VM de los agentes; las órdenes de GitHub y `git-manager.sh`, que la fábrica también usa, el instalador las deja siempre. Una vez instalada, se actualiza sola cada vez que se lanza el instalador (también después de un `git pull` del kit), sin volver a pasar `--con-factory`.

Después, una vez por máquina, hay que prepararla para los agentes (hace el login de Claude y construye la plantilla de las VM):

```bash
sbx login
agent-sandbox.sh setup
```

Para lanzar una factoría, escribe `software-factory` sin argumentos: te pregunta si usas una ya guardada o una nueva.

## Todo lo demás

Los requisitos del equipo, cómo preparar la máquina y el proyecto, el token de GitHub, el fichero de configuración y cómo trabajar con la fábrica están en [`software-factory/README.md`](software-factory/README.md).

Vuelve al [`README.md`](README.md).
