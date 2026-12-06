// Package sandboxes son los sandboxes de sbx de esta factoría: los que llevan su prefijo y tienen
// como workspace el clon del Engine. Pone los nombres (names.go), crea y prepara cada sandbox y
// deja que el resto de las órdenes las lance sbx.Client, que genérico no sabe de quién son. El
// Manager (manager.go) es lo que usa la factoría: sobre esos sandboxes lleva el daemon de sbx y sus
// cerrojos (daemon.go), la regla del error de una orden (boxes.go), la plantilla (template.go) y la
// limpieza (cleanup.go).
package sandboxes

import (
	"context"
	"io"
	"io/fs"
	"path/filepath"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
)

// Sandboxes son los sandboxes de sbx de esta factoría: los que llevan su prefijo y tienen como
// workspace el clon del Engine. Lo usan main y factory.
//
// Las órdenes son las de sbx.Client, que las lanza. Ninguna lleva la terminal y las de sbx van con
// --no-input. Cualquier fallo de una orden, salvo la que lanza Run: no poder lanzar sbx o docker,
// un código distinto de 0 (de sbx, de docker en BuildTemplate o de lo que el Engine lanza dentro
// del sandbox: Copy y los guiones de git), pasar el límite de la orden o una salida que no se
// entiende, da un error que envuelve sbx.ErrUnavailable. En los métodos que trabajan sobre un
// sandbox, factory pregunta entonces a Exists si es infraestructura o un fallo del issue. Si se ha
// cancelado ctx, el error envuelve el de ctx y no sbx.ErrUnavailable, porque es una parada y no
// infraestructura. Run es distinto: el código de su orden es el de la orden (ver Run).
type Sandboxes interface {
	// SetTemplate fija la plantilla con la que Prepare crea los sandboxes.
	SetTemplate(tag string)
	// Ours devuelve los sandboxes con el prefijo de la factoría y con el clon como primer
	// workspace. Los demás no se tocan nunca.
	Ours(ctx context.Context) ([]sbx.Info, error)
	// Exists dice si hay un sandbox llamado name. Que no exista no es error; que sbx no responda,
	// sí (sbx.ErrUnavailable): así se distingue un fallo del issue de uno de infraestructura.
	Exists(ctx context.Context, name string) (bool, error)
	// Prepare deja el sandbox name listo para una sesión: lo crea con la plantilla si no existe y,
	// siempre, le pone los hosts de la red que le falten, las denegaciones de GitHub que le falten
	// y la identidad de git, trae ref de la fuente y deja el clon en la rama branch, exactamente en
	// ref, con ResetTo. Es todo o nada: si falla tras crearlo en esta llamada, lo borra. Si falla,
	// sea cual sea el error, factory pregunta a Exists si es infraestructura o un fallo del issue.
	Prepare(ctx context.Context, name, branch, ref string) error
	// Copy vacía en el home del sandbox name las carpetas clean (relativas al home) y extrae
	// después en él el tar. El Read de tar no puede bloquearse sin fin (un lector en memoria):
	// Copy lo espera aunque pase el límite.
	Copy(ctx context.Context, name string, tar io.Reader, clean []string) error
	// Run lanza args en el clon del sandbox name con el límite limit, dentro del sandbox, y copia
	// su salida a out y errw. El código de la orden vuelve en Exit.Code, sin error. Si pasa el
	// límite, Exit.TimedOut y para el sandbox; si no puede pararlo, devuelve el Exit y ese error.
	// Si sbx no ha podido lanzar la orden (125, p. ej. porque el sandbox no existe) o no se ha
	// podido lanzar sbx, un error que envuelve sbx.ErrUnavailable.
	Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (sbx.Exit, error)
	// Head devuelve el SHA de HEAD en el clon del sandbox name.
	Head(ctx context.Context, name string) (string, error)
	// GitState devuelve la rama sacada en el clon del sandbox name y la operación de git que haya
	// a medias.
	GitState(ctx context.Context, name string) (sbx.GitState, error)
	// CommitLeftovers hace en el clon del sandbox name un commit msg con los cambios sin commit, si
	// los hay. Después, si no hay ningún commit desde since y emptyMsg no es "", hace un commit
	// vacío emptyMsg. Nunca con un merge a medias: quien llama mira antes MergeInProgress y, si lo
	// hay, llama a AbortMerge.
	CommitLeftovers(ctx context.Context, name, msg, emptyMsg, since string) error
	// ResetTo deja el clon del sandbox name en la rama branch, exactamente en sha: cancela el
	// rebase, el merge o el cherry-pick que haya a medias, tira los cambios y los ficheros sin
	// seguimiento, también los ignorados (lo de fuera del clon se queda; un repositorio git sin
	// seguimiento dentro del clon también, porque clean no se fuerza), saca branch (la crea en sha
	// si no existe) y la lleva a sha.
	ResetTo(ctx context.Context, name, branch, sha string) error
	// StartMerge trae devSHA de la fuente y lo fusiona en la rama del clon del sandbox name con un
	// commit de merge. Un conflicto no es error: el merge se queda a medias, con MERGE_HEAD.
	StartMerge(ctx context.Context, name, devSHA string) error
	// MergeInProgress dice si hay un merge a medias (MERGE_HEAD) en el clon del sandbox name.
	MergeInProgress(ctx context.Context, name string) (bool, error)
	// AbortMerge cancela el merge a medias del clon del sandbox name. Si no hay ninguno, no hace
	// nada.
	AbortMerge(ctx context.Context, name string) error
	// Wake arranca el sandbox name si estaba parado, lo que vuelve a crear en el clon su remoto
	// sandbox-<name>. Si el sandbox no existe, sbx.ErrUnavailable.
	Wake(ctx context.Context, name string) error
	// Stop para el sandbox name. Si no existe, no hace nada.
	Stop(ctx context.Context, name string) error
	// Remove quita las reglas de red añadidas al sandbox name y después lo borra. Si no existe, no
	// es error: se quitan igual sus reglas.
	Remove(ctx context.Context, name string) error
	// DaemonNeedsRestart dice si el daemon de sbx pide reiniciarse: tras actualizar sbx, todas las
	// órdenes fallan pidiéndolo. Si sbx falla por otra cosa, sbx.ErrUnavailable.
	DaemonNeedsRestart(ctx context.Context) (bool, error)
	// RestartDaemon reinicia el daemon de sbx. Para los sandboxes de todas las factorías de la
	// máquina: quien lo llama tiene el cerrojo exclusivo del daemon, que sbx no coge.
	RestartDaemon(ctx context.Context) error
	// Secrets devuelve los nombres de los secretos globales de sbx (anthropic es el login de
	// Claude). Solo los globales: uno de ámbito sandbox no sirve a los sandboxes nuevos de la
	// factoría ni lo pone el proxy en todos.
	Secrets(ctx context.Context) ([]string, error)
	// TemplateAge dice cuánto hace que se creó la imagen de la plantilla tag cargada en sbx y si
	// está. Que no esté no es error. Es la fecha de creación de la imagen, que con docker build
	// --no-cache es la de la construcción.
	TemplateAge(ctx context.Context, tag string) (time.Duration, bool, error)
	// BuildTemplate construye con docker la imagen tag, sin caché y con la base al día, con buildCtx
	// (solo plantilla/ del Brain) como contexto, y la carga en sbx. El tar de la imagen va en tmpDir,
	// con un nombre de sbx.TemplateTar, y se borra al acabar; sus fallos, de la máquina, envuelven
	// sbx.ErrUnavailable. Montar el contexto desde buildCtx no: su fallo es del Brain. Se llama sin
	// issue elegido: su sbx.ErrUnavailable es infraestructura, sin preguntar a Exists.
	BuildTemplate(ctx context.Context, tag string, buildCtx fs.FS, tmpDir string) error
}

