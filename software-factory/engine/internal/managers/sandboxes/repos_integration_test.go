//go:build integration

package sandboxes

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// hostRepos son los repositorios del host de una prueba: un bare que hace de GitHub, un clon
// auxiliar desde el que se sube a él y ws, el clon del Engine: su única rama local es develop y
// issue-1 solo está como origin/issue-1.
type hostRepos struct {
	origin, seed, ws string
}

// newHostRepos prepara en t.TempDir() develop con f.txt y un .gitignore que ignora node_modules,
// e issue-1 con un commit más.
func newHostRepos(t *testing.T) *hostRepos {
	t.Helper()
	base := t.TempDir()
	h := &hostRepos{
		origin: filepath.Join(base, "origin.git"),
		seed:   filepath.Join(base, "seed"),
		ws:     filepath.Join(base, "ws"),
	}
	hostGit(t, base, "init", "-q", "--bare", "-b", "develop", h.origin)
	hostGit(t, base, "init", "-q", "-b", "develop", h.seed)
	writeFile(t, filepath.Join(h.seed, ".gitignore"), "node_modules/\n")
	writeFile(t, filepath.Join(h.seed, "f.txt"), "base\n")
	hostGit(t, h.seed, "add", "-A")
	hostGit(t, h.seed, "commit", "-q", "-m", "inicio")
	hostGit(t, h.seed, "remote", "add", "origin", h.origin)
	hostGit(t, h.seed, "push", "-q", "origin", "develop")
	hostGit(t, h.seed, "switch", "-q", "-c", "issue-1")
	writeFile(t, filepath.Join(h.seed, "issue.txt"), "issue-1\n")
	hostGit(t, h.seed, "add", "-A")
	hostGit(t, h.seed, "commit", "-q", "-m", "issue-1")
	hostGit(t, h.seed, "push", "-q", "origin", "issue-1")
	hostGit(t, base, "clone", "-q", "--branch", "develop", h.origin, h.ws)
	return h
}

// commitIssue hace en issue-1 un commit msg y lo sube, y lo trae a ws. Con rewrite, issue-1 se
// rehace desde develop, así que el commit nuevo no desciende del de antes. Devuelve el SHA de
// origin/issue-1 en ws.
func (h *hostRepos) commitIssue(t *testing.T, rewrite bool, msg string) string {
	t.Helper()
	hostGit(t, h.seed, "switch", "-q", "issue-1")
	if rewrite {
		// Sin forzar el push: se borra la rama en el bare y se sube la nueva.
		hostGit(t, h.seed, "reset", "-q", "--hard", "develop")
		hostGit(t, h.seed, "push", "-q", "origin", "--delete", "issue-1")
	}
	writeFile(t, filepath.Join(h.seed, "issue.txt"), msg+"\n")
	hostGit(t, h.seed, "add", "-A")
	hostGit(t, h.seed, "commit", "-q", "-m", msg)
	hostGit(t, h.seed, "push", "-q", "origin", "issue-1")
	return h.fetch(t, "refs/remotes/origin/issue-1")
}

// commitDevelop hace en develop un commit que cambia f.txt y añade g.txt, lo sube y lo trae a ws. Devuelve el
// SHA de origin/develop en ws.
func (h *hostRepos) commitDevelop(t *testing.T) string {
	t.Helper()
	hostGit(t, h.seed, "switch", "-q", "develop")
	writeFile(t, filepath.Join(h.seed, "f.txt"), "develop\n")
	writeFile(t, filepath.Join(h.seed, "g.txt"), "develop\n")
	hostGit(t, h.seed, "add", "-A")
	hostGit(t, h.seed, "commit", "-q", "-m", "develop")
	hostGit(t, h.seed, "push", "-q", "origin", "develop")
	return h.fetch(t, "refs/remotes/origin/develop")
}

// fetch trae origin a ws, como el fetch del Engine, y devuelve el SHA de ref en ws.
func (h *hostRepos) fetch(t *testing.T, ref string) string {
	t.Helper()
	hostGit(t, h.ws, "fetch", "-q", "--prune", "origin")
	return h.sha(t, ref)
}

// sha devuelve el SHA de ref en ws.
func (h *hostRepos) sha(t *testing.T, ref string) string {
	t.Helper()
	return hostGit(t, h.ws, "rev-parse", ref)
}

// hostGit lanza git args en dir, sin la configuración de quien lanza la prueba, y devuelve su
// salida sin el salto de línea final.
func hostGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	res, err := proc.New().Run(t.Context(), proc.Cmd{
		Name: "git",
		Args: args,
		Dir:  dir,
		Env: []string{
			"LC_ALL=C", "GIT_CONFIG_GLOBAL=/dev/null", "GIT_CONFIG_NOSYSTEM=1",
			"GIT_AUTHOR_NAME=prueba", "GIT_AUTHOR_EMAIL=prueba@localhost",
			"GIT_COMMITTER_NAME=prueba", "GIT_COMMITTER_EMAIL=prueba@localhost",
		},
		Limit: time.Minute,
		Grace: time.Second,
	})
	if err != nil {
		t.Fatalf("git %v en %s: %v\n%s", args, dir, err, res.Stderr)
	}
	return strings.TrimSpace(string(res.Stdout))
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}
