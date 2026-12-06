package sandboxes

import (
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// Medido con sbx 0.55: rechaza 64 caracteres («sandbox name cannot exceed 63 characters»). Su
// ayuda dice además que cada parte entre puntos empieza y acaba en letra o número, así que un
// nombre no puede acabar en «-».
const maxName = 63

// El prefijo deja sitio al sufijo más largo, «issue-» y los 19 dígitos de un int64.
const maxPrefix = maxName - len("issue-") - 19

// Kind es para qué es un sandbox de la factoría.
type Kind int

const (
	// KindIssue es el sandbox de un issue (IssueName).
	KindIssue Kind = iota + 1
	// KindVerify es el de la red de seguridad de una rama (VerifyName).
	KindVerify
)

// Prefix devuelve el prefijo de los sandboxes de repo, «<dueño>-<repo>-<hash>-». Si es largo, se
// recorta «<dueño>-<repo>» y el hash se queda, así que dos repositorios siguen dando prefijos
// distintos.
func Prefix(repo github.Repo) string {
	slug := config.Slug(repo)
	base, hash := slug[:len(slug)-config.SlugHashLen-1], slug[len(slug)-config.SlugHashLen:]
	if maxBase := maxPrefix - len(hash) - 2; len(base) > maxBase {
		base = base[:maxBase]
	}
	return base + "-" + hash + "-"
}

// IssueName devuelve el nombre del sandbox del issue n.
func IssueName(prefix string, n int) string {
	return prefix + "issue-" + strconv.Itoa(n)
}

// VerifyName devuelve el nombre del sandbox de la red de seguridad de branch. El saneado y, si el
// nombre es largo, el corte del final de la rama pueden dar a dos ramas el mismo sandbox: no
// estorba, porque una factoría verifica una rama cada vez y tira el sandbox si ya existe.
func VerifyName(prefix, branch string) string {
	name := prefix + "verificar-" + config.Sanitize(branch)
	if len(name) > maxName {
		name = name[:maxName]
	}
	// Una rama vacía, que acaba en «-» o que es toda de caracteres saneados dejaría un nombre que
	// sbx rechaza.
	return strings.TrimRight(name, "-")
}

// ParseName dice de qué es el sandbox name de la factoría con prefix y, si es de un issue, su
// número. ok es false si no lleva el prefijo o no es un nombre de IssueName o VerifyName. No
// devuelve la rama: puede estar cortada.
func ParseName(prefix, name string) (kind Kind, n int, ok bool) {
	rest, found := strings.CutPrefix(name, prefix)
	if !found {
		return 0, 0, false
	}
	if digits, isIssue := strings.CutPrefix(rest, "issue-"); isIssue {
		num, err := strconv.Atoi(digits)
		// Ida y vuelta: Atoi acepta «+7» o «007», que IssueName no da nunca.
		if err != nil || name != IssueName(prefix, num) {
			return 0, 0, false
		}
		return KindIssue, num, true
	}
	if rest == "verificar" || strings.HasPrefix(rest, "verificar-") {
		return KindVerify, 0, true
	}
	return 0, 0, false
}
