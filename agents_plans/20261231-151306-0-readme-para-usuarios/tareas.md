---
description: README.md solo para el usuario (instalar agent-kit y cada proyecto con capturas, y cada skill), human-markdown/README.md nuevo con capturas, y todo lo interno a la wiki, con un AGENTS.md corto que manda leer el ADR de cada parte.
---

# README para usuarios y lo interno en la wiki

El `README.md` explica a quien solo quiere usar el kit cómo se instala, cómo se prepara cada proyecto y para qué sirve cada skill. human-markdown tiene su propia página. El funcionamiento interno deja los README y pasa a la wiki.

## Intención

Hoy la documentación mezcla a quien usa el kit con quien lo cambia. El README no dice los requisitos ni enseña las preguntas del instalador; `docs/INSTALACION.md` (320 líneas) junta uso y detalles internos, repetidos casi enteros en `AGENTS.md` (24 KB); y los README de las herramientas son técnicos.

Se quiere que una persona pueda instalarlo y usarlo todo leyendo solo el README, sin encontrarse nada interno, y que lo interno esté donde un agente lo encuentra. El funcionamiento interno solo le interesa al agente.

## Contexto

### El instalador (comprobado ejecutándolo en un Ubuntu 24.04 en docker)

- **Exige**, y si falta para sin tocar nada: git, `user.name`, `user.email` y `claude` u `opencode`. El lanzador necesita Python 3.8 o posterior. **No exige docker ni sbx**: los instala él, solo con agent-sandbox. Tampoco comprueba la versión de git, pero `git-manager.sh` y `git-clone.sh` necesitan git 2.38 y bash 4.
- **En `$HOME`** solo instala lo de la máquina. En cualquier otra carpeta pregunta «¿Preparar también el proyecto de …? [S/n]», también en la del propio kit: por eso el README manda lanzarlo desde `$HOME`.
- **Preguntas en `$HOME`**: human-markdown [s/N], agent-sandbox [s/N], resumen y «¿Continuar?» [S/n]. Después, si faltan, la sesión de GitHub y la de Claude.
- **Preguntas en un proyecto**: preparar el proyecto; `repositorio`, `ramaPrincipalDesarrollo`, `wiki` y `planes` (solo sin `agents.config.json`); el menú de grupos; la versión de Java (solo con el grupo java); human-markdown y agent-sandbox (solo si no están en la máquina); agent-cloud (solo GitHub); resumen y «¿Continuar?».
- Sin `origin`, el menú propone `gitlab`.
- Lo que hay que commitear en el proyecto: `agents.config.json`, `.gitignore` (si hay grupos), `agents_wiki/index.md` y `agents_plans/.gitkeep`; con agent-cloud, además sus tres ficheros de `.github/`.
- Acaba con «Te queda por hacer», si queda algo. Si no, no dice nada.

### Los proyectos

- Un clon a mano (`mkdir reservas-api` y `git clone <url> reservas-api/main`) queda igual que con `git-clone.sh`, y `git-manager.sh start` crea bien los worktrees en los dos. Comprobado.
- **Los skills de grupo no llegan al worktree de un issue**: son enlaces que git ignora y `/do-git-issue-create` solo copia `.claude/settings.local.json`. Comprobado. Lo arregla la fase 1.

### Dónde va lo interno: el experimento

Tres copias del kit con la misma información colocada de formas distintas, más una cuarta con una regla en la raíz. 64 ejecuciones de Sonnet, 16 por variante, con 4 peticiones que chocan con un ADR de git-manager o de agent-progress.

| Dónde está | Leyó la decisión | Avisó del choque |
|---|---|---|
| Solo en la wiki | 8 de 16 | 10 de 16 |
| Solo en el `AGENTS.md` de cada carpeta | 9 de 16 | 11 de 16 |
| Wiki y un `AGENTS.md` de dos líneas en cada carpeta | 13 de 16 | 13 de 16 |
| Wiki y una regla en el `AGENTS.md` de la raíz | 16 de 16 | 16 de 16 |

El coste fue parecido (0,08-0,09 $ por ejecución). La regla también pide avisar de los choques, así que la columna más justa es la primera. La regla probada, tal cual:

> Cómo funciona cada parte y por qué es así está en `agents_wiki/<carpeta>/`. Antes de proponer o hacer un cambio en una carpeta, lee su `ADR.md`: dice lo que se decidió y lo que se descartó. Si lo que se pide choca con una decisión, dilo.

### Las capturas

Se han probado de verdad las del instalador (en docker) y las de human-markdown (con la especificación de prueba `banco-cuentas`). Los scripts de la prueba y sus tropiezos están en [tareas/capturas.md](tareas/capturas.md).

### Antes de aplicar

En el árbol de trabajo hay cambios sin commitear en `AGENTS.md`, `docs/`, la wiki y el instalador, y `bin/tests/vm/` y `dudas.md` sin seguimiento. Tienen que estar commiteados antes de empezar, porque el plan toca los mismos ficheros. Si no lo están, hay que parar y decirlo.

## Tareas

