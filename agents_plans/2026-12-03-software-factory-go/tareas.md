---
type: plan
title: Tareas para construir la Software Factory en Go
description: Lista de 40 tareas autocontenidas, de las piezas de más bajo nivel al bucle completo, los skills del Brain y la prueba de punta a punta, cada una con su prueba de que está hecha.
sources:
  - resource: diseno.md
  - resource: especificacion.md
---

# Tareas para construir la Software Factory en Go

Lista de tareas para implementar lo que describen `especificacion.md` y `diseno.md`, de abajo arriba. Cada tarea está en `tareas/taskNN.md` y se marca aquí al terminarla.

## Intención

La de `especificacion.md` y `diseno.md`: portar la fábrica de bash a un Engine en Go con un Brain embebido.

Lo propio de esta fase es partir ese trabajo en tareas que:

- **se puedan hacer una a una en sesiones distintas**, leyendo solo la tarea y las secciones de los planes que cita;
- **construyan la aplicación de abajo arriba**: primero los paquetes sin dependencias (`config`, `proc`, `agent`...), después los bordes (`git`, `github`, `sandbox`), después el bucle (`factory`) paso a paso y, al final, los skills del Brain y la prueba real;
- **dejen siempre el proyecto en verde** (`go test ./...` y `golangci-lint run`) y con un commit, para que cada tarea sea un punto estable al que volver;
- **digan cómo se comprueba que están hechas**: órdenes, criterios con casilla y, cuando hace falta, comprobaciones a mano contra sbx, Claude o GitHub.

## Contexto

- El código va en `/home/logongas/Documentos/desarrollo/agent-kit/software-factory/`, que hoy está vacía.
- En la máquina hay, tras `source ~/.profile`, Go 1.27.4, golangci-lint 2.15.0, git 2.43.0, sbx v0.55.0, Docker y `/dev/kvm`. Go y golangci-lint **no** están en el `PATH` sin cargar `~/.profile`.
- Versión en bash de referencia: `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/`, con `factory/` y `.claude/skills/do-factory-*`. Un análisis de sus skills (subagente, solo lectura) encontró esto:
  - Los 10 skills suman 784 líneas y cada uno es solo un `SKILL.md`.
  - Lo que desaparece está concentrado en el bloque «Al terminar» (commit + `git push` + `issue_manager.sh comentar`), en el «Al empezar, leer» de `contrato.md` y en `agents.config.js`. Las líneas exactas están en las tareas 35-37.
  - Ningún skill usa `k-wiki-read` ni `k-wiki-update`: leen `agents_wiki/wiki-read.md` y `wiki-update.md` del proyecto. Las órdenes de compilar y probar salen de la wiki.
  - Hay telemetría real en `agents_plans/*/telemetria.jsonl` y `.factory/issue-*/telemetria.jsonl`. `factory/telemetria.sh N` genera el bloque de «Cerrado» (golden de la tarea 11).
  - `planes-desfasados.sh` solo usa bash, git y awk.
  - `.github/ISSUE_TEMPLATE/fabrica.yml` existe.
- El orden sigue la sección 15 de `diseno.md`, con los pasos grandes partidos.

## Cuerpo

### Cómo se trabaja una tarea

1. Abrir una sesión nueva y `source ~/.profile`.
2. Leer `tareas/taskNN.md` y las secciones de `especificacion.md` y `diseno.md` que cita en «Referencias».
3. Hacer lo de «Qué hay que hacer», sin entrar en «Fuera de esta tarea».
4. Pasar todo lo de «Cómo se prueba que está hecha». Si hay una sección «Resultado», rellenarla.
5. `go test ./...` y `golangci-lint run` en verde, `/do-git-commit` y marcar la casilla aquí.

Cada tarea depende solo de las anteriores (lo dice en «Depende de»).

### Tareas

**Preparación**

- [✓] [00 · Comprobar el entorno](tareas/task00.md)
- [✓] [01 · Esqueleto del módulo](tareas/task01.md)

