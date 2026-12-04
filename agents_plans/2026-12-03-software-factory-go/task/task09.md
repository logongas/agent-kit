---
type: tecnico
title: Tarea 09 · Paquete brain (tar y plantilla)
description: WriteHomeTar con skills, agentes y ficheros extra con permisos correctos, y Template con el hash corto del contexto de plantilla/.
---

# Tarea 09 · Paquete `brain`: tar para el sandbox y hash de la plantilla

## Objetivo

Empaquetar lo que se copia al home del sandbox antes de cada sesión, y calcular la etiqueta de la plantilla a partir de su contexto de construcción.

## Depende de

Tarea 08.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `WriteHomeTar` y `Template` se añaden también a la interfaz `Brain` de `brain.go` (tarea 08).

En `engine/internal/brain/` (arquitectura §3.5):

```go
func (b *brain) WriteHomeTar(w io.Writer, extra map[string][]byte) error
func (b *brain) Template() (fs.FS, string, error) // contexto de plantilla/ y hash corto (12 hex)
```

- **`WriteHomeTar`**:
  - escribe un tar con `.claude/skills/<skill>/...` (todo `skills/`), `.claude/agents/...` (todo `agents/`, si existe) y cada entrada de `extra` con su ruta;
  - `extra` lo prepara `factory` (tarea 26): `factory/entrada.json` y `factory/esquemas/<tipo>.v1.json` de **todos** los tipos de agente, sacados de `agent.Schema` (el de `decidir-fase` ya con las fases). Así los esquemas llegan al sandbox en `~/factory/esquemas/`, junto a la entrada (especificación §4.5, §8.3; arquitectura decisión 29). `WriteHomeTar` no sabe qué son: solo los escribe;
  - rutas relativas al home, con las carpetas incluidas;
  - permisos: 0755 a los `.sh` (embed los da como 0444) y a las carpetas, y 0644 al resto;
  - orden determinista (alfabético) para que dos tar iguales den los mismos bytes, con la fecha fija o la de cero.
- **`Template`**:
  - devuelve `fs.Sub(fsys, "plantilla")` y el hash;
  - el hash es SHA-256 de las rutas y contenidos de `plantilla/` en orden;
  - los 12 primeros hexadecimales dan la etiqueta `software-factory-<brain>:<hash>`, que construye quien llama;
  - solo entra `plantilla/` (decisión 12): cambiar un skill no cambia el hash.

## Fuera de esta tarea

- Copiar el tar al sandbox (tarea 21) y construir la imagen (tarea 22).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/brain/...
golangci-lint run
```

- [x] `WriteHomeTar` y `Template` están en la interfaz `Brain`.
- [x] El tar del Brain embebido contiene `.claude/skills/do-factory-siguiente-fase/SKILL.md` y los `k-wiki-*`, y los extra en su ruta (`factory/entrada.json` y `factory/esquemas/decidir-fase.v1.json`, con las carpetas `factory/` y `factory/esquemas/`).
- [x] Un `.sh` sale con 0755 y un `.md` con 0644 (con `fstest.MapFS` y leyendo el tar con `archive/tar`).
- [x] Dos llamadas dan bytes idénticos.
- [x] El hash no cambia al tocar un skill y cambia al tocar `plantilla/Dockerfile` o añadir un fichero en `plantilla/`.
- [x] El hash tiene 12 caracteres hexadecimales.

## Referencias

- `../arquitectura.md` §3.5, §3.6 («Esquemas»), decisiones 12 y 29.
- `../especificacion.md` §4.5, §8.3, §8.9.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
