---
description: Qué hay en protocolos/config (Config y Load, y Slug y Sanitize, el nombre del cerrojo y el slug del que sale el prefijo de los sandboxes), de qué paquetes son sus tipos (Secret, Repo, Author) y cómo se comporta encoding/json (v1) al leer el JSON de una factoría (claves sin mayúsculas, claves repetidas, errores con structs anónimos) y por qué los structs anidados del JSON son tipos con nombre.
---

# Configuración de una factoría

Qué campos tiene el JSON y cómo se valida está en
[`config.go`](/software-factory/engine/internal/protocolos/config/config.go). Aquí va lo que no se ve
ahí. Los tipos genéricos de `Config` no son de este paquete: el token (`secret.Secret`) es de
`primitivas/secret` (ver [secret](/agents_wiki/software-factory/primitivas/secret/secret.md)),
`Repo` (`Owner`, `Name` y `URL`, sin `Slug`) es de
`integraciones/github` y `Author` (con las etiquetas `nombre` y `correo`) es de `integraciones/git`. Por
eso `config` importa esos tres paquetes, solo por sus tipos (no lanza órdenes ni importa `sbx` ni managers: es
la excepción de la regla `config` de depguard, ver [capas](../../comun/arquitectura.md)).

## `Slug` y `Sanitize`

[`slug.go`](/software-factory/engine/internal/protocolos/config/slug.go) tiene `Slug(repo
github.Repo)`, que da `<dueño>-<repo>-<hash>`: el nombre del cerrojo de la factoría (lo construye
`main`) y la base del prefijo de sus sandboxes (`sandboxes.Prefix(config.Slug(repo))`). Va aquí, y no en `github.Repo`,
porque es cosa de la SF. Lleva siempre `SlugHashLen` (6) hexadecimales del SHA-256 de `dueño/repo`
en minúsculas, porque al sanear dos repositorios distintos pueden dar el mismo nombre (`a-b/c` y
`a/b-c`) y GitHub no distingue mayúsculas. `Sanitize` deja solo `[a-z0-9-]`, lo que vale a la vez en
un nombre de sandbox de sbx y de cerrojo: la usan también los nombres de verificación de
`managers/sandboxes`, así que no hay otra copia de la regla.

## `encoding/json` (v1) al leer el JSON

- Las claves casan sin mirar mayúsculas: `"Token"` se lee como `token`.
- Una clave repetida no es error, ni con `DisallowUnknownFields`: gana la última.
- Los errores de `encoding/json` (Go 1.27) no llevan valores, solo el tipo, el campo o el carácter
  que falla (lo que eso supone para el token, en
  [secret](/agents_wiki/software-factory/primitivas/secret/secret.md)).
- Si un campo es de un struct anónimo, el error de un valor mal puesto saca el tipo entero con sus
  etiquetas. Por eso los structs anidados del JSON (`git.Author`) son tipos con nombre y con sus
  etiquetas JSON.