**Piezas base y dominio**

- [✓] [02 · Paquete config](tareas/task02.md)
- [✓] [03 · Paquete logging](tareas/task03.md)
- [✓] [04 · Paquete proc](tareas/task04.md)
- [✓] [05 · Paquete lock](tareas/task05.md)
- [✓] [06 · Paquete agent (contrato)](tareas/task06.md)
- [✓] [07 · Paquete agent (salida de Claude Code)](tareas/task07.md)
- [✓] [08 · Paquete brain (carga y validación) y skills de partida](tareas/task08.md)
- [✓] [09 · Paquete brain (tar y plantilla)](tareas/task09.md)
- [✓] [10 · Paquete telemetry (líneas y cuentas)](tareas/task10.md)
- [✓] [11 · Paquete telemetry (bloque de «Cerrado»)](tareas/task11.md)
- [✓] [12 · Paquete comment (marcas)](tareas/task12.md)
- [✓] [13 · Paquete comment (plantillas y textos)](tareas/task13.md)

**Bordes: git, GitHub y sandboxes**

- [✓] [14 · Paquete git (clon y lectura)](tareas/task14.md)
- [✓] [15 · Paquete git (merge, squash, push y sandbox)](tareas/task15.md)
- [✓] [16 · Paquete github (cliente y cupo)](tareas/task16.md)
- [✓] [17 · Paquete github (REST)](tareas/task17.md)
- [✓] [18 · Paquete github (GraphQL)](tareas/task18.md)
- [✓] [19 · Paquete github (EnsureBoard) y prueba real](tareas/task19.md)
- [✓] [20 · Paquete sandbox (nombres, ejecución y borrado)](tareas/task20.md)
- [✓] [21 · Paquete sandbox (preparar, copiar y git dentro)](tareas/task21.md)
- [✓] [22 · Paquete sandbox (daemon, secretos y plantilla)](tareas/task22.md)

**El bucle (`factory`)**

- [✓] [23 · factory: fakes, tablero y elegir](tareas/task23.md)
- [✓] [24 · factory.Start y cableado de main](tareas/task24.md)
- [✓] [25 · Bucle Run, esperas y pasos 1-5 de la vuelta](tareas/task25.md)
- [✓] [26 · runAgent y land](tareas/task26.md)
- [✓] [27 · work (vuelta normal sin conflictos)](tareas/task27.md)
- [✓] [28 · Traer la rama de desarrollo y fusionar](tareas/task28.md)
- [✓] [29 · Terminado, red de seguridad y ronda cerrar](tareas/task29.md)
- [✓] [30 · Vuelta de respuesta (dudas y cerrar)](tareas/task30.md)
- [✓] [31 · Cierre y descarte](tareas/task31.md)
- [✓] [32 · Conflicto respondido, tope y fallos](tareas/task32.md)
- [✓] [33 · Parada por señal y limpieza](tareas/task33.md)

**Brain `java-angular`**

- [✓] [34 · Skill común, planes desfasados, `do-proyecto` de ejemplo y banco de pruebas de skills](tareas/task34.md)
- [✓] [35 · siguiente-fase y decidir](tareas/task35.md)
- [✓] [36 · Los cuatro skills de fase](tareas/task36.md)
- [✓] [37 · fusionar, dudas y cerrar](tareas/task37.md)

**Cierre**

- [✓] [38 · Documentación para el proyecto y README del Engine](tareas/task38.md)
- [✓] [39 · Prueba de punta a punta en prueba-bucle-ralph](tareas/task39.md)

### Puntos «a comprobar al implementar» y dónde se comprueban

| Punto | Tarea |
| --- | --- |
| Campo de la salida estructurada (`structured_output`) y forma de la cuota agotada | 07 (comprobado: ver su «Resultado») |
| go-github: `issue_dependencies_summary` y el issue status por REST | 17 |
| githubv4: tipos de entrada declarados fuera (`SetIssueStatusInput`) | 18 |
| Tablero y GitHub con repositorios y proyectos de organización | 19 (si no se puede, queda en 39) |
| Límite de longitud de los nombres de sbx | 20 |
| Denegar GitHub por sandbox sobre un `allow **` | 21 |
| Cómo se lee la edad de la plantilla en sbx; `--json-schema` en la plantilla | 22 |

