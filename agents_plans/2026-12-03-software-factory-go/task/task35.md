---
type: tecnico
title: Tarea 35 · Brain - siguiente-fase y decidir
description: Adaptar do-factory-siguiente-fase al agente decidir-fase (entrada.json, salida tipada con dudas, solo dudas.md) y revisar do-factory-decidir, probado con sesiones reales.
---

# Tarea 35 · Brain: `do-factory-siguiente-fase` y `do-factory-decidir`

## Objetivo

Que el agente `decidir-fase` funcione con el contrato nuevo:

- lee el issue y los informes de `entrada.json`;
- decide con las reglas de hoy;
- devuelve `{version, fase, motivo, dudas}`;
- solo escribe `dudas.md`.

## Depende de

Tarea 34.

## Qué hay que hacer

1. **`brain/java-angular/skills/do-factory-siguiente-fase/SKILL.md`** (hoy 83 líneas). Cambios:
   - **Entrada** desde `~/factory/entrada.json`:
     - issue, comentarios de la fábrica (informes de vuelta, `### Fase`, `### Verificación`, rondas);
     - `estado`, `fases`, `carpeta_issue`, `rama`, `rama_issue`;
     - fuera `issue_manager.sh leer/comentarios` (L21, L29, L56) y `agents.config.js` `factory.fases` (L27, L35).
   - **Planes desfasados** con el skill `do-factory-planes-desfasados` (antes `factory/planes-desfasados.sh`, L21, L31, L42).
   - Reglas de decisión (L36-45), **las mismas**. Se repasan las que leen los comentarios:
     - el «último `### Informe de vuelta`» sale de `comentarios`;
     - los commits sin informe tras una vuelta fallida se vuelven a comprobar;
     - un merge de la rama de desarrollo o commits sin prefijo de la persona → Depurando;
     - `### Verificación` con «falla» → Depurando.
   - El refutador del caso Terminado (L51-57) lee de la entrada, no con `issue_manager.sh`.
   - Caso Humano (L61-70):
     - escribe `<carpeta_issue>/dudas.md` y hace commit `[Humano] <motivo>`, como hoy, **sin push**;
     - devuelve en `dudas` las dudas abiertas, con los campos del esquema (`id`, `pregunta`, `contexto`, `opciones` con `texto` y `recomendada`, `respuesta_recomendada`, `descartado`, `abierto`); con `Humano`, al menos una.
   - **Salida**: el resultado del esquema `decidir-fase.v1` (en `~/factory/esquemas/decidir-fase.v1.json`, con las fases del Brain) como salida estructurada (`structured_output`), sin las líneas `MOTIVO:` / `FASE:` (L74-82). `motivo` en una sola línea (el Engine lo exige).
   - Lo único que puede escribir es `<carpeta_issue>/dudas.md`, porque el Engine lo comprueba (especificación §4.7), y con commit: sus cambios sin commit se tiran después de la sesión.
   - Los comentarios de `entrada.json` son solo los de la fábrica: los de la persona no llegan, y sus cambios se ven como commits sin prefijo.
   - Fuera la lista cerrada de permisos: el agente corre con `--dangerously-skip-permissions` en el sandbox.
2. **`do-factory-decidir`**: no depende de nada de lo que desaparece. Se revisa que solo usa `Agent` con `model` explícito y que no menciona `issue_manager.sh` ni GitHub.
3. **Casos de `testdata/skills/`** para el banco de la tarea 34, sobre ramas o commits de prueba-bucle-ralph:
   - issue con planes sin hacer → una fase del Brain;
   - issue con un informe de Implementando que dice «queda nada» y tests sin probar → la fase que corresponda según las reglas (Creando tests o Depurando);
   - issue sin lista de planes → `Humano` con al menos una duda y un commit que solo toca `dudas.md`.

## Fuera de esta tarea

- Cambiar las reglas de decisión: solo se adapta la entrada y la salida.

## Cómo se prueba que está hecha

