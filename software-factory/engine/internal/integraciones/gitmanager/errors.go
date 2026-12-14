package gitmanager

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
)

// Los errores de Client que no llevan datos.
var (
	// ErrBaseOutside es un Close de una rama que no tiene dentro la rama base: antes hay que hacer
	// Update.
	ErrBaseOutside = errors.New("la rama base no está dentro del issue")
	// ErrOriginMoved es que alguien ha subido antes: el push se rechaza, o la rama remota tiene
	// commits que no están en local.
	ErrOriginMoved = errors.New("origin se ha movido")
	// ErrVerifyFailed es una verificación de Close que falla: no se ha subido nada.
	ErrVerifyFailed = errors.New("la verificación ha fallado")
	// ErrNothingToMerge es un Close sin nada que fusionar.
	ErrNothingToMerge = errors.New("nada que fusionar")
	// ErrNotFound es que falta algo: el clon, origin, la rama base, el worktree del issue o un
	// fichero de Close.
	ErrNotFound = errors.New("no encontrado")
	// ErrUnavailable es infraestructura: no se llega a origin o no vale el token, falta la orden o
	// algo que ella necesita, o ha pasado su plazo.
	ErrUnavailable = errors.New("git-manager no disponible")
	// ErrUsage es una orden mal lanzada: un fallo del Engine, que repetir no arregla.
	ErrUsage = errors.New("uso incorrecto de git-manager")
)

// ConflictError es que hay conflictos (Update) o que quedan sin resolver (Continue). El merge queda
// a medias en el worktree.
type ConflictError struct {
	Files []string
	Msg   string
}

func (e *ConflictError) Error() string {
	return "conflictos en " + strings.Join(e.Files, ", ") + ": " + e.Msg
}

// DirtyError es que el worktree no está limpio. Files son los ficheros que lo impiden; vacía si la
// orden no los nombra (por ejemplo, con un merge a medias).
type DirtyError struct {
	Files []string
	Msg   string
}

func (e *DirtyError) Error() string { return "el worktree no está limpio: " + e.Msg }

// MismatchError es un Close cuyo commit Squash, ya publicado en la rama base, difiere de la rama
// del issue en Files. No se ha borrado nada.
type MismatchError struct {
	Squash string
	Files  []string
	Msg    string
}

func (e *MismatchError) Error() string {
	return "el squash publicado " + e.Squash + " no es igual que el issue: " + e.Msg
}

// PushRefusedError es un push que el servidor rehúsa (una protección de rama, un hook): repetirlo
// no lo arregla. Lines son las líneas "remote:" y el motivo del rechazo.
type PushRefusedError struct{ Lines []string }

func (e *PushRefusedError) Error() string { return "push rechazado: " + strings.Join(e.Lines, "\n") }

// Los códigos de salida de git-manager.sh.
const (
	exitError        = 1
	exitUsage        = 2
	exitNotFound     = 3
	exitAuth         = 4
	exitRequirement  = 5
	exitConflict     = 10
	exitBaseOutside  = 11
	exitOriginMoved  = 12
	exitVerify       = 13
	exitNothing      = 14
	exitDirty        = 15
	exitMismatch     = 16
	errorPrefix      = "git-manager.sh: error: "
	maxMessageLines  = 20
	notCleanMessage  = "the worktree is not clean: "
	ignoredMessage   = "the merge would write over ignored files of "
	notInMergeChange = "changes that would not be in the merge commit: "
)

// sentinels son los códigos cuyo error no lleva datos.
var sentinels = map[int]error{
	exitUsage:       ErrUsage,
	exitNotFound:    ErrNotFound,
	exitAuth:        ErrUnavailable,
	exitRequirement: ErrUnavailable,
	exitBaseOutside: ErrBaseOutside,
	exitOriginMoved: ErrOriginMoved,
	exitNothing:     ErrNothingToMerge,
}

