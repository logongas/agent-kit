---
description: Cómo se usa agent-cloud a mano - quién ve lo que hace (en un repositorio público, cualquiera), qué hace falta para lanzarlo, lanzarlo con agent-cloud.sh o desde la web de GitHub, aplicar un plan sin /do-plan-aplicar, dónde queda cada resultado y cómo se baja, cómo se sigue o se termina el trabajo, qué significa cada job en rojo y si los cambios están en la rama, y los límites
---

# Usar agent-cloud

Lo normal es lanzarlo con `/do-plan-aplicar` ([Aplicar en cloud](/agents_wiki/planes/TEMA.md#aplicar-en-cloud)). Esta página es para
lanzarlo a mano, leer lo que deja y saber qué hacer si sale en rojo. Cómo está hecho, en [arquitectura](arquitectura.md);
cómo se prepara un proyecto, en [instalación](instalacion.md).

> **En un repositorio público lo ve cualquiera:** el prompt, los comentarios del issue (con las tareas del plan y el
> progreso), los logs, los artefactos y la web, con los vídeos y el informe de los e2e. No se pone nada secreto en el prompt,
> en el plan ni en lo que escriben los tests. En uno privado, [la web también puede ser pública](instalacion.md#github-pages).

## Qué hace falta

- Un proyecto de GitHub [preparado](instalacion.md#preparar-un-proyecto-a-mano).
- Permiso de escritura en el repositorio.
- Para lanzarlo desde la terminal, `gh` con la sesión iniciada (`gh auth login`). Desde la web, nada: vale cualquier sistema.
- Minutos de Actions: son los del repositorio, y en uno privado consumen los de su cuenta.

## Desde la terminal

En la carpeta del proyecto:

```bash
agent-cloud.sh "Añade un botón para exportar el listado a CSV"
agent-cloud.sh --model opus "..."
agent-cloud.sh --agent opencode --model opencode/big-pickle "..."
agent-cloud.sh --check                      # no lanza nada: dice si se puede usar aquí
```

En la rama de un issue trabaja en ella; en la principal crea un issue y su rama; en otra, para
([la orden](arquitectura.md#la-orden-agent-cloudsh)). Todo tiene que estar commiteado y subido.

- El prompt es **un solo argumento**, entre comillas. Con `$` o comillas invertidas, comillas simples, para que no los
  interprete la terminal. Si empieza por `-`, se pone `--` delante.
- La petición queda al final del texto del issue. No se escribe nada detrás de ella: se rechazaría.

## Desde la web

1. Crear un issue con el formulario **agent-cloud** y rellenar `Prompt` y, si se quiere, `Rama`, `Agente` y `Modelo`. Con esto
   todavía no pasa nada.
2. Ponerle la etiqueta **`agent-cloud`**. Ahí arranca.

- El autor del issue **y** quien pone la etiqueta necesitan permiso de escritura. Para atender el issue de alguien que no lo
  tiene, se crea otro con palabras propias ([ADR-05](ADR.md)).
- El agente solo recibe el campo `Prompt`, tal como estaba al poner la etiqueta: editarlo después no cambia nada.
- Para relanzar, se quita la etiqueta y se vuelve a poner.
- Qué se puede poner en cada campo, en [La petición](arquitectura.md#la-petición) y [La rama](arquitectura.md#la-rama).

## Aplicar un plan sin `/do-plan-aplicar`

Con este prompt, desde la terminal o en el formulario:

```bash
agent-cloud.sh "/do-plan-aplicar agents_plans/<carpeta>/tareas.md"
```

- Se pone **siempre la ruta del `.md`**, la del plan o la de una fase. Sin ella no se ven las tareas en el comentario, no se
  reparan los tests y no se guarda el gasto.
- Un plan ya aplicado no se repite, salvo que el prompt diga que se vuelva a aplicar.
- **Si el plan se para en un ❌, la ejecución sale en verde.** Hay que mirar la línea «Parado en:» del comentario, no solo el
  color. Para seguir se trae la rama del issue, se arregla lo que falla, se deja la tarea en `- [ ]`, se sube y se lanza otra
  vez **desde esa rama**: desde la principal se crearía otro issue.

## Qué deja

El comentario del issue enlaza casi todo ([El progreso](arquitectura.md#el-progreso)):

| Resultado | Dónde está |
|---|---|
| Los commits | En la rama. Lo que el agente deje sin commitear se commitea solo |
| Cómo ha ido cada comprobación | En el comentario y en el resumen de la ejecución |
| El gasto | Con un plan, en su `.aplicado.json`, en un último commit. Sin plan, solo en el artefacto `agent-cloud-gasto` |
| Vídeos e informe de los e2e | Artefacto `e2e` (30 días): `gh run download <id> -n e2e` |
| Lo mismo, en una web | La de GitHub Pages del repositorio. Solo la última publicada, que puede ser de otra rama |
| Los logs de la app | Artefacto `agent-cloud-logs`: `gh run download <id> -n agent-cloud-logs`. No existe si no se genera ninguno |

La conversación del agente no se guarda en ningún sitio.

## Seguir o terminar

El issue se queda siempre abierto. Se revisan los cambios (`git fetch` y mirar la rama, o el enlace del comentario) y:

- **Si está bien**, `/do-git-issue-close <número>` en la carpeta principal. No mientras el agente trabaja: se borraría su rama.
- **Si le falta algo**, se lanza otro prompt u otro plan desde la rama del issue, o se corrige a mano en ella.

## Si sale en rojo

| Job en rojo | Qué ha pasado | ¿Están los cambios en la rama? |
|---|---|---|
| `permiso` | [Petición rechazada](arquitectura.md#la-petición). El issue recibe un comentario con el motivo | No |
| `trabajar` | Ha fallado la preparación de la máquina, `just setup`, el agente, la reparación de los tests o el guardado de los commits, o se ha llegado al límite de tiempo | Solo si `subir` está en verde |
| `subir` | Conflicto o fallo del push | No. Los commits están en el artefacto `agent-cloud-bundle` |
| `comprobar` | No compila, no pasan los tests, no arranca, no responde o fallan los e2e | Sí |
| `pages` | No se ha publicado la web: hay que mirar que Pages esté activado | Sí |
| `resultado` | No se han podido guardar el gasto y los tests en el `.aplicado.json` del plan. Se puede relanzar solo ese job | Solo si `subir` está en verde |

Los logs se ven con `gh run view <id> --log-failed`.

## Límites

- **5 h 30 min** para aplicar el plan y reparar los tests ([qué pasa al llegar](arquitectura.md#el-límite-de-5-h-30-min)).
  Lanzándolo otra vez desde la rama del issue, el plan sigue por donde iba. Si no ha dado tiempo a reparar los tests, se trae
  la rama y se lanza `/do-test-reparar <plan>` en el ordenador.
- **No se conversa con el agente**, ni en los comentarios ni de otra forma: lo que no esté claro lo decide él.
- **No puede cambiar ficheros de `.github/workflows/`**: GitHub rechaza ese push, con todos los commits.
- **Con Claude, una sola orden no puede durar más de 10 minutos**, el máximo de su herramienta Bash. Los skills del kit lanzan
  aparte las recetas largas y las esperan.
- **Si se cancela** mientras el agente trabaja, se pierde lo que haya hecho.
- Dos ejecuciones sobre la misma rama van en cola.
- No se le pueden pasar más secretos que [los dos que admite](arquitectura.md#los-secretos), y no crea pull requests.
- En el propio repositorio de agent-kit no se puede usar.