## Decisiones

Tomadas por el usuario en esta sesión:

1. **Ficheros**: este plan es `tareas.md` y cada tarea es un anexo `tareas/taskNN.md` (`type: tecnico`).
2. **Autocontenidas = lo necesario + enlaces**: cada tarea copia lo imprescindible para hacerla (firmas, reglas, casos de prueba) y enlaza las secciones exactas de `especificacion.md` y `diseno.md` para el detalle.
3. **Troceado fino**: 40 tareas (00-39), partiendo los pasos grandes de la sección 15 de la arquitectura (`git`, `github`, `sandbox` y `factory` en varias).
4. **Alcance**: además del Engine, entran comprobar el entorno, adaptar los skills del Brain, la documentación para el proyecto y el README, y la prueba de punta a punta.
5. **Entorno**: no se instala nada; Go y golangci-lint están ya y se cargan con `~/.profile`. La tarea 00 solo comprueba.
6. **Repositorio de pruebas**: `logongas/prueba-bucle-ralph` para las pruebas contra GitHub y el e2e.
7. **Orden del Brain**: los skills se adaptan después del Engine y antes del e2e.
8. **Skills de partida**: en la tarea 08 se copian los de bash tal cual (sin `do-factory-conflictos`). Las tareas 34-37 los adaptan, para que el diff muestre qué cambia.
9. **Wiki en los skills**: los skills adaptados pasan a usar `k-wiki` (copiado en el Brain), en vez de las páginas `wiki-read.md` y `wiki-update.md` del proyecto. *Cambiado en la tarea 38 por decisión de la persona*: antes eran dos skills, `k-wiki-read` y `k-wiki-update`.
10. **Prueba de un skill**: revisión (un `grep` de lo que desaparece) y una sesión real en sandbox, con una prueba Go `//go:build skills` (`SF_IT_SBX=1`) que usa `runAgent` con una `entrada.json` de `testdata` y valida la salida con `agent.Decode`. Se monta en la tarea 34, junto con el `do-proyecto` de ejemplo, que el banco copia al clon de prueba: así las tareas 35-37 no dependen de la 38 ni de la 39.
11. **Un commit por tarea**, con `/do-git-commit`, y la casilla marcada aquí.
12. **Formato de cada tarea**: cabecera YAML, Objetivo, Depende de, Qué hay que hacer, Fuera de esta tarea, Cómo se prueba que está hecha (órdenes, criterios con casilla y comprobaciones a mano), Referencias y Al terminar. «Resultado» solo en las que tienen algo que comprobar a mano.

13. **`--run-once` no espera**: si al arrancar no cuadra una comprobación que espera (o el tablero es ambiguo), si en la vuelta falta `do-proyecto` en la rama de desarrollo, si una operación falla por infraestructura o si se acaba la cuota de Claude, lo escribe en el log y devuelve `errWouldWait` (o `errQuota`). `Run` llama entonces a `abandon`, como con cualquier error de `turn` (diseno §8): deshace lo que la vuelta tenga a medias como en una parada y, si la vuelta tenía su línea `iniciada` sin final, escribe `cortada`, que no cuenta en ningún issue. `main` sale con 1. `--run-once` es para pruebas y para lanzarlo a mano; esperar lo dejaría colgado (tareas 24, 25 y 33).
14. **El tablero de bash de prueba-bucle-ralph se adopta**: `EnsureBoard` lo usa y lo completa, y antes de lanzarlo se le enseña a la persona qué cambia (tarea 19).
15. **Textos de los comentarios revisados**: valen los de diseno §12, salvo «Cómo responder», que va en pasos numerados como párrafo aparte justo después de la mención, en las rondas dudas, tope, cerrar, fallos y `conflictos` (esta tiene casillas desde la segunda revisión; tarea 13, punto 7).