// classify da el error de Client de una orden que ha salido con exit y ha escrito stdout y stderr.
func classify(exit int, stdout []byte, stderr string) error {
	all := strings.Split(strings.TrimRight(stderr, "\n"), "\n")
	own := ownLines(all)
	msg := message(own, exit)

	if sentinel, ok := sentinels[exit]; ok {
		return fmt.Errorf("%w: %s", sentinel, msg)
	}
	// El JSON de los códigos 10 y 16. Sin él, el error va sin ficheros.
	var out struct {
		Conflictos []string `json:"conflictos"`
		Squash     string   `json:"squash"`
		Ficheros   []string `json:"ficheros"`
	}
	_ = json.Unmarshal(stdout, &out)

	switch exit {
	case exitConflict:
		return &ConflictError{Files: out.Conflictos, Msg: msg}
	case exitDirty:
		return &DirtyError{Files: dirtyFiles(own), Msg: msg}
	case exitMismatch:
		return &MismatchError{Squash: out.Squash, Files: out.Ficheros, Msg: msg}
	case exitVerify:
		// Lo que interesa es lo que ha escrito la verificación, antes del mensaje de la orden.
		return fmt.Errorf("%w: %s", ErrVerifyFailed, strings.Join(lastLines(all), "\n"))
	case exitError:
		if refused := refusedLines(own); len(refused) > 0 {
			return &PushRefusedError{Lines: refused}
		}
		return errors.New(strings.TrimPrefix(all[len(all)-1], errorPrefix))
	}
	// Un código que no es de la orden: no está el intérprete, la ha matado una señal...
	return fmt.Errorf("%w: salió con %d: %s", ErrUnavailable, exit, msg)
}

// ownLines son las líneas de stderr desde el primer error de la orden: antes puede haber avisos y
// la salida de la verificación. Sin ninguno, todas.
func ownLines(lines []string) []string {
	for i, line := range lines {
		if strings.HasPrefix(line, errorPrefix) {
			return lines[i:]
		}
	}
	return lines
}

// message es el mensaje de error de la orden, sin su prefijo.
func message(own []string, exit int) string {
	msg := strings.TrimPrefix(strings.Join(lastLines(own), "\n"), errorPrefix)
	if msg == "" {
		return fmt.Sprintf("la orden salió con %d sin decir nada", exit)
	}
	return msg
}

func lastLines(lines []string) []string {
	return lines[max(0, len(lines)-maxMessageLines):]
}

// refusedLines son las líneas con las que el servidor rehúsa un push, o ninguna. La primera
// "remote:" va detrás del mensaje de la orden, en la misma línea.
func refusedLines(own []string) []string {
	var refused []string
	for _, line := range own {
		for _, mark := range []string{"remote: ", "! [remote rejected] "} {
			if i := strings.Index(line, mark); i >= 0 {
				refused = append(refused, strings.TrimSpace(line[i:]))
				break
			}
		}
	}
	return refused
}

// dirtyFiles son los ficheros que nombra el mensaje de un código 15.
func dirtyFiles(own []string) []string {
	for i, line := range own {
		if strings.Contains(line, notCleanMessage) {
			return porcelainFiles(own[i+1:])
		}
		for _, list := range []struct{ start, end string }{
			{ignoredMessage, "; move them away"},
			{notInMergeChange, "; git add them"},
		} {
			_, after, found := strings.Cut(line, list.start)
			if !found {
				continue
			}
			// Tras ignoredMessage va antes la carpeta del worktree.
			if list.start == ignoredMessage {
				_, after, _ = strings.Cut(after, ": ")
			}
			names, _, _ := strings.Cut(after, list.end)
			return strings.Split(names, ", ")
		}
	}
	return nil
}

// porcelainFiles son los ficheros de unas líneas de git status --porcelain.
func porcelainFiles(lines []string) []string {
	var files []string
	for _, line := range lines {
		if len(line) < 4 || line[2] != ' ' {
			break
		}
		name := line[3:]
		if strings.ContainsAny(line[:2], "RC") {
			if _, to, found := strings.Cut(name, " -> "); found {
				name = to
			}
		}
		// git pone entre comillas y con escapes los nombres con caracteres especiales.
		if unquoted, err := strconv.Unquote(name); err == nil && strings.HasPrefix(name, `"`) {
			name = unquoted
		}
		files = append(files, name)
	}
	return files
}
