package workspace

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// ConflictFiles agrupa por fichero los bloques de conflicto de Status, cada uno "fichero:línea":
// cada fichero una vez, en el orden en que salen, con las líneas donde empiezan sus bloques.
func ConflictFiles(blocks []string) ([]comment.ConflictFile, error) {
	var out []comment.ConflictFile
	for _, block := range blocks {
		i := strings.LastIndex(block, ":")
		line, err := strconv.Atoi(block[i+1:])
		if i < 0 || err != nil {
			return nil, fmt.Errorf("leer el bloque de conflicto %q", block)
		}
		k := slices.IndexFunc(out, func(c comment.ConflictFile) bool { return c.Path == block[:i] })
		if k < 0 {
			k = len(out)
			out = append(out, comment.ConflictFile{Path: block[:i]})
		}
		out[k].Lines = append(out[k].Lines, line)
	}
	return out, nil
}
