# Software Factory

La Software Factory lleva los issues de un repositorio de GitHub desde que tú los apruebas hasta que se fusionan en la rama de desarrollo. Cada issue pasa por las fases de un proceso (planear, implementar, crear tests, depurar), con un agente de Claude Code dentro de un sandbox por issue. Cuando la fábrica no puede decidir algo, o cuando da el issue por terminado, te pregunta en el propio issue y espera tu respuesta.

Se maneja desde GitHub: abres un issue, entra en el tablero del proyecto en Backlog y, para aprobarlo, mueves su tarjeta a **Pendiente**.

## En qué máquinas funciona

Solo en Linux x86_64 (necesita `/dev/kvm`, Docker Engine y `sbx`). **No funciona en Windows**: allí el instalador la avisa y no la instala.

## Cómo se instala

```bash
agent-kit-install.sh --con-factory
```

Deja el comando `software-factory`: baja el Engine de la última release de GitHub y enlaza el lanzador en `~/.local/bin`. Una vez instalada, se actualiza sola cada vez que se lanza el instalador (también después de un `git pull` del kit), sin volver a pasar `--con-factory`.

Para lanzar una factoría, escribe `software-factory` sin argumentos: te pregunta si usas una ya guardada o una nueva.

## Todo lo demás

Los requisitos del equipo (KVM, Docker, `sbx`, el login de Claude), cómo preparar el proyecto, el token de GitHub, el fichero de configuración y cómo trabajar con la fábrica están en [`software-factory/README.md`](software-factory/README.md).

Vuelve al [`README.md`](README.md).
