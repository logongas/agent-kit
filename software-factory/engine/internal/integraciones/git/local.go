package git

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
)

// Local es el git de una carpeta, el clon o el worktree de un issue: lo lee, lo clona y lo trae, y
// escribe solo en local. Lo que sube a GitHub, lo que toca la rama de desarrollo y los merges son
// de git-manager (integraciones/gitmanager). Las lecturas, que no cambian ni el árbol ni las refs,
// están en read.go.
//
// Todas las órdenes reciben el token en el entorno (ver doc.go), van sin ganchos ni fsmonitor y
// tienen su propio límite de tiempo: pasarlo da un error que envuelve ErrLimit, en cualquier
// método. Los errores llevan la orden y nunca el entorno. Si sigue puesta alguna de las variables
// que quita ClearInheritedRepo, ningún método lanza git: da un error con su nombre.
type Local struct {
	workdir
}

// NewLocal devuelve el Local de dir, una ruta absoluta: la raíz del clon o de un worktree, que puede
// no existir todavía si se va a clonar en ella. author es el autor de los commits de CommitAll; para
// leer vale el vacío.
func NewLocal(run Runner, dir string, token Token, author Author) *Local {
	w := newWorkdir(run, dir, token, author)
	// Los agentes trabajan con el .git del worktree montado con escritura: un gancho o un fsmonitor
	// que dejaran en su configuración (o el core.hooksPath que pone la instalación de las
	// dependencias del proyecto) se ejecutaría en el host, con el token en el entorno. Lo que va en
	// el entorno manda sobre .git/config. Repite GIT_CONFIG_COUNT: vale el último.
	w.env = append(w.env,
		"GIT_CONFIG_COUNT=5",
		"GIT_CONFIG_KEY_3=core.hooksPath",
		"GIT_CONFIG_VALUE_3=/dev/null",
		"GIT_CONFIG_KEY_4=core.fsmonitor",
		"GIT_CONFIG_VALUE_4=false",
	)
	return &Local{workdir: w}
}

// Dir es la carpeta de l.
func (l *Local) Dir() string {
	return l.dir
}

// Clone clona url en la carpeta de l, que no existe o está vacía, con branch como única rama local
// (las demás quedan como origin/*). La URL queda tal cual como la de origin: no puede llevar
// credenciales. De una carpeta local copia los objetos, sin enlaces duros: nada de lo que se haga en
// la copia llega a la de origen. Un fallo de red o de autenticación es *RemoteError.
func (l *Local) Clone(ctx context.Context, url, branch string) error {
	_, err := l.exec(ctx, "", true, "clone", "--no-hardlinks", "--branch", branch, "--", url, l.dir)
	return err
}

// Fetch trae las ramas de origin y quita las refs origin/* de las que ya no existen. Un fallo de
// red o de autenticación es *RemoteError.
func (l *Local) Fetch(ctx context.Context) error {
	_, err := l.remote(ctx, "fetch", "--prune", "origin")
	return err
}

// HeadBranch es la rama en la que está HEAD, o "" si está separado.
func (l *Local) HeadBranch(ctx context.Context) (string, error) {
	// Con HEAD separado, symbolic-ref sale con 1.
	out, err := l.git(ctx, "symbolic-ref", "--quiet", "HEAD")
	if isExit1(err) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return strings.TrimPrefix(strings.TrimSpace(string(out)), "refs/heads/"), nil
}

// RemoteIssueBranch es la rama issue_<n>_<slug> de origin según el último Fetch, sin el prefijo
// origin/, o "" si no hay ninguna. Con varias da un error que envuelve ErrSeveralBranches.
func (l *Local) RemoteIssueBranch(ctx context.Context, n int) (string, error) {
	const origin = "refs/remotes/origin/"
	prefix := "issue_" + strconv.Itoa(n) + "_"
	out, err := l.git(ctx, "for-each-ref", "--format=%(refname)", origin+prefix+"*")
	if err != nil {
		return "", err
	}
	var branches []string
	for line := range strings.Lines(string(out)) {
		branches = append(branches, strings.TrimPrefix(strings.TrimSuffix(line, "\n"), origin))
	}
	switch len(branches) {
	case 0:
		return "", nil
	case 1:
		return branches[0], nil
	}
	return "", fmt.Errorf("%w %d en origin: %s", ErrSeveralBranches, n, strings.Join(branches, ", "))
}

// MergeInProgress dice si hay un merge a medias en la carpeta.
func (l *Local) MergeInProgress(ctx context.Context) (bool, error) {
	// En un worktree .git es un fichero: MERGE_HEAD se le pregunta a git.
	_, err := l.git(ctx, "rev-parse", "--verify", "--quiet", "MERGE_HEAD")
	if isExit1(err) {
		return false, nil
	}
	return err == nil, err
}