```bash
grep -nE 'issue_manager|gh |git push|agents\.config\.js|\.factory/|^FASE:|^MOTIVO:|planes-desfasados\.sh' brain/java-angular/skills/do-factory-siguiente-fase/SKILL.md brain/java-angular/skills/do-factory-decidir/SKILL.md
go test ./...
SF_IT_SBX=1 go test -tags skills -run 'Skills/decidir' ./engine/internal/factory/...
```

- [x] El `grep` no encuentra nada, salvo la mención al skill `do-factory-planes-desfasados`.
- [x] Los tres casos pasan en sesión real: la salida pasa `agent.Decode` y la fase es la esperada.
- [x] El caso Humano solo toca `dudas.md`, con `forbidden` vacío, y deja el sandbox en `issue-N` sin operaciones a medias (`GitState`).
- [x] Revisión: las reglas de decisión son las de hoy, y el diff contra la copia de la tarea 08 solo cambia entrada, salida y referencias.

## Cambios respecto al plan

- **Casos del banco** (de la tarea 34): cada caso es una carpeta `engine/internal/factory/testdata/skills/<caso>/` con `caso.json` (`base`: la rama o el commit de prueba-bucle-ralph del que sale `issue-N`; `resultado`: los campos que tiene que llevar la salida, con su valor; `commits`: el prefijo de los commits, al menos uno y todos con él, o vacío si no tiene que dejar ninguno) y `entrada.json` (la entrada de la sesión: de ella salen también el issue, la vuelta, la carpeta, la rama, la wiki, los planes y los comentarios de la fábrica). El banco comprueba además que la salida pasa `agent.Decode`, que no hay ficheros prohibidos y que el sandbox queda en `issue-N` sin nada a medias. El nombre de la carpeta es el del subtest: para que case con el `-run` de abajo, empieza por `decidir`.
- **Las órdenes del banco llevan `-timeout`** (de la tarea 34): `go test` corta a los 10 minutos y una sesión puede durar hasta su `timeout_s` de `brain.json`. Por ejemplo `SF_IT_SBX=1 SF_SKILLS_REPO=<copia local de prueba-bucle-ralph> go test -tags skills -timeout 3h -run 'Skills/decidir' ./engine/internal/factory/...`; sin `SF_SKILLS_REPO`, el banco clona prueba-bucle-ralph de GitHub. La plantilla real tiene que estar ya en sbx: el banco no la construye.
- **`sin_do_proyecto` en `caso.json`** (de esta tarea): el banco pone encima de la `base` un commit sin prefijo con el `do-proyecto` de ejemplo, y las reglas de `decidir-fase` leen un commit sin prefijo posterior al último informe como código de la persona sin compilar ni probar; con él, la fase esperada de un caso con historia dejaba de ser segura. Con `"sin_do_proyecto": true` el banco sube la `base` tal cual: en producción `do-proyecto` llega con la rama de desarrollo, no en un commit suelto. Lo lleva el caso `decidir-creando-tests`; los otros dos no lo necesitan (deciden antes las reglas 1 y 5).
- **Las opciones de las dudas, sin «Otra» ni «(recomendada)»** (de esta tarea): el Engine los pone al componer la ronda (`comment` `DoubtsRound`), así que en `dudas[].opciones` van solo las opciones reales, con `recomendada` en la recomendada. Lo dicen el skill, `formatos.md` y la `description` de `opciones` en `decidir-fase.v1.json`, y el banco lo comprueba en las salidas de `decidir-fase`.

## Referencias

- `../especificacion.md` §4.3 (`decidir-fase`), §4.5 (también los esquemas en `~/factory/esquemas/`), §4.6, §4.7.
- `../arquitectura.md` §3.6 (`PhaseDecision`, `Doubt`, esquema de `decidir-fase`).
- Versión en bash: `.claude/skills/do-factory-siguiente-fase/SKILL.md` (líneas citadas arriba).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
