package git

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

func (r *repo) MergeConflicts(ctx context.Context, ours, theirs string) ([]string, error) {
	// Con -z y sin los mensajes, la salida es el árbol y los ficheros en conflicto. Con --name-only
	// git ya lista cada fichero una sola vez, aunque tenga varias entradas en conflicto.
	args := []string{"merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", ours, theirs}
	res, err := r.runGit(ctx, r.dir, args...)
	if err == nil {
		return nil, nil
	}
	// Un rev que no existe también sale con 1, pero sin escribir nada.
	if isExit1(err) && len(res.Stdout) > 0 {
		return splitNUL(res.Stdout)[1:], nil
	}
	return nil, cmdError(command(args), false, res, err)
}

func (r *repo) Merge(ctx context.Context, rev, msg string) error {
	_, err := r.git(ctx, "merge", "--no-ff", "-m", msg, rev)
	return err
}

func (r *repo) MergeAbort(ctx context.Context) error {
	_, err := r.git(ctx, "merge", "--abort")
	return err
}

func (r *repo) MergeInProgress() bool {
	_, err := os.Stat(filepath.Join(r.dir, ".git", "MERGE_HEAD"))
	return err == nil
}

func (r *repo) SquashCommit(ctx context.Context, rev, msg string, extra map[string][]byte) (string, error) {
	what := "squash de " + rev
	if err := r.requireDev(ctx, what); err != nil {
		return "", err
	}
	if _, err := r.git(ctx, "merge", "--squash", rev); err != nil {
		return "", err
	}
	// Se mira antes de escribir los extra: si no hay nada que fusionar, no queda nada que deshacer.
	_, err := r.git(ctx, "diff", "--cached", "--quiet")
	if err == nil {
		return "", fmt.Errorf("%s: %w", what, ErrEmptySquash)
	}
	if !isExit1(err) {
		return "", err
	}
	if err := r.addExtra(ctx, extra); err != nil {
		return "", fmt.Errorf("%s: %w", what, err)
	}
	if _, err := r.git(ctx, "commit", "-q", "-m", msg); err != nil {
		return "", err
	}
	return r.RevParse(ctx, "HEAD")
}

// addExtra escribe extra (ruta desde la raíz del clon → contenido) en el árbol y lo añade al índice.
// Va por os.Root: la ruta sale de una carpeta que han hecho los agentes, y un enlace simbólico en
// ella no puede llevar la escritura fuera del clon.
func (r *repo) addExtra(ctx context.Context, extra map[string][]byte) error {
	if len(extra) == 0 {
		return nil
	}
	root, err := os.OpenRoot(r.dir)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	paths := make([]string, 0, len(extra))
	for path, content := range extra {
		if err := root.MkdirAll(filepath.Dir(path), 0o750); err != nil {
			return err
		}
		if err := root.WriteFile(path, content, 0o600); err != nil {
			return err
		}
		paths = append(paths, path)
	}
	// update-index y no add: add sale con error si el .gitignore del proyecto ignora la ruta, y su
	// -f está prohibido (nada se fuerza).
	_, err = r.git(ctx, append([]string{"update-index", "--add", "--"}, paths...)...)
	return err
}

func (r *repo) ConflictMarkers(ctx context.Context, rev string, files []string) ([]string, error) {
	if len(files) == 0 {
		return nil, nil
	}
	blobs, err := r.blobs(ctx, rev, files)
	if err != nil {
		return nil, err
	}
	var found []string
	for _, file := range files {
		oid, ok := blobs[file]
		if !ok {
			continue
		}
		content, err := r.git(ctx, "cat-file", "blob", oid)
		if err != nil {
			return nil, err
		}
		for _, line := range conflictBlocks(content) {
			found = append(found, file+":"+strconv.Itoa(line))
		}
	}
	return found, nil
}

// blobs devuelve el objeto de cada uno de files que es un fichero en el commit rev; los que no están
// (los ha borrado el issue) o son carpetas no salen. Un rev que no existe es error.
func (r *repo) blobs(ctx context.Context, rev string, files []string) (map[string]string, error) {
	// ls-tree toma las rutas tal cual, sin comodines. Con -r una carpeta sale con lo que tiene
	// dentro, que no es ninguno de files.
	out, err := r.git(ctx, append([]string{"ls-tree", "-r", "-z", rev, "--"}, files...)...)
	if err != nil {
		return nil, err
	}
	blobs := map[string]string{}
	for _, entry := range splitNUL(out) {
		// "<modo> <tipo> <objeto>\t<ruta>"
		meta, path, _ := strings.Cut(entry, "\t")
		if fields := strings.Fields(meta); len(fields) == 3 && fields[1] == "blob" {
			blobs[path] = fields[2]
		}
	}
	return blobs, nil
}

// conflictBlocks devuelve la línea (desde 1) en que empieza cada bloque de conflicto completo de
// content: una línea que empieza por "<<<<<<< ", después una "=======" y después una que empieza
// por ">>>>>>> ", en ese orden (especificación §6.7). Una "=======" suelta, como el subrayado de un
// título de Markdown, no lo es.
func conflictBlocks(content []byte) []int {
	var starts []int
	start, separated := 0, false
	n := 0
	for line := range strings.Lines(string(content)) {
		n++
		line = strings.TrimRight(line, "\r\n")
		switch {
		case strings.HasPrefix(line, "<<<<<<< "):
			start, separated = n, false
		case start > 0 && line == "=======":
			separated = true
		case separated && strings.HasPrefix(line, ">>>>>>> "):
			starts = append(starts, start)
			start, separated = 0, false
		}
	}
	return starts
}
