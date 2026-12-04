---
type: tecnico
title: Tarea 11 · Paquete telemetry (bloque de «Cerrado»)
description: ClosedBlock con las tres tablas, la nota, el JSON plegado y el límite de 60 000 bytes, comprobado con golden files generados por telemetria.sh.
---

# Tarea 11 · Paquete `telemetry`: bloque de «Cerrado»

## Objetivo

Generar el bloque de telemetría del comentario `### Cerrado` (y de `### Cerrado sin fusionar`) **idéntico** al de la versión en bash para las mismas líneas. Solo hay dos diferencias: las líneas nuevas de vuelta no cuentan como sesión, y aparece el resultado `sin esquema`.

## Depende de

Tarea 10.

## Qué hay que hacer

1. Leer el formato en `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/formatos.md:346-400` y el programa jq de `factory/telemetria.sh:44-149`, que es la referencia exacta:
   - marca `<!-- factory:telemetria -->`;
   - `#### Telemetría por sesión` (12 columnas, orden por `inicio_ms`, fila `**Total**`);
   - `#### Telemetría por fase` (7 columnas, fases en orden de primera aparición);
   - `#### Telemetría por modelo` (7 columnas, de más a menos coste, «Sin modelo» al final);
   - la nota del coste estimado;
   - `<details><summary>Los datos en JSON</summary>` con el JSON en una línea, con las claves en el orden de jq y los costes a 6 decimales;
   - formatos: miles con espacio, `0,18 $`, `1 min 05 s`, `DD-MM HH:MM`, modelo sin `claude-`, sufijos de error, redes `dentro_de_sesion`;
   - límite de 60 000 bytes: JSON con `sesiones:null` y `sesiones_en`, y después recorte de las primeras filas de la tabla por sesión con «… N sesiones anteriores»;
   - sin líneas: `_(No hay telemetría de este issue.)_`.
2. Código:
   ```go
   func ClosedBlock(lines []Line, folder string) string
   ```
   - Las líneas `sesion: "vuelta"` (`iniciada` y finales) se excluyen de las tres tablas y del JSON de sesiones.
3. **Golden files**:
   - generar con la versión en bash la salida de `factory/telemetria.sh N` para varios issues reales con `.factory/issue-N/telemetria.jsonl` en prueba-bucle-ralph;
   - se lanza desde `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph`, solo lee;
   - candidatos: issue 22 (40 líneas), 15 (30), 21 (1, caso mínimo) y uno con red de seguridad;
   - copiar el jsonl y el `.golden` a `testdata/`;
   - flag `-update` para regenerar los goldens propios. Los de bash no se regeneran.
4. Casos propios con golden (sin equivalente en bash): líneas `vuelta` mezcladas (con `tipo` `normal` y `respuesta`, y `resultado` `iniciada`, `bien`, `fallo` con `motivo`, `cuota` y `cortada`, más una `iniciada` sin final), `sin esquema`, sin líneas y un jsonl sintético grande que pase de 60 000 bytes.

## Fuera de esta tarea

- Publicar el bloque (tareas 31 y 32).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/telemetry/...
golangci-lint run
```

- [x] Para cada issue real, `ClosedBlock` da **byte a byte** la salida de `telemetria.sh` (golden de bash).
- [x] Con líneas `vuelta` añadidas al jsonl, las tablas son las mismas que sin ellas.
- [x] El caso grande no pasa de 60 000 bytes, lleva `sesiones_en` con la carpeta y la fila «… N sesiones anteriores».
- [x] Sin líneas, sale la marca y `_(No hay telemetría de este issue.)_`.

## Referencias

- `../especificacion.md` §9.3, §9.4, §6.5 (qué líneas lleva el bloque del cierre).
- `../arquitectura.md` §3.7.
- Versión en bash: `factory/formatos.md` «El bloque de "Cerrado"», `factory/telemetria.sh`.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
