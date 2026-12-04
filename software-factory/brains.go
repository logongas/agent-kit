// Package softwarefactory es la raíz del módulo: embebe los Brains para que el binario los lleve dentro.
package softwarefactory

import "embed"

// Brains holds every Brain under brain/<tipo>/. A new Brain is a new folder: no code changes.
//
//go:embed all:brain
var Brains embed.FS
