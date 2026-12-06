---
description: "Qué hay que respetar al añadir llamadas a GitHub (GraphQL por client.query y client.mutate, tipos de $input, etiquetas de shurcooL, graphQLInt, errores por classify, 404 que no son error, ErrUnavailable, sin estado de cupo, el token solo en el transporte y su host, plazo por petición, nombres escapados en la ruta, nada de GetBranch, el autor sin login es ghost) y al tocar EnsureBoard, el retraso de las lecturas tras escribir (entre vueltas y dentro de una vuelta, con los casos vistos y el riesgo de dos EnsureBoard seguidos) y lo que no se ha comprobado."
---

# El cliente de GitHub (paquete github)

Qué hace el paquete y en qué clases quedan sus errores está en
[`doc.go`](/software-factory/engine/internal/integraciones/github/doc.go) y en los comentarios de `Client` en
[`github.go`](/software-factory/engine/internal/integraciones/github/github.go). Aquí va lo que no se ve ahí.

Cómo se comportan de verdad las bibliotecas y la API (lo medido) está en
[comportamiento-de-la-api.md](/agents_wiki/software-factory/integraciones/github/comportamiento-de-la-api.md),
y cómo se prueba el paquete, en
[pruebas.md](/agents_wiki/software-factory/integraciones/github/pruebas.md).

## Reglas al añadir una llamada

- **Toda consulta GraphQL pasa por `client.query` y toda mutación por `client.mutate`**; nunca se
  llama a `c.gql` directamente. githubv4 solo no deja saber el código HTTP ni el `type` de los
  errores, y sin eso un error del tablero o un cupo agotado se clasificaría mal (ADR-01 de
  [ADR.md](ADR.md)). Con error no se usan los datos parciales de la respuesta.
- **El tipo Go del `input` de una mutación se llama exactamente como el tipo GraphQL y está
  exportado**: shurcooL/graphql escribe el tipo de `$input` con `reflect.Type.Name()`. Se usa el de
  githubv4 si lo trae generado; si no (como `SetIssueStatusInput`), se declara en el paquete con
  ese nombre. Un tipo sin exportar daría `$input:setIssueStatusInput!` y GitHub no lo conoce.