// WorkingChanges son los ficheros con cambios sin commitear, preparados o no, borrados y sin seguir
// (uno a uno, también los de una carpeta nueva; los ignorados no), con su ruta desde la raíz. De un
// renombrado salen las dos rutas. Con un merge a medias salen también los que trae el merge y los
// que están en conflicto.
func (l *Local) WorkingChanges(ctx context.Context) ([]string, error) {
	out, err := l.git(ctx, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all")
	if err != nil {
		return nil, err
	}
	var files []string
	// "XY ruta": dos letras de estado y un espacio.
	for _, entry := range splitNUL(out) {
		files = append(files, entry[3:])
	}
	return files, nil
}

// CommitAll hace un commit msg con todos los cambios sin commitear, también los ficheros sin seguir
// y no los ignorados, y devuelve su SHA. Sin cambios no hace ninguno y devuelve "", salvo con
// allowEmpty, que hace uno vacío. Con un merge a medias da un error sin tocar nada: el commit lo
// cerraría con lo que hubiera, bloques de conflicto incluidos.
func (l *Local) CommitAll(ctx context.Context, msg string, allowEmpty bool) (string, error) {
	if err := l.requireNoMerge(ctx, "commit de los cambios"); err != nil {
		return "", err
	}
	if _, err := l.git(ctx, "add", "-A"); err != nil {
		return "", err
	}
	args := []string{"commit", "-q", "-m", msg}
	if allowEmpty {
		args = append(args, "--allow-empty")
	} else {
		// diff --quiet sale con 1 si hay algo preparado.
		_, err := l.git(ctx, "diff", "--cached", "--quiet")
		if err == nil {
			return "", nil
		}
		if !isExit1(err) {
			return "", err
		}
	}
	if _, err := l.git(ctx, args...); err != nil {
		return "", err
	}
	return l.RevParse(ctx, "HEAD")
}

// CommitDir es CommitAll solo con los cambios de la carpeta dir, ruta desde la raíz: los de fuera
// no entran en el commit y se quedan en la carpeta. Sin cambios en dir no hace ninguno y devuelve
// "". Con un merge a medias da un error sin tocar nada.
func (l *Local) CommitDir(ctx context.Context, msg, dir string) (string, error) {
	if err := l.requireNoMerge(ctx, "commit de "+dir); err != nil {
		return "", err
	}
	changes, err := l.WorkingChanges(ctx)
	if err != nil {
		return "", err
	}
	// git add falla con una ruta que no tiene nada.
	if !slices.ContainsFunc(changes, func(file string) bool { return strings.HasPrefix(file, dir+"/") }) {
		return "", nil
	}
	if _, err := l.git(ctx, "--literal-pathspecs", "add", "-A", "--", dir); err != nil {
		return "", err
	}
	// diff --quiet sale con 1 si hay algo preparado.
	_, err = l.git(ctx, "--literal-pathspecs", "diff", "--cached", "--quiet", "--", dir)
	switch {
	case err == nil:
		return "", nil
	case !isExit1(err):
		return "", err
	}
	if _, err := l.git(ctx, "--literal-pathspecs", "commit", "-q", "-m", msg, "--", dir); err != nil {
		return "", err
	}
	return l.RevParse(ctx, "HEAD")
}

// ResetTo deja la rama, el índice y el árbol en sha, para descartar lo que no se ha subido. No baja
// de lo publicado: si HEAD está separado, si origin no tiene la rama (según el último Fetch o push)
// o si origin/<rama> no está en la historia de sha, da un error sin tocar nada. No borra los
// ficheros sin seguir (ver Clean).
func (l *Local) ResetTo(ctx context.Context, sha string) error {
	what := "volver a " + sha
	branch, err := l.HeadBranch(ctx)
	if err != nil {
		return err
	}
	if branch == "" {
		return fmt.Errorf("%s: HEAD está separado", what)
	}
	published := "refs/remotes/origin/" + branch
	known, err := l.HasCommit(ctx, published)
	if err != nil {
		return err
	}
	if !known {
		return fmt.Errorf("%s: la rama %s no está en origin", what, branch)
	}
	commit, err := l.RevParse(ctx, sha)
	if err != nil {
		return err
	}
	above, err := l.IsAncestor(ctx, published, commit)
	if err != nil {
		return err
	}
	if !above {
		return fmt.Errorf("%s: queda por debajo de lo publicado en origin/%s o fuera de su historia", what, branch)
	}
	_, err = l.git(ctx, "reset", "-q", "--hard", commit, "--")
	return err
}

// Clean tira los cambios sin commitear: los de los ficheros seguidos, preparados o no, y los
// ficheros y carpetas sin seguir. Los ignorados se quedan (node_modules, target...). Con un merge a
// medias da un error sin tocar nada: se termina o se deshace con git-manager.
func (l *Local) Clean(ctx context.Context) error {
	if err := l.requireNoMerge(ctx, "limpiar los cambios"); err != nil {
		return err
	}
	// reset --hard y no checkout -- ., que deja lo preparado con git add, y la sesión siguiente lo
	// commitearía.
	if _, err := l.git(ctx, "reset", "-q", "--hard"); err != nil {
		return err
	}
	// clean sin -f: nada se fuerza.
	_, err := l.git(ctx, "-c", "clean.requireForce=false", "clean", "-q", "-d")
	return err
}

// requireNoMerge da un error que empieza por what si hay un merge a medias.
func (l *Local) requireNoMerge(ctx context.Context, what string) error {
	merging, err := l.MergeInProgress(ctx)
	if err != nil {
		return err
	}
	if merging {
		return errors.New(what + ": hay un merge a medias")
	}
	return nil
}
