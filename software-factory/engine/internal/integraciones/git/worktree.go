package git

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Lo de Local para el worktree de un issue en el que ha trabajado un agente: puede haber cambiado
// de rama, separado HEAD o dejado algo a medias.

// Worktree es una carpeta de trabajo del repositorio.
type Worktree struct {
	Dir    string // su ruta, sin enlaces simbólicos
	Branch string // la rama que tiene, o "" con HEAD separado
}

// Worktrees son las carpetas de trabajo del repositorio de l: la principal la primera y después las
// demás, también las que se han borrado a mano sin quitarlas de git.
func (l *Local) Worktrees(ctx context.Context) ([]Worktree, error) {
	out, err := l.git(ctx, "worktree", "list", "--porcelain", "-z")
	if err != nil {
		return nil, err
	}
	var all []Worktree
	// Un campo por NUL; cada carpeta empieza por "worktree <ruta>".
	for _, field := range splitNUL(out) {
		key, value, _ := strings.Cut(field, " ")
		switch {
		case key == "worktree":
			all = append(all, Worktree{Dir: value})
		case key == "branch" && len(all) > 0:
			all[len(all)-1].Branch = strings.TrimPrefix(value, "refs/heads/")
		}
	}
	return all, nil
}

// Las operaciones de git que se pueden quedar a medias, las de InProgress.
const (
	OpMerge      = "merge"
	OpRebase     = "rebase"      // también git am
	OpCherryPick = "cherry-pick" // también un revert o una secuencia de cherry-pick
	OpBisect     = "bisect"
)

// InProgress es la operación de git a medias en la carpeta, o "" si no hay ninguna.
func (l *Local) InProgress(ctx context.Context) (string, error) {
	// El orden importa: un rebase a medias puede tener también un CHERRY_PICK_HEAD.
	marks := []struct{ name, op string }{
		{"rebase-merge", OpRebase},
		{"rebase-apply", OpRebase},
		{"MERGE_HEAD", OpMerge},
		{"CHERRY_PICK_HEAD", OpCherryPick},
		{"REVERT_HEAD", OpCherryPick},
		{"sequencer", OpCherryPick},
		{"BISECT_LOG", OpBisect},
	}
	args := []string{"rev-parse", "--path-format=absolute"}
	for _, m := range marks {
		args = append(args, "--git-path", m.name)
	}
	out, err := l.git(ctx, args...)
	if err != nil {
		return "", err
	}
	paths := strings.Split(strings.TrimSuffix(string(out), "\n"), "\n")
	if len(paths) != len(marks) {
		return "", fmt.Errorf("mirar si hay algo a medias: git da %d rutas y no %d", len(paths), len(marks))
	}
	for i, p := range paths {
		switch _, err := os.Stat(p); {
		case err == nil:
			return marks[i].op, nil
		case !errors.Is(err, fs.ErrNotExist):
			return "", fmt.Errorf("mirar si hay algo a medias: %w", err)
		}
	}
	return "", nil
}

// Switch deja la carpeta en la rama local branch, sin nada a medias ni cambios sin commitear: es
// para descartar lo que deja un agente que ha cambiado de rama o ha separado HEAD. Olvida la
// operación a medias (también un merge), tira los cambios y los ficheros sin seguir (los ignorados
// se quedan) y cambia de rama. No mueve ninguna rama ni borra commits (para volver a un commit,
// ResetTo). Sin la rama local, la crea desde origin/<branch>.
func (l *Local) Switch(ctx context.Context, branch string) error {
	if err := l.quit(ctx); err != nil {
		return err
	}
	if _, err := l.git(ctx, "reset", "-q", "--hard"); err != nil {
		return err
	}
	known, err := l.HasCommit(ctx, "refs/heads/"+branch)
	if err != nil {
		return err
	}
	args := []string{"switch", "-q", "--no-guess", branch}
	if !known {
		args = []string{"switch", "-q", "-c", branch, "refs/remotes/origin/" + branch}
	}
	if _, err := l.git(ctx, args...); err != nil {
		// Un fichero sin seguir que la rama pisaría: se limpia y se vuelve a probar. No se limpia
		// antes, porque donde está HEAD puede no estar ignorado lo que la rama del issue sí ignora.
		if cleanErr := l.Clean(ctx); cleanErr != nil {
			return errors.Join(err, cleanErr)
		}
		if _, err := l.git(ctx, args...); err != nil {
			return err
		}
	}
	return l.Clean(ctx)
}

