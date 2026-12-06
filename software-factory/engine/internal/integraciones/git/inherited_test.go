package git

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// otherRepo crea un repositorio con un commit, el que no debe tocar el Repo, y devuelve su .git y
// su HEAD.
func otherRepo(t *testing.T) (gitDir, head string) {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "otro")
	setupGit(t, t.TempDir(), "init", "-q", dir)
	commit(t, dir, "del otro", nil)
	return filepath.Join(dir, ".git"), setupGit(t, dir, "rev-parse", "HEAD")
}

// La lista es la de git más GIT_NAMESPACE: si un git nuevo añade variables, falla y avisa de que
// hay que ponerlas.
func TestInheritedRepoVarsAreGits(t *testing.T) {
	want := strings.Fields(setupGit(t, t.TempDir(), "rev-parse", "--local-env-vars"))
	if diff := cmp.Diff(append(want, "GIT_NAMESPACE"), inheritedRepoVars()); diff != "" {
		t.Errorf("variables (-git +inheritedRepoVars):\n%s", diff)
	}
}

func TestClearInheritedRepo(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	gitDir, otherHead := otherRepo(t)
	t.Setenv("GIT_DIR", gitDir)
	t.Setenv("GIT_INDEX_FILE", filepath.Join(gitDir, "index"))

	cleared, err := ClearInheritedRepo()
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]string{"GIT_DIR", "GIT_INDEX_FILE"}, cleared); diff != "" {
		t.Errorf("quitadas (-quiere +hay):\n%s", diff)
	}
	if _, err := r.(*repo).git(ctx, "commit", "--allow-empty", "-q", "-m", "del clon"); err != nil {
		t.Fatal(err)
	}
	if subject := setupGit(t, dir, "log", "-1", "--format=%s"); subject != "del clon" {
		t.Errorf("último commit del clon = %q, se esperaba «del clon»", subject)
	}
	requireUntouched(t, gitDir, otherHead)
	requireOnlyDev(t, dir)
}

func TestRepoRefusesInheritedRepo(t *testing.T) {
	gitDir, otherHead := otherRepo(t)
	r := Open(proc.New(), t.TempDir(), dev, fakeToken, author)
	t.Setenv("GIT_DIR", gitDir)
	t.Setenv("GIT_CONFIG_PARAMETERS", "'http.extraheader'='Authorization: Basic secreto'")

	_, err := r.(*repo).git(t.Context(), "commit", "--allow-empty", "-q", "-m", "del clon")
	var remoteErr *RemoteError
	if err == nil || errors.As(err, &remoteErr) || errors.Is(err, ErrLimit) {
		t.Fatalf("err = %v, se esperaba un error sin clase", err)
	}
	if msg := err.Error(); !strings.Contains(msg, "GIT_CONFIG_PARAMETERS") || strings.Contains(msg, "secreto") || strings.Contains(msg, gitDir) {
		t.Errorf("el error tiene que nombrar la variable y no llevar su valor: %q", msg)
	}
	if _, err := ClearInheritedRepo(); err != nil {
		t.Fatal(err)
	}
	requireUntouched(t, gitDir, otherHead)
}

// requireUntouched falla si el repositorio de gitDir no sigue en head o tiene cambios.
func requireUntouched(t *testing.T, gitDir, head string) {
	t.Helper()
	dir := filepath.Dir(gitDir)
	if got := setupGit(t, dir, "rev-parse", "HEAD"); got != head {
		t.Errorf("el otro repositorio está en %s, se esperaba %s", got, head)
	}
	if status := setupGit(t, dir, "status", "--porcelain"); status != "" {
		t.Errorf("el otro repositorio tiene cambios:\n%s", status)
	}
}
