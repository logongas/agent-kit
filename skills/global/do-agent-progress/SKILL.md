---
name: do-agent-progress
description: Abre agent-progress en una ventana de terminal nueva - barras de progreso de las tareas con check de un plan y de cada una de sus fases, la tarea actual y un aviso si el agente de herdr está bloqueado o parado. Usar cuando se pida ver, seguir o monitorizar el progreso de un plan o de sus tareas, o abrir o lanzar agent-progress.
argument-hint: "[tareas.md, carpeta del proyecto o slug]"
---

# /do-agent-progress [plan]

Lanza la app `agent-progress` en una ventana de terminal nueva, para que la
persona la ponga donde quiera. Si estás en herdr, la app recibe tu panel
(`HERDR_PANE_ID`) y avisa cuando estés bloqueado o parado. Solo lee los planes:
no los modifica ni aplica nada.

## 1. Elegir el fichero de tareas

Se le pasa el fichero **principal** de tareas: de él salen las fases que enlaza
(`tareas-001.md`...), así que nunca una fase suelta, salvo que se pida esa.

- **Con argumento**: un `.md` es el fichero. Una carpeta de proyecto, su nombre
  o su slug se buscan en la carpeta de planes, y vale su `tareas.md` (o el plan
  que tenga checks).
- **Sin argumento**: el plan que se esté aplicando o se acabe de escribir en
  esta conversación. Si no hay ninguno, el que tenga los checks modificados más
  recientemente:

  ```bash
  planes="$(python3 "$HOME/.claude/skills/do-plan/planes.py" carpetas | cut -f1)"
  grep -rlE '^\s*([-*+]|[0-9]+\.) \[( |x|X|✅|❌)\]' "$planes" --include='*.md' | xargs -d '\n' ls -t | head -n1
  ```

  Si sale una fase (`tareas-002.md`), el fichero es su principal (`tareas.md`).
- Si no hay ningún fichero con checks, o hay duda entre varios, preguntar.

## 2. Lanzarlo

```bash
bash "$HOME/.claude/skills/do-agent-progress/lanzar.sh" <ruta/tareas.md>
```

Se abre sin preguntar dónde. **Solo si la persona la pide dentro de herdr**, con
`--herdr` delante del fichero: va en un panel debajo del tuyo y sin aviso, porque
herdr ya enseña el estado del agente.

No cierres ventanas ni paneles abiertos antes: eso lo hace la persona. Decir en
una línea qué plan se está mostrando y que se sale con `q`.

Si falla, contar el mensaje: si no se puede abrir la ventana, da la orden para
lanzarlo a mano; si falta la app, se instala con
`agent-kit-install.sh --solo-global`.
