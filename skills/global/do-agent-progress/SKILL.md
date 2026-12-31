---
name: do-agent-progress
description: Muestra agent-progress - barras de progreso de las tareas con check de un plan y de cada una de sus fases, la tarea actual y un aviso si el agente de herdr está bloqueado o parado. Usar cuando se pida ver, seguir o monitorizar el progreso de un plan o de sus tareas, o abrir o lanzar agent-progress.
argument-hint: "[tareas.md, carpeta del proyecto o slug]"
---

# /do-agent-progress [plan]

Lanza el comando `agent-progress.sh` con el plan elegido, para que la persona vea
su progreso en una ventana de terminal nueva. Solo lee los planes: no los
modifica ni aplica nada.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## 1. Elegir el fichero de tareas

Se le pasa el fichero **principal** de tareas: de él salen las fases que enlaza
(`tareas-001.md`...), así que nunca una fase suelta, salvo que se pida esa.

- **Con argumento**: un `.md` es el fichero. Una carpeta o su slug se buscan en
  la carpeta de planes (entrada `planes` de `agents.config.json`, por defecto
  `agents_plans`), y vale su `tareas.md` (o el plan que tenga checks).
- **Sin argumento**: el plan que se esté aplicando o se acabe de escribir en
  esta conversación.
- Si no hay ninguno, o hay duda entre varios, preguntar.

## 2. Lanzarlo

Con la herramienta Bash:

```bash
agent-progress.sh <ruta/tareas.md>
```

Si el plan se aplica en el sandbox (lo dice la persona, o viene de
`do-plan-aplicar` con ese sitio), añadir `--sin-herdr`: el agente está en una VM y
el herdr de aquí no sabe su estado. Así no se enseña.

```bash
agent-progress.sh --sin-herdr <ruta/tareas.md>
```

Si el comando no existe, decir que se lance `agent-kit-install.sh` (es el que
lo deja instalado) y parar.

No cierres ventanas abiertas antes: eso lo hace la persona. Decir en una línea
qué plan se está mostrando y que se sale con `q`.

Si falla, contar el mensaje del comando.