- **Un campo que shurcooL no pasa bien a camelCase lleva su etiqueta `graphql:"…"`**: shurcooL
  cambia las mayúsculas con sus propias reglas de siglas, y `ProjectV2Item` saldría
  `projectV2item`; por eso lleva `graphql:"projectV2Item"`. Antes de dar por buena una consulta
  nueva se mira el texto que manda (las pruebas lo comprueban, ver
  [Pruebas](/agents_wiki/software-factory/integraciones/github/pruebas.md#pruebas)).
- **Un `int` que va a una variable `githubv4.Int` pasa por `graphQLInt`**: `githubv4.Int` es de
  32 bits y gosec G115 avisa de la conversión directa.
- **Una consulta del tablero que lea la columna pide también `field(name: "Status")`**:
  `fieldValueByName` no ve un campo `Status` borrado (ADR-09).
- **Un valor que el código no encuentra en lo que ya tiene (una columna que no está en `b.Options`,
  un issue status que no está en `planningStatuses`) es `*PermanentError` 422 sin llamar**, nunca
  `*BoardGoneError` (ADR-10).
- **Una lista GraphQL pagina con su propio bucle**, con `pageInfo` y el cursor en `after`, sin
  genérico (ADR-11). Los items del tablero se leen siempre con `boardItems`, no con otro bucle.
- **Todo error REST pasa por `classify`** antes de salir del paquete, con `board` a `true` si la
  petición es del tablero. En GraphQL, `VALIDATION` cuenta como 422 igual que `UNPROCESSABLE`
  (ADR-01): una mutación del tablero que GitHub rechace por un id de opción
  da `*BoardGoneError`.
- **Un 404 que no es error se mira con `isNotFound` antes de `classify`**: después ya es
  `*PermanentError`. Hoy son cuatro: `Permission` (`none`), `BranchExists` (`false`),
  `RemoveLabel` (el issue no tiene la etiqueta) y `EnsureLabel` (la etiqueta no existe y se crea).
- **Un nombre que va en la ruta se escapa con `url.PathEscape`** si go-github no lo hace.
  `GetLabel`, `UpdateLabel` y `RemoveLabelForIssue` de go-github v93 meten el nombre de la
  etiqueta tal cual: con un `%` sale `invalid URL escape`, que `classify` toma por infraestructura
  y se reintentaría siempre, y `#`, `?` o `/` cortan la ruta. Un espacio o una ñ no rompen nada.
  Antes de usar otra llamada de go-github con un nombre en la ruta, se mira en su código si lo
  escapa.
- **Nunca `Repositories.GetBranch`**: se salta el `http.Client` y su plazo, y sus 404 no son
  `*ErrorResponse`. Las ramas se miran con `Git.GetRef("heads/"+rama)` (ADR-06).
- **Una lista paginada se lee entera antes de escribir sobre ella**, y toda lista REST pagina con
  `allPages` (ADR-07).
- **Un error de infraestructura nuevo se envuelve con `ErrUnavailable`**: sin él, `factory` no lo
  reconoce y, con el issue elegido, acaba como fallo de la vuelta (ADR-04). Es un centinela para
  reconocer la lista cerrada de errores de infraestructura (ver [tema del bucle](../../factory/bucle/TEMA.md), página «bucle y vuelta»), no una clase nueva.
- **El cliente no guarda el cupo**. go-github va siempre con
  `WithDisableRateLimitCheck`: sin ella guarda el cupo por su cuenta y corta peticiones sin salir a
  la red (ADR-02). Nunca se usa la consulta `rateLimit`. Lo que gasta una llamada se mide con
  `X-RateLimit-Remaining` de sus propias respuestas, antes y después; `GET /rate_limit` no gasta
  cupo, pero no refleja el gasto al momento y daría 0 puntos.
- **El token solo vive en `rateTransport`** y solo va al host de la primera petición: un redirect a
  otro host sale sin `Authorization` (ADR-05). Un cliente o transporte nuevo del paquete usa el
  mismo `rateTransport`, nunca otra forma de poner la cabecera.
- **El plazo de cada petición va en el `http.Client`** (60 s, ADR-03), no en el ctx. Su error
  cumple `errors.Is(err, context.DeadlineExceeded)`: para saber si es la parada se mira el
  `ctx.Err()` propio, nunca el error.
- **Una escritura que no cambia nada no se manda**: `EnsureLabel` no toca una etiqueta que ya
  tiene el color (ADR-08), y `SetIssueStatus` no escribe si el issue ya tiene ese status
  (solo si cambia).
- **Un autor que llega sin login es `ghost`**, nunca la cadena vacía. GitHub da como `ghost` las
  cuentas borradas, pero el usuario de un issue o de un comentario puede llegar nulo o sin login:
  `Issue.Author` y `Comment.Author` son `ghost` si el usuario no trae login. Con la cadena vacía, el
  autor acabaría en `Permission("")`, que pide una ruta que no es la de ninguna cuenta, y cada uso
  tendría que acordarse de tratarla. `ghost` nunca tiene permiso de escritura: `Permission("ghost")`
  da `read` en un repositorio público (medido, ver
  [comportamiento-de-la-api.md](/agents_wiki/software-factory/integraciones/github/comportamiento-de-la-api.md#cómo-se-comportan-de-verdad-las-bibliotecas-y-la-api)),
  y quien decide por el permiso lo trata como a cualquier cuenta sin `write`.
- **Para un puntero a un valor, `new(valor)`**, no `gogithub.Ptr`: está obsoleto y el analizador
  `inline` de govet avisa.

## Reglas al tocar `EnsureBoard`

Qué hace con el tablero lo cuenta el [detalles del Engine](/software-factory/DETALLES.md#qué-hace-al-arrancar)
(paso 4) y cómo, `EnsureBoard` en
[`ensureboard.go`](/software-factory/engine/internal/integraciones/github/ensureboard.go); por qué se hace así,
ADR-13 a ADR-15.

- **`EnsureBoard(ctx, title, view, columns)` recibe el título del proyecto y el nombre de la
  vista**: el paquete no sabe que el tablero se llama como el repositorio ni que la vista es
  `Kanban`. Eso, y las columnas con sus colores, lo pone `managers/issues` (ver
  [issues](/agents_wiki/software-factory/managers/issues/issues.md)); el paquete solo busca,
  crea y deja el tablero con el título, la vista y las columnas que le dan.

- **El tablero se busca recorriendo todos los proyectos de la cuenta**, nunca con
  `projectsV2(query:)`, que es una búsqueda por trozos del título y puede no ver un proyecto recién
  creado (ADR-13).
- **Se crea sin `repositoryId` y se enlaza aparte**: con `repositoryId`, un reintento tras una
  respuesta perdida deja dos proyectos enlazados y `ErrAmbiguousBoard` para siempre (ADR-13).
- **`ErrAmbiguousBoard` sale sin escribir nada**: con varios proyectos con el nombre y ninguno o
  más de uno enlazado. Con uno solo, se usa aunque no esté enlazado.
- **Los proyectos cerrados se adoptan** como los abiertos (decisión de la persona, ADR-13).
- **Las opciones en uso se miran por `optionId` en todas las tarjetas**, de cualquier repositorio y
  también las que no son issues, sin filtrar como `Cards`: `updateProjectV2Field` borra toda opción
  cuyo id no va en la lista, y la tarjeta que la usaba se queda sin columna (ADR-14).
- **Las opciones van siempre con su `id`** en `UpdateProjectV2FieldInput`, la del paquete: la de
  githubv4 (`ProjectV2SingleSelectFieldOptionInput`) no lo tiene y GitHub las crearía de nuevo.
  `CreateProjectV2ViewInput` también es del paquete, porque githubv4 no la trae (ADR-14).
- **Los proyectos se leen con `fields(first: 100)`**, no con `field(name: "Status")`: un proyecto
  sin `Status` daría `NOT_FOUND` en toda la consulta, también al leer los demás (ADR-15).
- **Un proyecto que llega como `null`** en `nodes(ids:)` se ha borrado después de buscarlo: se
  salta, y si no queda ninguno es `*BoardGoneError` (ADR-15).
- **Buscar y crear van sin `board`; leer los elegidos y lo que se hace sobre el tablero, con
  `board`** (ADR-15).

## Retraso de las lecturas después de escribir

GitHub tarda en enseñar lo que se acaba de escribir: medido en la e2e, hasta 5 s en `OpenIssues`
(un issue recién creado no sale) y hasta 3 s en `Cards` (el issue status o la columna recién puestos
salen con el valor viejo). La prueba mira cada 2 s, así que son cotas por arriba.

- **Nada del paquete da por hecho que una lectura ve la escritura de justo antes.** El paquete no
  espera ni reintenta por esto: lo trata `factory`.
- **Entre vueltas, `Run` espera 20 s** tras una vuelta que ha trabajado (ADR-01 de `factory/bucle/ADR.md`), así que la vuelta siguiente lee el tablero, los issues y los comentarios con
  las escrituras de la anterior ya a la vista. Si se baja de 5 s, vuelven los falsos (una tarjeta
  recién pasada a Pendiente leída aún en Respondido da un «Respuesta no recogida»).
- **Dentro de una vuelta nada espera**: lo que se lee justo después de escribir en la misma vuelta
  puede salir viejo. Código nuevo de la vuelta no decide nada con una lectura de lo que la misma
  vuelta acaba de escribir. Los casos que hay están vistos:
  - Un `EnsureBoard` de `boardOp` justo después de un `SetColumn` puede leer la tarjeta en su
    columna de antes, pero no puede borrar la opción a la que la ha movido el Engine: solo borra
    opciones que sobran, y el Engine solo mueve a columnas de `columns(b)` de `managers/issues` (ADR-14).
  - Si la persona borra el proyecto, el `EnsureBoard` de `boardOp` crea uno sin tarjetas y el item
    leído al elegir ya no vale: `Move` de `managers/issues` pide otra vez la tarjeta a `AddCard` (ADR-04 de `managers/issues/ADR.md`).
  - Riesgo conocido, sin medir: dos `EnsureBoard` por `BoardGone` seguidos en la misma vuelta, si
    la segunda lectura no ve la opción de `Status` que creó la primera, la crearían otra vez con otro
    id y la tarjeta recién movida perdería la columna (ADR-04 de `managers/issues/ADR.md`).
  - El `entrada.json` del agente de fase lee los comentarios segundos después de publicar `### Fase`
    y puede no traerlo: no importa, porque el agente recibe la fase y el motivo en la entrada.
  - `Publish` de `managers/issues` lee los comentarios para no duplicar solo al repetir, y antes de repetir `infra` ya ha
    esperado al menos 1 min (ADR-05 de `managers/issues/ADR.md`).
- Una prueba contra GitHub que lea lo que acaba de escribir repite la lectura hasta verlo (ADR-16).

## Sin comprobar

- Repositorios y proyectos de **organización**: no había ninguna con la que probar.
