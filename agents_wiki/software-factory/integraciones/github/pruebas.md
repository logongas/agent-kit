---
description: "Cómo se prueba el paquete github: httptest con newWithURLs, respuestas reales grabadas y saneadas en testdata, grabaciones GraphQL sin alias, comprobación de las peticiones, el dueño no ASCII y el token de prueba; y la prueba e2e del paquete contra GitHub (la orden con SF_E2E_CONFIG, el token y sus scopes, lo que hay que tener parado antes, lo que deja al acabar, qué hacer si se corta y cómo leer la salida)."
---

# Pruebas del cliente de GitHub (paquete github)

Cómo se prueba el paquete `github`: las pruebas con `httptest` y la prueba e2e del paquete contra
GitHub. La e2e del Engine entero (GitHub, sbx y Claude) está en
[main-y-e2e.md](/agents_wiki/software-factory/factory/main-y-e2e.md). Las reglas del paquete están en
[github.md](/agents_wiki/software-factory/integraciones/github/github.md) y lo medido de la API, en
[comportamiento-de-la-api.md](/agents_wiki/software-factory/integraciones/github/comportamiento-de-la-api.md).

## Pruebas

- Con `httptest.Server` y `newWithURLs`, que apunta los dos clientes a sus URL; no se mockea
  go-github ni githubv4. Las órdenes, en [compilar y probar](../../comun/compilar-y-probar.md). El plazo se
  prueba pasando a `newWithURLs` uno de milisegundos, nunca esperando los 60 s.
- Las respuestas de `testdata/` son **reales**: se graban con lecturas (`gh api` con GET o
  `gh api graphql` con una `query`, nunca una escritura) contra prueba-bucle-ralph y se sanean
  antes de guardarlas (logins `autora` y `duena`, id `1001`, repositorio `dueño/repo`, ids de nodo
  `PVT_tablero`, `PVTSSF_status` y `PVTI_tablero_…`). Un caso que no hay en ese repositorio se saca
  de una grabada cambiándole campos, no se escribe entero a mano. El repositorio no tiene pull
  requests: que `OpenIssues` las quite solo se prueba así.
- **Una grabación GraphQL usa las claves de la consulta del código, sin alias**: si se graba con
  `gh api graphql` y un alias (`status: fieldValueByName(…)`), la clave no es la del campo del
  struct y la prueba ya no lee lo que leería con la respuesta de GitHub. En `cards-*.json` la
  clave del valor es `fieldValueByName`. Las respuestas de las mutaciones no se graban (sería
  escribir en GitHub): se escriben a mano en las pruebas, y que se decodifican las reales lo
  comprueba la e2e.
- Las pruebas comprueban las peticiones que llegan (método, ruta escapada, query y cuerpo; en
  GraphQL, el texto de la consulta y las variables), no solo el resultado: así fallan si se quita
  un `PathEscape` (`TestLabelNameEscaped`, con `50% #1?`), si `RemoveLabelEverywhere` borra antes
  de leer la última página o si shurcooL cambia el nombre de un campo.
- El dueño del repositorio de prueba es `dueño`, no ASCII. Por lo de `net/url`, no hay caso de
  prueba con `/` en un nombre de etiqueta.
- La constante con el token de prueba tiene que ser de poca entropía: `gosec` G101 salta con una
  como `ghp_tokenDePrueba1234567890` (ver [compilar y probar](../../comun/compilar-y-probar.md#trampas-de-golangci-lint-v2-215)).

## Prueba contra GitHub (e2e)

[`e2e_test.go`](/software-factory/engine/internal/integraciones/github/e2e_test.go) lleva `//go:build e2e`: ni
`go test ./...` ni `golangci-lint run` la ven sin la etiqueta. Qué escribe y por qué así, en su
comentario y en ADR-16.

- **Solo la lanza la persona**, porque escribe en GitHub. Desde `/software-factory/`:

  ```bash
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v ./engine/internal/integraciones/github/...
  ```

- **`SF_E2E_CONFIG`** es un JSON de factoría completo, el que lee `config.Load` (con todos los
  obligatorios; ver [configuración](../../protocolos/config/configuracion.md)), aunque la prueba solo usa `repositorio`,
  `token` y `rama`. Sin la variable, la prueba se salta.
- **El token** tiene que mandar `X-OAuth-Scopes` con `repo`, `project` y `workflow`: uno clásico o
  el de `gh auth token`, no uno de permisos finos.
- **Antes de lanzarla**: ni un Engine ni la fábrica de bash en marcha sobre el repositorio, ningún
  issue `[e2e:` abierto ni proyecto `[e2e:github]` de antes, y el workflow Auto-add del tablero
  apagado (si un issue nuevo ya tiene tarjeta, la prueba para).
- **Al acabar** deja los dos issues `[e2e:github] <RUN> …` cerrados como not planned, con su
  tarjeta en Hecho, y borra el proyecto de usar y tirar `[e2e:github] <RUN>`. El tablero real queda
  igual, con dos tarjetas más en Hecho. Conviene comprobarlo después con lecturas.
- **Si se corta a mano** (Ctrl-C) antes de la limpieza, la prueba no recoge lo suyo: antes de
  volver a lanzarla hay que cerrar como not planned los issues `[e2e:` que queden abiertos, con su
  tarjeta en Hecho, y borrar a mano el proyecto `[e2e:github] <RUN>`.
- **En la salida**, las líneas «…: se ve tras Ns» dan el retraso de cada lectura, y la de `Cards`,
  los puntos gastados. «no se ve tras 30s» es un fallo de verdad.
- Para ver que compila sin lanzarla: `go vet -tags e2e ./engine/internal/integraciones/github/...` y
  `golangci-lint run --build-tags e2e`.
