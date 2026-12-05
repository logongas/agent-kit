package git

import "context"

// Repo son las órdenes git sobre el clon propio del Engine. La única rama local es la de
// desarrollo: las ramas issue-N se trabajan sobre origin/issue-N con HEAD separado. Lo usa factory.
//
// Todas las órdenes reciben el token en el entorno, nunca en los argumentos ni en .git/config, y
// tienen su propio límite de tiempo: pasarlo da un error que envuelve ErrLimit, en cualquier
// método. Los errores llevan la orden y nunca el entorno. Si sigue puesta alguna de las variables
// que quita ClearInheritedRepo, ningún método lanza git: da un error con su nombre.
type Repo interface {
	// Fetch trae de remote (un nombre de remoto o una URL) los refspecs dados, o los del remoto si
	// no se da ninguno, con --prune. Un fallo de red o de autenticación es *RemoteError.
	Fetch(ctx context.Context, remote string, refspecs ...string) error
	// OriginURL devuelve la URL del remoto origin del clon. Sin origin, o con el clon roto, da error
	// (sin origin, uno que lo dice).
	OriginURL(ctx context.Context) (string, error)
	// RevParse devuelve el SHA del commit al que apunta rev. Un rev que no existe es error.
	RevParse(ctx context.Context, rev string) (string, error)
	// IsAncestor dice si el commit a está en la historia de b (también si son el mismo). Un rev que
	// no existe es error.
	IsAncestor(ctx context.Context, a, b string) (bool, error)
	// HasCommit dice si el clon tiene el commit rev, un SHA o una ref. Que no lo tenga no es error:
	// tras un Fetch, un commit que el clon no tiene no está en la historia de ninguna rama de origin, y
	// una ref que no tiene es una rama que no existe.
	HasCommit(ctx context.Context, rev string) (bool, error)
	// SwitchDev vuelve a la rama de desarrollo, dejando atrás los commits que hubiera en HEAD
	// separado, y la avanza a origin/<rama> solo si es de avance rápido; si no lo es, error. Los
	// cambios sin commit irían con ella: un merge a medias se deshace antes (MergeAbort).
	SwitchDev(ctx context.Context) error
	// Detach deja HEAD separado en rev, sin crear ninguna rama local.
	Detach(ctx context.Context, rev string) error
	// OnDev dice si HEAD está en la rama de desarrollo; con HEAD separado (o en otra rama), false.
	OnDev(ctx context.Context) (bool, error)
	// ResetHard deja la rama de desarrollo, el índice y el árbol en rev. Si HEAD no está en la rama
	// de desarrollo, devuelve un error sin tocar nada.
	ResetHard(ctx context.Context, rev string) error
	// Log devuelve los commits de rng (p. ej. "a..b"), del más nuevo al más viejo.
	Log(ctx context.Context, rng string) ([]Commit, error)
	// DiffStat devuelve el diff --stat de rng (p. ej. "a...b"), con líneas de hasta 200 columnas;
	// "" si no hay cambios.
	DiffStat(ctx context.Context, rng string) (string, error)
	// ChangedFiles devuelve las rutas que cambian de from a to. Un fichero renombrado sale con su
	// ruta vieja y con la nueva.
	ChangedFiles(ctx context.Context, from, to string) ([]string, error)
	// HasFile dice si path (un fichero o una carpeta) existe en el commit rev. Un rev que no existe
	// es error.
	HasFile(ctx context.Context, rev, path string) (bool, error)
	// Dirs devuelve las carpetas que hay justo dentro de path en el commit rev, con su ruta desde la
	// raíz del repositorio; ninguna si path no existe. Un rev que no existe es error.
	Dirs(ctx context.Context, rev, path string) ([]string, error)
	// MergeConflicts devuelve los ficheros que chocarían al fusionar theirs en ours, cada uno una
	// vez; ninguno si la fusión es limpia. No toca el árbol, el índice ni ninguna ref.
	MergeConflicts(ctx context.Context, ours, theirs string) ([]string, error)
	// Merge fusiona rev en HEAD con un commit de merge (--no-ff) con el mensaje msg. Con conflicto da
	// error y deja el merge a medias (MergeInProgress); se deshace con MergeAbort.
	Merge(ctx context.Context, rev, msg string) error
	// MergeAbort deshace el merge a medias. Sin merge a medias es error.
	MergeAbort(ctx context.Context) error
	// MergeInProgress dice si hay un merge a medias en el clon.
	MergeInProgress() bool
	// SquashCommit fusiona rev (origin/issue-N) en la rama de desarrollo como un solo commit con el
	// mensaje msg, que lleva también los ficheros de extra (ruta desde la raíz del clon → contenido),
	// y devuelve su SHA. Si HEAD no está en la rama de desarrollo, da error sin tocar nada. Si rev no
	// trae ningún cambio, no hace el commit ni escribe los extra, y da un error que envuelve
	// ErrEmptySquash. Con otro error después del merge --squash (un conflicto, un extra que no se
	// puede escribir), el índice y el árbol quedan a medias sin merge en curso: se deshace con
	// ResetHard, no con MergeAbort.
	SquashCommit(ctx context.Context, rev, msg string, extra map[string][]byte) (string, error)
	// Push sube rev a la rama branch de origin, solo si es de avance rápido. Si no lo es (alguien ha
	// subido antes), da un error que envuelve ErrRejected; si GitHub lo rehúsa por otro motivo
	// (protección de rama, hook, scope workflow), *PushRefusedError; un fallo de red o de
	// autenticación, *RemoteError. Si el push se repite, antes se mira RemoteSHA: el anterior puede
	// haber entrado aunque diera error.
	Push(ctx context.Context, rev, branch string) error
	// RemoteSHA devuelve el SHA de la rama branch en origin, o "" si no existe. Un fallo de red o de
	// autenticación es *RemoteError.
	RemoteSHA(ctx context.Context, branch string) (string, error)
	// DeleteRemoteBranch borra la rama branch de origin. Si ya no existe, no es error. Un fallo de
	// red o de autenticación es *RemoteError.
	DeleteRemoteBranch(ctx context.Context, branch string) error
	// ConflictMarkers devuelve "fichero:línea" del inicio de cada bloque de conflicto completo de
	// files en el commit rev, sin tocar el árbol. Un fichero que no está en rev no tiene bloques. Con
	// algún fichero, un rev que no existe es error.
	ConflictMarkers(ctx context.Context, rev string, files []string) ([]string, error)
	// FetchSandbox trae la rama branch del remoto del sandbox (sandbox-<sandbox>, que existe solo
	// mientras el sandbox está en marcha: despertarlo es cosa de quien llama) y devuelve su SHA, sin
	// crear ni mover ninguna ref del clon. Un fallo de red al hablar con el remoto es *RemoteError.
	FetchSandbox(ctx context.Context, sandbox, branch string) (string, error)
}