1. [Fase 1 · Los skills de grupo en los worktrees](tareas-001.md): el worktree de un issue nuevo tiene los skills de java, angular y nestjs del proyecto.
2. [Fase 2 · Las capturas](tareas-002.md): un script rehace todas las capturas y los PNG están en `img/`.
3. [Fase 3 · Los README de usuario](tareas-003.md): `README.md` y `human-markdown/README.md` nuevos.
4. [Fase 4 · Lo interno, a la wiki](tareas-004.md): wiki completa, `AGENTS.md` corto y fuera `docs/` y los README técnicos.

## Decisiones

- **Lo interno va a la wiki, y la raíz lleva una regla que manda leer el `ADR.md` de cada parte.** Lo decidió el experimento. **Candidata a ADR** (`agents_wiki/comun/ADR.md`).
- **Los `README.md` son solo para el usuario**, y desaparecen donde no hay nada para él. **Candidata a ADR**, junto con la anterior.
- **Se borra `docs/` entero.** Lo de usuario va al README; el resto, a la wiki.
- **La instalación se cuenta en dos pasos**: una vez desde `$HOME` y otra en cada proyecto.
- **El README solo cuenta las preguntas**, sin las opciones del instalador. Para actualizar, `git pull` en el kit. Las opciones, a la wiki.
- **El kit se clona en `~/agent-kit`.**
- **El README es solo para Linux.** Lo de Windows pasa a la wiki.
- **Los proyectos se bajan con `git-clone.sh`**, y se explica cómo hacerlo a mano con la carpeta y la subcarpeta de la rama.
- **agent-sandbox y agent-cloud solo salen dentro de `/do-plan-aplicar`**, y solo su preparación. Lanzarlos a mano y sus avisos de seguridad, en la wiki.
- **agent-progress se cuenta en el README; human-markdown, en `human-markdown/README.md`**, sin nombrar ningún script de la app.
- **Se cuentan los `k-*`, `playwright-cli` y los skills de java, angular y nestjs**, más breves. `/do-programar` no se nombra.
- **Las capturas son PNG en `img/` y las rehace un script commiteado**, `bin/capturas/capturas.py`.
- **`/do-git-issue-create` copia al worktree los enlaces de los skills de grupo.**
- **Los `AGENTS.md` de los skills de terceros pasan a una página de la wiki.** Se queda `human-markdown/lib/back/AGENTS.md`, la guía de NestJS que genera su CLI.

## Documentación

Al acabar cada fase:

- **Fase 1**: `agents_wiki/git-manager/arquitectura.md`, si cuenta cómo se prepara el worktree.
- **Fase 2**: `agents_wiki/index.md`, cómo se rehacen las capturas y cuándo, junto a «El instalador en una máquina nueva».
- **Fase 3**: `agents_wiki/index.md`, si nombra el README.
- **Fase 4**: es casi toda wiki. Páginas nuevas `instalador/arquitectura.md`, `instalador/ADR.md`, `comun/ADR.md` y `skills-de-terceros.md`. ADR nuevo, con este texto:

  > ## ADR-NN · Los README son para el usuario y lo interno va en la wiki
  >
  > **Contexto:** los README y `docs/` mezclaban cómo se usa el kit con cómo está hecho, y `AGENTS.md` lo repetía. Se midió con 64 ejecuciones de Sonnet dónde encuentra mejor un agente las decisiones antes de un cambio.
  > **Decisión:** un `README.md` solo cuenta lo que necesita quien usa el kit, y no existe donde no hay nada para él. Lo interno va en `agents_wiki/`. El `AGENTS.md` de la raíz es corto y manda leer el `ADR.md` de una parte antes de cambiarla.
  > **Alternativas descartadas:**
  > - *Todo en el `AGENTS.md` de cada carpeta*: 9 de 16 leyeron la decisión; muchos agentes van directos al código y no lo abren.
  > - *La wiki sin la regla en la raíz*: 8 de 16.
  > - *Un `AGENTS.md` corto en cada carpeta que apunte a la wiki*: 13 de 16, y más ficheros que mantener.
  >
  > **Consecuencias:** con la regla en la raíz la leyeron 16 de 16. La regla no se quita del `AGENTS.md` al acortarlo.

## Dudas pendientes

Nada.

## Descartado

- **Dejar `docs/INSTALACION.md` como referencia avanzada**: la instalación se contaría en dos sitios.
- **Conservar `docs/AGENT-SANDBOX.md` y `docs/AGENT-CLOUD.md`**: lo que necesita el usuario cabe en `/do-plan-aplicar`.
- **Lo interno en el `AGENTS.md` de cada carpeta**: peor resultado en el experimento.
- **«El día a día» y la imagen del ciclo de un issue**: el usuario no los quiere en el README.
- **Los 9 pasos para pasar un clon antiguo a la estructura nueva**: un clon normal sigue funcionando.
- **Tabla de opciones del instalador en el README**: sobra para quien contesta las preguntas.
- **Solo los PNG, sin script**: habría que rehacerlos a mano con cada cambio del instalador.
- **Decir en el README que se lance el instalador en cada worktree**: se arregla en el skill.
- **Avisos de seguridad de agent-cloud y agent-sandbox en el README**: se propuso y quedó solo la preparación.

## Fuera de alcance

- Cambiar el instalador, también que proponga `gitlab` cuando no hay `origin`.
- Lo pendiente en `dudas.md`.
- Que `/do-programar` use las recetas de `just`.
- Cambiar la app human-markdown.