// quit olvida la operación a medias, sin tocar ninguna rama.
func (l *Local) quit(ctx context.Context) error {
	// Cada vuelta quita una: un rebase parado en un conflicto puede dejar además otra.
	for range 4 {
		op, err := l.InProgress(ctx)
		if err != nil || op == "" {
			return err
		}
		var commands [][]string
		switch op {
		case OpMerge:
			commands = [][]string{{"merge", "--quit"}}
		case OpRebase:
			// Un rebase-apply puede ser de un git am, que rebase --quit no olvida.
			commands = [][]string{{"rebase", "--quit"}, {"am", "--quit"}}
		case OpCherryPick:
			commands = [][]string{{"cherry-pick", "--quit"}, {"revert", "--quit"}}
		case OpBisect:
			// Con HEAD, se queda donde está en vez de volver a la rama de antes.
			commands = [][]string{{"bisect", "reset", "HEAD"}}
		}
		var errs []error
		for _, args := range commands {
			if _, err := l.git(ctx, args...); err != nil {
				errs = append(errs, err)
			}
		}
		if len(errs) == len(commands) {
			return errors.Join(errs...)
		}
	}
	return errors.New("cambiar de rama: no se puede olvidar la operación de git a medias")
}

// StageAll prepara (git add -A) todos los cambios y los ficheros sin seguir, no los ignorados, sin
// hacer el commit: es para que entre en el commit de un merge a medias lo que ha cambiado quien lo
// ha resuelto.
func (l *Local) StageAll(ctx context.Context) error {
	_, err := l.git(ctx, "add", "-A")
	return err
}

// MergeChanges son los ficheros del árbol de trabajo que no están ni como en HEAD ni como en rev,
// con su ruta desde la raíz. Con un merge de rev a medias son los que ha puesto quien lo resuelve:
// los demás llegan tal cual de uno de los dos lados. Cuenta lo preparado, lo sin preparar y lo sin
// seguir (no lo ignorado), y no toca el índice de la carpeta: compara con una copia.
func (l *Local) MergeChanges(ctx context.Context, rev string) (files []string, err error) {
	tree, err := l.workTree(ctx)
	if err != nil {
		return nil, err
	}
	fromHead, err := l.ChangedFiles(ctx, "HEAD", tree)
	if err != nil {
		return nil, err
	}
	fromRev, err := l.ChangedFiles(ctx, rev, tree)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(fromHead, func(f string) bool { return !slices.Contains(fromRev, f) }), nil
}

// workTree es el árbol de git con lo que hay ahora en la carpeta, hecho en una copia del índice.
func (l *Local) workTree(ctx context.Context) (tree string, err error) {
	out, err := l.git(ctx, "rev-parse", "--path-format=absolute", "--git-path", "index")
	if err != nil {
		return "", err
	}
	index := strings.TrimSuffix(string(out), "\n")
	dir, err := os.MkdirTemp("", "sf-index-")
	if err != nil {
		return "", fmt.Errorf("copiar el índice: %w", err)
	}
	defer func() { err = errors.Join(err, os.RemoveAll(dir)) }()
	copied := filepath.Join(dir, "index")
	if err := copyIndex(index, dir, filepath.Base(copied)); err != nil {
		return "", fmt.Errorf("copiar el índice: %w", err)
	}
	w := l.workdir
	w.env = append(slices.Clone(l.env), "GIT_INDEX_FILE="+copied)
	if _, err := w.git(ctx, "add", "-A"); err != nil {
		return "", err
	}
	out, err = w.git(ctx, "write-tree")
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

// copyIndex copia el índice from en la carpeta dir, con el nombre name y su misma fecha: con una
// posterior, git daría por no cambiado un fichero escrito en el mismo instante que el índice.
func copyIndex(from, dir, name string) (err error) {
	info, err := os.Stat(from)
	if err != nil {
		return err
	}
	data, err := os.ReadFile(filepath.Clean(from))
	if err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, root.Close()) }()
	if err := root.WriteFile(name, data, 0o600); err != nil {
		return err
	}
	return root.Chtimes(name, info.ModTime(), info.ModTime())
}
