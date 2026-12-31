---
description: Por qué el instalador es un solo programa en Python y no bash o PowerShell, por qué los programas se bajan de su web oficial a ~/.local y no con apt, por qué la VM de agent-sandbox y agent-cloud preparan la máquina con el mismo instalador, y por qué en Windows se exigen Git for Windows, el Modo de desarrollador y los enlaces simbólicos, y qué se descartó en cada caso
---

# Decisiones del instalador

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · El instalador es Python, con un lanzador para cada sistema

**Contexto:** el instalador tiene que hacer lo mismo en Linux y en Windows, desde bash, cmd y PowerShell.
**Decisión:** `lib/agent-kit-install.py` es Python 3.8 o posterior, sin dependencias. Lo lanzan `agent-kit-install.sh`
(Linux y Git Bash) y `agent-kit-install.cmd` (cmd y PowerShell), que solo buscan un python.
**Alternativas descartadas:**
- *Un `.ps1` gemelo del instalador en bash*: dos instaladores que mantener iguales.
- *Adaptar el de bash a Git Bash*: Python no depende de coreutils.
- *Lanzarlo en Windows con un `.ps1`*: PowerShell no ejecuta scripts por defecto sin `-ExecutionPolicy Bypass`, y desde cmd
  un `.ps1` no se lanza por su nombre. Haría falta además un `.cmd`.

**Consecuencias:** hace falta Python en la máquina antes de instalar nada, y el código tiene que valer en la 3.8.

## ADR-02 · Los programas se bajan de su web oficial a `~/.local`, no con `apt`

**Contexto:** el kit necesita Node, `gh`, `just`, un JDK y otros programas en el ordenador de la persona, en la VM de
agent-sandbox y en los runners de GitHub.
**Decisión:** se bajan de su web oficial, se comprueba su suma y se dejan en `~/.local`, sin pedir sudo. Con sudo solo van
git, `python3-venv`, docker y `sbx` (con los permisos de estos dos).
**Alternativas descartadas:**
- *`apt` para todo*: pide sudo y el Node de `apt` suele ser antiguo.
- *Compilar `just` con `cargo`*: tarda unos 2 minutos y obliga a instalar Rust.

**Consecuencias:** vale igual en los tres sitios. No se actualizan solos: el que ya está y vale no se toca.

## ADR-03 · La VM de agent-sandbox y agent-cloud usan el mismo instalador, con `--only-tools`

**Contexto:** la imagen de la VM y los runners necesitan los mismos programas que el ordenador de la persona.
**Decisión:** los dos lanzan `agent-kit-install.sh --only-tools`, que instala los programas y nada más.
**Alternativas descartadas:** una lista de programas en el `Dockerfile` y otra en cada proyecto: los de un grupo se dirían en
varios sitios, y los proyectos tendrían que adaptar `agent-cloud-preparar`.
**Consecuencias:** los programas de cada grupo se dicen solo en `programas_necesarios()`. `--only-tools` no deja skills: en la
VM se montan los de la persona, y en agent-cloud los pone `instalar-skills.sh`.

## ADR-04 · En Windows se exige Git for Windows y los skills usan órdenes de bash

**Contexto:** los `SKILL.md`, los hooks de Claude Code y los hooks de git del kit son bash. Claude Code usa Git Bash para su
herramienta Bash cuando está instalado.
**Decisión:** Git for Windows es un requisito, y cada `SKILL.md` con órdenes de bash dice que en Windows van con la
herramienta Bash.
**Alternativas descartadas:**
- *Que todas las órdenes valgan también en PowerShell*: dos versiones de cada una, con sus comillas.
- *Usar solo Git Bash, sin `.cmd` ni `PATH` de usuario*: desde PowerShell no habría comando `agent-kit-install`.

**Consecuencias:** un skill nuevo con órdenes de bash tiene que llevar esa frase. Las órdenes de
github, las de git-manager y `agent-cloud.sh` son de bash y no tienen `.cmd`.

## ADR-05 · En Windows los enlaces son simbólicos, como en Linux

**Contexto:** los skills y agentes se enlazan para que un cambio en el kit se vea al momento, y el propio repositorio lleva
enlaces. Windows solo deja crear enlaces simbólicos sin ser administrador con el Modo de desarrollador.
**Decisión:** se exigen el Modo de desarrollador y `core.symlinks=true` en el kit. El instalador lo comprueba al empezar y,
si no se cumple, explica cómo activarlo y para.
**Alternativas descartadas:**
- *Junctions para los skills*: no están documentadas en Claude Code.
- *Copiar los agentes*: una copia no se ve al momento al editar el kit.

**Consecuencias:** el instalador, sus comprobaciones y los enlaces del repositorio son el mismo código en los dos sistemas.
Quien clonó sin `core.symlinks` tiene que arreglar su clon.