16. **Una interfaz por paquete, en el paquete que la implementa** (tomada al preparar la implementación; cambia la decisión 7 de `diseno.md`): cada paquete con comportamiento (`proc`, `lock`, `brain`, `telemetry`, `comment`, `git`, `github`, `sandbox`, `factory`) define su interfaz en `<paquete>.go`, un fichero que solo tiene la interfaz, para que un humano revise qué ofrece el paquete sin leer la implementación. La implementación es un tipo sin exportar y los constructores devuelven la interfaz. Las instancias se crean **a mano en `main`**, sin contenedor de inyección. Se quita el linter `ireturn` y `interfacebloat` sube a 25 en `git`, `github`, `sandbox` y `comment`. Cambia las tareas 01, 04, 05, 08-10, 13-25 (diseno principio 1 y 9, §5 y decisión 7).

Ninguna es candidata a ADR: solo valen para este plan. La 13 completa la especificación (§2.1); queda en el README del Engine (tarea 38).

## Documentación

`agent-kit` tiene wiki en `/agents_wiki/` (campo `wiki` de `agents.config.json`); lo de la Software Factory va en `/agents_wiki/software-factory/` y sus decisiones en `/agents_wiki/software-factory/ADR.md`. Este plan no escribe nada en ella: la wiki se va rellenando al hacer cada tarea, con lo que no se vea en el código y las decisiones que no estén ya en los planes (ver `orquestador.md`).

## Dudas pendientes

- Ninguna decisión. Quedan los puntos «a comprobar al implementar» de la tabla de arriba.

### Discrepancias con los planes anteriores

1. **`k-wiki-*` en los skills** (afecta a `especificacion.md` §4.1 y decisión 28, que dicen «si sus skills lo usan»): hoy no los usa ninguno, pero con la decisión 9 de este plan los skills adaptados pasan a usarlos. Así la copia de la arquitectura (decisión 2) tiene sentido.

La del cerrojo del repositorio (extensión `.lock`) ya no existe: los dos planes usan `/run/lock/software-factory-<dueño>-<repo>-<hash>.lock`.

## Descartado

- **Una tarea por paso de la sección 15 de la arquitectura (19 tareas)**: algunos pasos (`github`, `sandbox`, `factory.work`) no caben en una sesión ni se prueban de una vez.
- **Juntar tareas para bajar a unas 30** (proc+lock, git I+II, sandbox I+II, Brain en dos): las tareas serían más grandes y menos verificables.
- **Copiar en cada tarea todo lo que necesita de los planes**: tareas muy largas que repiten texto y se desfasan.
- **Solo enlaces en las tareas**: obligaría a leer los planes enteros para cada tarea.
- **`SKILL.md` vacíos de relleno en la tarea 08**: el diff de la adaptación no enseñaría qué cambia respecto a hoy.
- **Que los skills sigan leyendo `wiki-read.md` / `wiki-update.md` del proyecto**: ataría el Brain a páginas concretas de cada proyecto y dejaría sin uso la copia de `k-wiki-*`.
- **Probar los skills solo con revisión o con órdenes `sbx` a mano**: no se repite igual cada vez.
- **Adaptar los skills justo después de los esquemas**: el Engine se prueba con fakes y no los necesita antes.
- **Un repositorio de pruebas nuevo**: prueba-bucle-ralph ya es Java + Angular y el ejemplo de la especificación.

## Fuera de alcance

- Lo que ya está fuera de alcance en `especificacion.md` y `diseno.md`: systemd, subcomandos, autoactualización, `factory-logs`, varias máquinas, parada remota, «mejor de n», paralelismo dentro de un Engine, agentes que crean issues, mejoras de `prd2.md` no decididas, y empaquetar y publicar el binario.
- Quitar la versión en bash (`factory/` y los skills `do-factory-*`) de prueba-bucle-ralph.
- Instalar o actualizar herramientas en la máquina.
