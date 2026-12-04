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
	// RevParse devuelve el SHA del commit al que apunta rev. Un rev que no existe es error.
	RevParse(ctx context.Context, rev string) (string, error)
	// IsAncestor dice si el commit a está en la historia de b (también si son el mismo). Un rev que
	// no existe es error.
	IsAncestor(ctx context.Context, a, b string) (bool, error)
	// SwitchDev vuelve a la rama de desarrollo, dejando atrás los commits que hubiera en HEAD
	// separado, y la avanza a origin/<rama> solo si es de avance rápido; si no lo es, error. Los
	// cambios sin commit irían con ella: un merge a medias se deshace antes (MergeAbort).
	SwitchDev(ctx context.Context) error
	// Detach deja HEAD separado en rev, sin crear ninguna rama local.
	Detach(ctx context.Context, rev string) error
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
}
