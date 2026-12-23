---
description: Diseño de agent-cloud - qué ficheros van en agent-kit y en cada proyecto, los jobs con sus permisos, el formulario, el progreso, el cierre del issue, la orden de terminal, la instalación y las reglas de seguridad.
---

# Diseño de agent-cloud

## En agent-kit

```
.github/workflows/agent-cloud.yml            workflow_call: permiso y cola; llama al siguiente
.github/workflows/agent-cloud-ejecutar.yml   workflow_call: trabajar, subir, comprobar, pages, resultado
agent-cloud/
├── agent-cloud.sh       la orden de terminal
├── README.md
├── lib/                 los scripts de P/.github/claude y lo común de la orden
├── plantilla/           lo que se copia al proyecto, con las mismas rutas
└── tests/
```

GitHub obliga a que los workflows compartidos estén en `.github/workflows/`. El job `gasto` pasa a llamarse `resultado`, porque además cierra el issue.

## En cada proyecto

| Fichero | Qué es |
|---|---|
| `.github/workflows/agent-cloud.yml` | `on: issues: [labeled]`; con la etiqueta `agent-cloud`, llama a `logongas/agent-kit/.github/workflows/agent-cloud.yml@master` con los permisos y los dos secretos |
| `.github/ISSUE_TEMPLATE/agent-cloud.yml` | El formulario |
| `.github/actions/agent-cloud-preparar/action.yml` | La preparación de Ubuntu. Entrada: `proyecto` |

Los tres se commitean. Los secretos son `CLAUDE_CODE_OAUTH_TOKEN` y `OPENCODE_API_KEY`; ninguno es obligatorio en el `workflow_call` y solo se exige el del agente pedido (con OpenCode ni ese, porque hay modelos gratis).

## Las carpetas de cada job

- `kit/`: `agent-kit` en `master`; de ahí salen los scripts. Una entrada `ref-kit` (por defecto `master`) permite probar otra rama.
- `config/`: la rama por defecto del proyecto; de ahí sale `agent-cloud-preparar` (`uses: ./config/.github/actions/agent-cloud-preparar`).
- `proyecto/`: la rama de trabajo.

## Los jobs

| Job | Permisos | Cambios sobre `prueba-bucle-ralph` |
|---|---|---|
| `permiso` | `contents: read`, `issues: write` | Sin `workflow_dispatch`: siempre hay issue. Da también agente y modelo |
| `trabajar` | `contents: read`, `issues: write` | Lanza el agente pedido. Da el id del comentario y el estado del plan |
| `subir` | `contents: write`, `issues: write` | Pone el comentario en «subiendo» y, al acabar, en «comprobando» |
| `comprobar` | `contents: read` | Sin rutas ni puertos fijos |
| `pages` | `pages: write`, `id-token: write` | Igual |
| `resultado` | `issues: write` | Deja el progreso en «terminado», comenta el resultado y cierra el issue si toca |

`comprobar` ejecuta código de la rama, así que no puede tener `issues: write`: por eso es `subir` quien anuncia que se está comprobando.

## Sin nada fijo de un proyecto

- **Responde:** cada servicio que da `just info` tiene que estar `running`, y la URL de la app (la de `front` o, si no hay, la de `back`) tiene que contestar con un código menor que 500. Sin `/health`.
- **Informe de Playwright:** se busca la carpeta `playwright-report` con `index.html`, fuera de `node_modules`. El artefacto `e2e` se prepara siempre como `informe/` y `videos/` (de `.run/videos/`), y la portada usa esas dos rutas.

## El issue

Formulario, en este orden, con estas etiquetas (el workflow busca `### <etiqueta>`): `Rama`, `Agente` (desplegable `claude` u `opencode`), `Modelo` (opcional) y `Prompt`, el último porque puede contener otros títulos. No lleva `labels:`.

- **Progreso:** un comentario por ejecución, creado al empezar, con el estado, el enlace a la ejecución y, si el prompt aplica un plan, la barra y las tareas como ahora.
- **Cierre:** lo hace `resultado` si todos los jobs han acabado bien y, cuando hay plan, no queda ninguna tarea en ❌ ni pendiente. Si queda alguna, la ejecución sigue en verde y el comentario dice que el issue se deja abierto por eso.

## `agent-cloud.sh`

`agent-cloud.sh [--agent claude|opencode] [--model <modelo>] "<prompt>"`, en la carpeta de un proyecto:

1. Comprueba `gh`, que `origin` es de GitHub, que el proyecto tiene `agent-cloud.yml` en su rama por defecto y que hay prompt; con OpenCode, que hay modelo.
2. Usa la rama actual. Falla si no hay (HEAD suelta), si no está en `origin` o si tiene commits sin subir, y dice cómo arreglarlo. Con cambios sin commitear solo avisa.
3. En la rama principal (`ramaPrincipalDesarrollo`) o en la rama por defecto pide confirmación; sin terminal, falla.
4. Crea el issue con el mismo texto que deja el formulario y la etiqueta `agent-cloud`. El título es la primera línea del prompt, recortada.
5. Escribe la URL del issue en la salida estándar y acaba. Los avisos van por la de errores.

El prompt nunca se evalúa ni pasa por una línea de órdenes con `eval`: va a `gh` por la entrada estándar.

## `--con-agent-cloud`

- En la máquina: enlaza `agent-cloud.sh` en `~/.local/bin`. Una vez instalada, se mantiene también con `--solo-global`.
- En el proyecto (con la opción o si está en `aplicaciones`): copia los ficheros de `plantilla/` que falten, sin pisar ninguno, y crea la etiqueta si no existe.
- Enseña lo que falta y cómo ponerlo: los secretos (`claude setup-token` y `gh secret set`), GitHub Pages con origen «GitHub Actions», el `justfile`, adaptar `agent-cloud-preparar` y commitear los ficheros. Si `gh` falla o no hay sesión, avisa y sigue.
- En un proyecto de GitLab avisa, no instala y lo quita del config.

## Reglas que no se rompen

Las nueve de `P/run-cloud.md` («Reglas que no se rompen»), con estos cambios:

- Los scripts salen de `agent-kit` y la preparación, de la rama por defecto del proyecto: nunca de la rama de trabajo.
- El agente recibe solo la clave que le toca, en el `env:` del paso que lo lanza, y nunca el `GITHUB_TOKEN`.
- Agente y modelo también son texto de fuera: el agente se compara con la lista cerrada, el modelo con un patrón, y ninguno va en un `${{ }}` dentro de un `run:`.
