---
description: El banco de pruebas de los skills del Brain (el tag skills) - qué es, qué casos tiene, qué comprueba de cada sesión de agente y dónde está cómo se lanza y se monta cada caso.
---

# Banco de pruebas de los skills del Brain

Índice del tema:

- [banco-de-skills.md](banco-de-skills.md): cómo se lanza el banco (`SF_SKILLS=1`, `SF_SKILLS_REPO`,
  `-timeout`), qué necesita y qué crea, qué comprueba cada tipo de caso (`checkWorktree`,
  `checkMerged`, `checkOptions`, `checkCommands`, `checkAnswerOutput`, `checkSkills`) y cómo se montan
  los casos con orden, de fase, de fusionar y de `respuestas-*`.
- [ADR.md](ADR.md): las decisiones del banco (un `bare` y un worktree por caso, `runAgent` y las
  comprobaciones de la vuelta, `sin_do_proyecto`, `checkSkills`, la `base` de los casos de fase y el
  caso de fusionar).

## Qué es

El banco lanza los skills y los agentes del Brain en una VM de `agent-sandbox` de verdad, sobre el
worktree de un issue de un clon de prueba-bucle-ralph, con `git-manager.sh` de verdad, y comprueba lo
que devuelve cada sesión. Está en
[`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go) con el tag de
compilación `skills`, y solo corre con `SF_SKILLS=1`, así que `go test ./...` y `golangci-lint run`
no lo ven.

Cada caso es una carpeta de
[`testdata/skills/`](/software-factory/engine/internal/factory/testdata/skills/) con su
`caso.json` y, si lanza un agente, su `entrada.json`. Cada carpeta es un subtest con su nombre, así
que se lanza uno solo con `-run Skills/<carpeta>`. Los casos de agente son de cuatro familias:
`decidir-*` (`decidir-fase`), `fase-*` (las fases), `fusionar-*` y `respuestas-*` (la vuelta de
respuesta). Los que llevan `orden` (`do-software-factory-build-compilar` y `planes-desfasados`) no
lanzan Claude; los demás son sesiones de agente de verdad y gastan cuota.

## Cómo se reparte

La página [banco-de-skills.md](banco-de-skills.md) lo cuenta todo junto: primero cómo se lanza y qué
necesita, después qué comprueba el banco de cada sesión y, al final, cómo se monta cada familia de
casos.
