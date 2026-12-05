package sandbox

import (
	"context"
	"io"
	"time"
)

// Sandboxes son los sandboxes de sbx de esta factoría: los que llevan su prefijo y tienen como
// workspace el clon del Engine. Lo usan main y factory.
//
// Todas las órdenes van con --no-input y sin terminal. Cualquier fallo de una orden, salvo la que
// lanza Run: no poder lanzar sbx, un código distinto de 0 (de sbx o de lo que el Engine lanza
// dentro del sandbox: Copy y los guiones de git), pasar el límite de una orden corta o una salida
// que no se entiende, da un error que envuelve ErrUnavailable, y factory pregunta a Exists si es
// infraestructura o un fallo del issue. Si se ha cancelado ctx, el error envuelve el de ctx y no
// ErrUnavailable, porque es una parada y no infraestructura. Run es distinto: el código de su orden
// es el de la orden (ver Run).
type Sandboxes interface {
	// SetTemplate fija la plantilla con la que Prepare crea los sandboxes.
	SetTemplate(tag string)
	// Ours devuelve los sandboxes con el prefijo de la factoría y con el clon como primer
	// workspace. Los demás no se tocan nunca.
	Ours(ctx context.Context) ([]Info, error)
	// Exists dice si hay un sandbox llamado name. Que no exista no es error; que sbx no responda,
	// sí (ErrUnavailable): así se distingue un fallo del issue de uno de infraestructura.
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
	// podido lanzar sbx, un error que envuelve ErrUnavailable.
	Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (Exit, error)
	// Head devuelve el SHA de HEAD en el clon del sandbox name.
	Head(ctx context.Context, name string) (string, error)
	// GitState devuelve la rama sacada en el clon del sandbox name y la operación de git que haya
	// a medias.
	GitState(ctx context.Context, name string) (GitState, error)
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
	// sandbox-<name>. Si el sandbox no existe, ErrUnavailable.
	Wake(ctx context.Context, name string) error
	// Stop para el sandbox name. Si no existe, no hace nada.
	Stop(ctx context.Context, name string) error
	// Remove quita las reglas de red añadidas al sandbox name y después lo borra. Si no existe, no
	// es error: se quitan igual sus reglas.
	Remove(ctx context.Context, name string) error
}
