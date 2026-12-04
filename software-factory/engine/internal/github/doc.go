// Package github es todo lo que el Engine lee y escribe en GitHub: REST con go-github y GraphQL con
// githubv4, los dos sobre un mismo transporte que pone el token y convierte el cupo agotado en
// *RateLimitError. Es el único paquete que importa esas dos bibliotecas.
//
// Lo que no se ve en el código:
//
//   - El cupo se mira con las cabeceras de cada respuesta, sin guardarlas: rateTransport convierte
//     el 403 o el 429 de cupo, y client.query y client.mutate el RATE_LIMITED que llega con HTTP
//     200. go-github va con WithDisableRateLimitCheck, para que no corte peticiones por su cuenta
//     con su propio *RateLimitError. Nunca se usa la consulta rateLimit, que gasta cupo.
//   - githubv4 (shurcooL/graphql) pierde el código HTTP de una respuesta que no es 200 y el campo
//     type de los errores GraphQL. Por eso las consultas pasan por client.query y las mutaciones por
//     client.mutate, que piden al transporte una copia de la respuesta (un hueco en el ctx, como
//     httptrace) y clasifican con ella. Con errores, los datos parciales de la respuesta no se usan.
//   - Un RoundTripper no interpreta las respuestas: la única excepción es el cupo agotado.
package github
