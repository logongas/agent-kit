# Software Factory

Engine en Go de la Software Factory: lleva los issues de un repositorio de GitHub por las fases de
un Brain, con un agente de Claude Code dentro de un sandbox de sbx por issue. Los Brains van
embebidos en el binario (`brain/<tipo>/`). Qué hace y cómo está construido:
[especificación](../agents_plans/2026-12-03-software-factory-go/especificacion.md) y
[arquitectura](../agents_plans/2026-12-03-software-factory-go/arquitectura.md).

## Compilar

```bash
go build ./engine/cmd/software-factory
```

## Probar

```bash
go test ./...
golangci-lint run
```

`golangci-lint` es la v2 y comprueba también el formato (`gofumpt` y `goimports`).

## Glosario

Los identificadores del código van en inglés; los textos, el log y los comentarios, en español.

| Código | Español |
| --- | --- |
| Round | ronda |
| Turn | vuelta |
| Phase | fase |
| Column | columna |
| SafetyNet | red de seguridad |
| Doubt | duda |
| Answer | respuesta |
| Board | tablero |
