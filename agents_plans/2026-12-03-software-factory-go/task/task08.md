---
type: tecnico
title: Tarea 08 · Paquete brain (carga y validación) y skills de partida
description: Copiar al Brain los skills de la versión en bash y k-wiki-*, y Load, validación, Slug, Agent e IsPhase sobre un fs.FS.
---

# Tarea 08 · Paquete `brain`: carga, validación y skills de partida

## Objetivo

Cargar y validar un Brain desde un `fs.FS`, sea el embebido o uno local con `--brain`. El Brain `java-angular` queda completo **con los skills de hoy sin adaptar**, para que se pueda cargar y probar. Las tareas 34-37 los adaptan.

## Depende de

Tareas 01 y 06 (usa `agent.Kind`).

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Brain` en `brain.go`, implementada por `brain`; `Load` devuelve `Brain`. Los datos se leen con métodos (`Name()`, `Phases()`, `VerifyTimeout()`), no con campos.

1. **Skills de partida** en `brain/java-angular/skills/`. Se copian **tal cual** de `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/.claude/skills/`:
   - `do-factory-siguiente-fase`, `do-factory-decidir`, `do-factory-fase-planeando`, `do-factory-fase-implementando`, `do-factory-fase-creando-tests`, `do-factory-fase-depurando`, `do-factory-fusionar`, `do-factory-dudas` y `do-factory-cerrar`;
   - `do-factory-conflictos` **no** se copia, porque desaparece (especificación decisión 12);
   - el commit tiene que dejar claro que son copias sin adaptar, para que el diff de las tareas 34-37 enseñe qué cambia.
2. **`k-wiki-read` y `k-wiki-update`**: copia de `agent-kit/skills/global/k-wiki-read/` y `k-wiki-update/` en `brain/java-angular/skills/` (arquitectura decisión 2).
3. Carpeta `brain/java-angular/agents/`: vacía de momento. Si go:embed no acepta carpetas vacías, la carga la trata como opcional.
4. **Código** en `engine/internal/brain/` (arquitectura §3.5):
   ```go
   // brain.go: solo la interfaz (la tarea 09 añade WriteHomeTar y Template).
   type Brain interface {
       Name() string
       Phases() []string
       VerifyTimeout() time.Duration
       Agent(kind agent.Kind, phase string) Spec
       IsPhase(name string) bool
   }
   type brain struct { name string; phases []string; agents map[agent.Kind]Spec; verifyTimeout time.Duration; fsys fs.FS }
   type Spec struct { Skill, Model string; Timeout time.Duration }
   func Load(fsys fs.FS) (Brain, error)
   func (b *brain) Agent(kind agent.Kind, phase string) Spec // resuelve {fase} con Slug
   func (b *brain) IsPhase(name string) bool
   func Slug(s string) string // sin acentos, minúsculas, guiones (golang.org/x/text/unicode/norm)
   ```
   `Slug` descompone y quita las marcas, así que la ñ pasa a n. Sirve para el skill de cada fase y para la carpeta del issue (`carpeta_issue`, especificación §4.5).
   `Load` valida, y un error dice qué falla:
   - hay fases y no se repiten;
   - ninguna fase usa un nombre reservado: Backlog, Pendiente, Humano, Respondido, Hecho, Terminado, Error y Fusionando;
   - están los cinco tipos de agente, con `skill`, `modelo` y `timeout_s` > 0, y `verificar_timeout_s` > 0;
   - cada skill existe en `skills/<skill>/SKILL.md`, comprobando todas las fases cuando el skill lleva `{fase}`;
   - existe `plantilla/Dockerfile` (la carpeta `plantilla/` es el contexto de construcción, especificación §4.1).
5. Hay que hacer `fs.Sub(softwarefactory.Brains, "brain/java-angular")` en la prueba del Brain embebido. La prueba vive en el paquete `brain` e importa el módulo raíz: hay que comprobar que no hace ciclo (`brain` no lo importa en código, solo en `_test.go`).

## Fuera de esta tarea

- `WriteHomeTar` y `Template` (tarea 09).
- Adaptar los skills (tareas 34-37).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/brain/...
golangci-lint run
```

- [x] `brain.go` solo tiene `Brain`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [x] `Load` sobre `fstest.MapFS`, con una tabla de casos inválidos: sin fases, fase repetida, fase reservada, falta un agente, `timeout_s` 0, skill que no existe (también uno con `{fase}` al que le falta una fase) y sin Dockerfile.
- [x] `Slug`: «Creando tests» → `creando-tests`, «Planeando» → `planeando`, «Añadir ArchUnit» → `anadir-archunit` (ñ → n), acentos fuera, espacios repetidos → un guion.
- [x] `Agent(Phase, "Creando tests").Skill` = `do-factory-fase-creando-tests`.
- [x] **El Brain embebido real** (`java-angular`) se carga sin errores.
- [x] **Prueba de copia de `k-wiki-*`**: compara `brain/java-angular/skills/k-wiki-*` con `../skills/global/k-wiki-*` (ruta relativa al módulo) y falla si difieren. Se salta con `t.Skip` si los originales no están.

## Referencias

- `../arquitectura.md` §2 (árbol del Brain), §3.5, decisiones 1 y 2.
- `../especificacion.md` §4.1, §4.2, §4.5 (`carpeta_issue`).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