type sandboxes struct {
	sbx.Client
	prefix    string
	workspace string // el clon del Engine, el mismo que el de Client
	hosts     []string
	template  string
}

var _ Sandboxes = (*sandboxes)(nil)

// New devuelve los sandboxes de la factoría de nombre con prefix (el de Prefix), que trabajan sobre
// el clon workspace con client, que tiene que ser el de ese mismo clon. hosts son los hosts a los
// que podrá salir la red de cada sandbox.
func New(client sbx.Client, prefix, workspace string, hosts []string) Sandboxes {
	return &sandboxes{Client: client, prefix: prefix, workspace: workspace, hosts: hosts}
}

func (s *sandboxes) Ours(ctx context.Context) ([]sbx.Info, error) {
	all, err := s.List(ctx)
	if err != nil {
		return nil, err
	}
	return ours(all, s.prefix, s.workspace), nil
}

// ours devuelve, de los sandboxes all, los que tienen prefix y workspace como primer workspace.
func ours(all []sbx.Info, prefix, workspace string) []sbx.Info {
	var found []sbx.Info
	for _, info := range all {
		if strings.HasPrefix(info.Name, prefix) && len(info.Workspaces) > 0 &&
			filepath.Clean(info.Workspaces[0]) == filepath.Clean(workspace) {
			found = append(found, info)
		}
	}
	return found
}
