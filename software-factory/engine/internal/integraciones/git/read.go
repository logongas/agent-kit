package git

import (
	"bytes"
	"context"
	"fmt"
	"path/filepath"
	"strconv"
	"strings"
)

// Las lecturas de Local, que no cambian ni el árbol ni las refs.

// OriginURL devuelve la URL del remoto origin del clon. Sin origin, o con el clon roto, da error
// (sin origin, uno que lo dice).
func (w *workdir) OriginURL(ctx context.Context) (string, error) {
	// Con --local, fuera de un repositorio da 128 y no 1: el 1 es solo la clave que no está.
	out, err := w.git(ctx, "config", "--local", "--get", "remote.origin.url")
	if isExit1(err) {
		return "", fmt.Errorf("el clon no tiene remoto origin: %w", err)
	}
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

// RevParse devuelve el SHA del commit al que apunta rev. Un rev que no existe es error.
func (w *workdir) RevParse(ctx context.Context, rev string) (string, error) {
	out, err := w.git(ctx, "rev-parse", "--verify", rev+"^{commit}")
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

// IsAncestor dice si el commit a está en la historia de b (también si son el mismo). Un rev que
// no existe es error.
func (w *workdir) IsAncestor(ctx context.Context, a, b string) (bool, error) {
	_, err := w.git(ctx, "merge-base", "--is-ancestor", a, b)
	if isExit1(err) {
		return false, nil
	}
	return err == nil, err
}

// HasCommit dice si el clon tiene el commit rev, un SHA o una ref. Que no lo tenga no es error:
// tras un Fetch, un commit que el clon no tiene no está en la historia de ninguna rama de origin, y
// una ref que no tiene es una rama que no existe.
func (w *workdir) HasCommit(ctx context.Context, rev string) (bool, error) {
	_, err := w.git(ctx, "rev-parse", "--verify", "--quiet", rev+"^{commit}")
	if isExit1(err) {
		return false, nil
	}
	return err == nil, err
}

// Log devuelve los commits de rng (p. ej. "a..b"), del más nuevo al más viejo.
func (w *workdir) Log(ctx context.Context, rng string) ([]Commit, error) {
	out, err := w.git(ctx, "log", "--format=%H %s", rng, "--")
	if err != nil {
		return nil, err
	}
	var commits []Commit
	for line := range strings.Lines(string(out)) {
		sha, subject, _ := strings.Cut(strings.TrimSuffix(line, "\n"), " ")
		commits = append(commits, Commit{SHA: sha, Subject: subject})
	}
	return commits, nil
}

// DiffStat devuelve el diff --stat de rng (p. ej. "a...b"), con líneas de hasta 200 columnas;
// "" si no hay cambios.
func (w *workdir) DiffStat(ctx context.Context, rng string) (string, error) {
	// --stat=200 es el ancho: con el de por defecto (80) git abrevia con ... las rutas largas. Va a
	// un comentario: las rutas con letras que no son ASCII salen tal cual, no entre comillas y con
	// escapes octales.
	out, err := w.git(ctx, "-c", "core.quotePath=false", "diff", "--stat=200", rng, "--")
	return string(out), err
}

// ChangedFiles devuelve las rutas que cambian de from a to. Un fichero renombrado sale con su
// ruta vieja y con la nueva.
func (w *workdir) ChangedFiles(ctx context.Context, from, to string) ([]string, error) {
	// Sin renombrados: con ellos, un fichero que se mueve solo sale con su ruta nueva, y quien
	// mira los ficheros prohibidos no vería que sale de su sitio.
	out, err := w.git(ctx, "diff", "--name-only", "--no-renames", "-z", from, to, "--")
	if err != nil {
		return nil, err
	}
	return splitNUL(out), nil
}

// HasFile dice si path (un fichero o una carpeta) existe en el commit rev. Un rev que no existe
// es error.
func (w *workdir) HasFile(ctx context.Context, rev, path string) (bool, error) {
	// cat-file -e sale con 128 tanto si falta el fichero como si falta rev: rev se mira antes.
	commit, err := w.RevParse(ctx, rev)
	if err != nil {
		return false, err
	}
	_, err = w.git(ctx, "cat-file", "-e", commit+":"+path)
	if isExitError(err) {
		return false, nil
	}
	return err == nil, err
}

// Dirs devuelve las carpetas que hay justo dentro de path en el commit rev, con su ruta desde la
// raíz del repositorio; ninguna si path no existe. Un rev que no existe es error.
func (w *workdir) Dirs(ctx context.Context, rev, path string) ([]string, error) {
	// Con la barra final, ls-tree lista lo que hay dentro de path; sin ella, path mismo.
	out, err := w.git(ctx, "ls-tree", "-d", "--name-only", "-z", rev, "--", strings.TrimSuffix(path, "/")+"/")
	if err != nil {
		return nil, err
	}
	return splitNUL(out), nil
}

// splitNUL parte la salida de una orden con -z.
func splitNUL(out []byte) []string {
	var parts []string
	for part := range bytes.SplitSeq(out, []byte{0}) {
		if len(part) > 0 {
			parts = append(parts, string(part))
		}
	}
	return parts
}

// RemoteSHA es Local.RemoteSHA sin clon: el SHA de la rama branch del repositorio url, o "" si no
// existe. Un fallo de red o de autenticación es *RemoteError.
func RemoteSHA(ctx context.Context, run Runner, url, branch string, token Token) (string, error) {
	// Desde la raíz, que no es de ningún repositorio: git no toma la configuración del que haya donde
	// corre el Engine.
	w := newWorkdir(run, string(filepath.Separator), token, Author{})
	return w.lsRemote(ctx, url, branch)
}

// RemoteSHA devuelve el SHA de la rama branch en origin, o "" si no existe. Un fallo de red o de
// autenticación es *RemoteError.
func (w *workdir) RemoteSHA(ctx context.Context, branch string) (string, error) {
	return w.lsRemote(ctx, "origin", branch)
}

// lsRemote es el SHA de la rama branch de remote (un nombre de remoto o una URL), o "" si no existe.
func (w *workdir) lsRemote(ctx context.Context, remote, branch string) (string, error) {
	ref := "refs/heads/" + branch
	out, err := w.remote(ctx, "ls-remote", "--", remote, ref)
	if err != nil {
		return "", err
	}
	// El patrón de ls-remote casa con el final de la ref: refs/heads/x/refs/heads/<rama> también sale.
	for line := range strings.Lines(string(out)) {
		sha, name, _ := strings.Cut(strings.TrimSuffix(line, "\n"), "\t")
		if name == ref {
			return sha, nil
		}
	}
	return "", nil
}

// ConflictMarkers devuelve "fichero:línea" del inicio de cada bloque de conflicto completo de
// files en el commit rev, sin tocar el árbol. Un fichero que no está en rev no tiene bloques. Con
// algún fichero, un rev que no existe es error.
func (w *workdir) ConflictMarkers(ctx context.Context, rev string, files []string) ([]string, error) {
	if len(files) == 0 {
		return nil, nil
	}
	blobs, err := w.blobs(ctx, rev, files)
	if err != nil {
		return nil, err
	}
	var found []string
	for _, file := range files {
		oid, ok := blobs[file]
		if !ok {
			continue
		}
		content, err := w.git(ctx, "cat-file", "blob", oid)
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
func (w *workdir) blobs(ctx context.Context, rev string, files []string) (map[string]string, error) {
	// ls-tree toma las rutas tal cual, sin comodines. Con -r una carpeta sale con lo que tiene
	// dentro, que no es ninguno de files.
	out, err := w.git(ctx, append([]string{"ls-tree", "-r", "-z", rev, "--"}, files...)...)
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
// por ">>>>>>> ", en ese orden. Una "=======" suelta, como el subrayado de un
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
