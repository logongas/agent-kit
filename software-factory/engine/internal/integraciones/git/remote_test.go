package git

import (
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
)

// detachedCommit deja en el clon de r, en dir, un commit vacío sobre origin/issue-3, con HEAD
// separado.
func detachedCommit(t *testing.T, r Repo, dir string) {
	t.Helper()
	if err := r.Detach(t.Context(), "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	setupGit(t, dir, "commit", "--allow-empty", "-q", "-m", "trabajo del clon")
}

// Otro clon sube antes a issue-3: con su commit sin traer (fetch first) y ya traído
// (non-fast-forward), el push no es de avance rápido.
func TestPushRejected(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	detachedCommit(t, r, dir)
	other := advance(t, work, "issue-3", "issue-3", nil)

	for _, when := range []string{"sin traer", "traído"} {
		var refused *PushRefusedError
		if err := r.Push(ctx, "HEAD", "issue-3"); !errors.Is(err, ErrRejected) || errors.As(err, &refused) {
			t.Errorf("push con el commit de otro %s: err = %v, se esperaba ErrRejected", when, err)
		}
		if err := r.Fetch(ctx, "origin"); err != nil {
			t.Fatal(err)
		}
	}
	if got := setupGit(t, origin, "rev-parse", "refs/heads/issue-3"); got != other {
		t.Errorf("issue-3 en origin = %s, se esperaba el commit del otro clon %s", got, other)
	}
}

// Un hook pre-receive que rehúsa el push, como una protección de rama de GitHub. Escribe más líneas
// de las que guarda proc.ExitError: el mensaje sale entero igual.
func TestPushRefused(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	var hook strings.Builder
	hook.WriteString("echo 'error: GH006: Protected branch update failed for refs/heads/issue-3.' >&2\n")
	for i := range 30 {
		fmt.Fprintf(&hook, "echo 'línea %d' >&2\n", i)
	}
	hook.WriteString("exit 1\n")
	writeScript(t, filepath.Join(origin, "hooks", "pre-receive"), hook.String())
	r, dir := cloneOrigin(t, origin)
	detachedCommit(t, r, dir)

	err := r.Push(ctx, "HEAD", "issue-3")
	var refused *PushRefusedError
	if !errors.As(err, &refused) || errors.Is(err, ErrRejected) {
		t.Fatalf("push rehusado por un hook: err = %v, se esperaba *PushRefusedError", err)
	}
	if refused.Branch != "issue-3" {
		t.Errorf("Branch = %q", refused.Branch)
	}
	lines := strings.Split(refused.Msg, "\n")
	if len(lines) != 32 || lines[0] != "error: GH006: Protected branch update failed for refs/heads/issue-3." ||
		lines[30] != "línea 29" || lines[31] != "pre-receive hook declined" {
		t.Errorf("Msg = %q, se esperaban las líneas del hook y el motivo", refused.Msg)
	}
}

// Push sube un SHA que no es la punta de ninguna rama local, y RemoteSHA lo ve.
func TestPushSHAAndRemoteSHA(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	detachedCommit(t, r, dir)
	sha := setupGit(t, dir, "rev-parse", "HEAD")
	if err := r.SwitchDev(ctx); err != nil {
		t.Fatal(err)
	}
	if got, err := r.RemoteSHA(ctx, "issue-9"); err != nil || got != "" {
		t.Errorf("RemoteSHA de una rama que no existe = %q, %v; se esperaba \"\"", got, err)
	}
	if err := r.Push(ctx, sha, "issue-9"); err != nil {
		t.Fatal(err)
	}
	if got := setupGit(t, origin, "rev-parse", "refs/heads/issue-9"); got != sha {
		t.Errorf("issue-9 en origin = %s, se esperaba %s", got, sha)
	}
	if got, err := r.RemoteSHA(ctx, "issue-9"); err != nil || got != sha {
		t.Errorf("RemoteSHA = %q, %v; se esperaba %s", got, err, sha)
	}
	requireOnlyDev(t, dir)
}

// ls-remote casa también con refs que acaban igual: RemoteSHA solo da la de la rama.
func TestRemoteSHAIsThatBranch(t *testing.T) {
	origin, work := newOrigin(t)
	advance(t, work, dev, "otra/refs/heads/issue-9", nil)
	r, _ := cloneOrigin(t, origin)
	if got, err := r.RemoteSHA(t.Context(), "issue-9"); err != nil || got != "" {
		t.Errorf("RemoteSHA = %q, %v; se esperaba \"\"", got, err)
	}
}

func TestDeleteRemoteBranch(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	for range 2 {
		if err := r.DeleteRemoteBranch(ctx, "issue-3"); err != nil {
			t.Fatal(err)
		}
		if refs := setupGit(t, origin, "for-each-ref", "refs/heads/issue-3"); refs != "" {
			t.Errorf("issue-3 sigue en origin: %q", refs)
		}
	}
	if refs := setupGit(t, dir, "for-each-ref", "refs/remotes/origin/issue-3"); refs != "" {
		t.Errorf("origin/issue-3 sigue en el clon: %q", refs)
	}
}

func TestUnreachableOriginIsRemoteError(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	setupGit(t, dir, "remote", "set-url", "origin", unreachable)
	var remoteErr *RemoteError
	if err := r.Push(ctx, "HEAD", "issue-3"); !errors.As(err, &remoteErr) {
		t.Errorf("Push: err = %v, se esperaba *RemoteError", err)
	}
	if _, err := r.RemoteSHA(ctx, "issue-3"); !errors.As(err, &remoteErr) {
		t.Errorf("RemoteSHA: err = %v, se esperaba *RemoteError", err)
	}
	if err := r.DeleteRemoteBranch(ctx, "issue-3"); !errors.As(err, &remoteErr) {
		t.Errorf("DeleteRemoteBranch: err = %v, se esperaba *RemoteError", err)
	}
}

// El remoto sandbox-x lleva el refspec por defecto, con +: FetchSandbox trae su issue-3 sin crear ni
// mover ninguna ref, también después de que el sandbox la haya llevado a un commit anterior.
func TestFetchSandbox(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	box := filepath.Join(t.TempDir(), "sandbox")
	setupGit(t, dir, "clone", "-q", "--branch", "issue-3", origin, box)
	commit(t, box, "sesión 1", map[string]string{"s.txt": "1\n"})
	commit(t, box, "sesión 2", map[string]string{"s.txt": "2\n"})
	setupGit(t, dir, "remote", "add", "sandbox-x", box)
	if refspec := setupGit(t, dir, "config", "remote.sandbox-x.fetch"); !strings.HasPrefix(refspec, "+") {
		t.Fatalf("refspec de sandbox-x = %q, se esperaba el de por defecto, con +", refspec)
	}
	refs := setupGit(t, dir, "for-each-ref")

	for _, step := range []string{"con commits", "tras el descarte"} {
		got, err := r.FetchSandbox(ctx, "x", "issue-3")
		if err != nil {
			t.Fatalf("%s: %v", step, err)
		}
		if want := setupGit(t, box, "rev-parse", "HEAD"); got != want {
			t.Errorf("%s: FetchSandbox = %s, se esperaba %s", step, got, want)
		}
		if after := setupGit(t, dir, "for-each-ref"); after != refs {
			t.Errorf("%s: las refs del clon han cambiado:\nantes:\n%s\ndespués:\n%s", step, refs, after)
		}
		if sandboxRefs := setupGit(t, dir, "for-each-ref", "refs/remotes/sandbox-x/"); sandboxRefs != "" {
			t.Errorf("%s: hay refs del sandbox: %q", step, sandboxRefs)
		}
		setupGit(t, box, "reset", "-q", "--hard", "HEAD~1")
	}
}
