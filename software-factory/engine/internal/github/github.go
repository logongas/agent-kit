package github

import "context"

// Client es todo lo que el Engine hace en GitHub, por REST y GraphQL, con el token y sobre el
// repositorio de la factoría. Lo usan main y factory.
//
// Sus errores quedan en tres clases (arquitectura §7): *RateLimitError, cupo agotado, se espera
// hasta Reset; *PermanentError, repetir no lo arregla, es un fallo de la vuelta del issue; y la
// infraestructura (5xx, red, plazo vencido, 401), envuelta con ErrUnavailable y un 401 además con
// ErrUnauthorized. Con el ctx cancelado, el error de ctx. Ninguno lleva el token.
type Client interface {
	// Account devuelve la cuenta del token y sus scopes (cabecera X-OAuth-Scopes de GET /user).
	// Scopes es nil si GitHub no manda la cabecera: el token no es clásico.
	Account(ctx context.Context) (Account, error)
}
