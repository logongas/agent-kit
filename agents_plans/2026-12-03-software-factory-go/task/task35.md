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

- [ ] El `grep` no encuentra nada, salvo la mención al skill `do-factory-planes-desfasados`.
- [ ] Los tres casos pasan en sesión real: la salida pasa `agent.Decode` y la fase es la esperada.
- [ ] El caso Humano solo toca `dudas.md`, con `forbidden` vacío, y deja el sandbox en `issue-N` sin operaciones a medias (`GitState`).
- [ ] Revisión: las reglas de decisión son las de hoy, y el diff contra la copia de la tarea 08 solo cambia entrada, salida y referencias.

## Referencias

- `../especificacion.md` §4.3 (`decidir-fase`), §4.5 (también los esquemas en `~/factory/esquemas/`), §4.6, §4.7.
- `../arquitectura.md` §3.6 (`PhaseDecision`, `Doubt`, esquema de `decidir-fase`).
- Versión en bash: `.claude/skills/do-factory-siguiente-fase/SKILL.md` (líneas citadas arriba).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
