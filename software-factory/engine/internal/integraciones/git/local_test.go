package git

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// newLocal clona con Local un origin de newOrigin y devuelve el Local del clon y la copia de trabajo
// de la persona.
func newLocal(t *testing.T) (clone *Local, work string) {
	t.Helper()
	origin, work := newOrigin(t)
	clone, _ = cloneOrigin(t, origin)
	return clone, work
}

// newWorktree es como newLocal, con el Local de un worktree del clon en issueBranch, como el que
// crea git-manager, y un .gitignore publicado que ignora *.log.
func newWorktree(t *testing.T) (wt *Local, dir string) {
	t.Helper()
	clone, _ := newLocal(t)
	dir = clone.dir + "-wt-" + issueBranch
	setupGit(t, clone.dir, "worktree", "add", "-q", "--no-track", "-b", issueBranch, dir, "origin/"+issueBranch)
	commit(t, dir, "ignorados", map[string]string{".gitignore": "*.log\n"})
	setupGit(t, dir, "push", "-q", "origin", "HEAD:refs/heads/"+issueBranch)
	return NewLocal(proc.New(), dir, fakeToken, author), dir
}

// startConflict deja en dir un merge a medias: README.md choca y otro.txt llega limpio.
func startConflict(t *testing.T, dir string) {
	t.Helper()
	setupGit(t, dir, "switch", "-q", "-c", "lado")
	commit(t, dir, "del lado", map[string]string{"README.md": "lado\n", "otro.txt": "otro\n"})
	setupGit(t, dir, "switch", "-q", issueBranch)
	commit(t, dir, "del issue", map[string]string{"README.md": "issue\n"})
	_, err := proc.New().Run(t.Context(), proc.Cmd{
		Name: realGit, Args: []string{"merge", "lado"}, Dir: dir,
		Env: environment("", Author{Name: "persona", Email: "persona@example.com"}),
	})
	if err == nil {
		t.Fatal("el merge de prueba no ha chocado")
	}
}

func changes(t *testing.T, l *Local) []string {
	t.Helper()
	files, err := l.WorkingChanges(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return files
}

func headBranch(t *testing.T, l *Local) string {
	t.Helper()
	branch, err := l.HeadBranch(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return branch
}

func TestLocalCloneAndFetch(t *testing.T) {
	ctx := t.Context()
	clone, work := newLocal(t)
	if got := headBranch(t, clone); got != dev {
		t.Errorf("HeadBranch = %q, se esperaba %q", got, dev)
	}
	requireOnlyDev(t, clone.dir)
	cfg, err := os.ReadFile(filepath.Clean(filepath.Join(clone.dir, ".git", "config")))
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{fakeAuth, "hooksPath"} {
		if strings.Contains(string(cfg), s) {
			t.Errorf("el clon guarda %q:\n%s", s, cfg)
		}
	}
	if u, err := clone.OriginURL(ctx); err != nil || !strings.HasSuffix(u, "origin.git") {
		t.Errorf("OriginURL = %q, %v", u, err)
	}

	commit(t, work, "avance", map[string]string{"b.txt": "b\n"})
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+dev)
	setupGit(t, work, "push", "-q", "origin", "--delete", issueBranch)
	want := setupGit(t, work, "rev-parse", "HEAD")
	if sha, err := clone.RemoteSHA(ctx, dev); err != nil || sha != want {
		t.Errorf("RemoteSHA = %q, %v; se esperaba %s", sha, err, want)
	}
	if err := clone.Fetch(ctx); err != nil {
		t.Fatal(err)
	}
	if sha, err := clone.RevParse(ctx, "origin/"+dev); err != nil || sha != want {
		t.Errorf("origin/develop = %q, %v; se esperaba %s", sha, err, want)
	}
	if branch, err := clone.RemoteIssueBranch(ctx, 3); err != nil || branch != "" {
		t.Errorf("RemoteIssueBranch tras borrarla = %q, %v", branch, err)
	}
}

func TestLocalCloneUnreachableIsRemoteError(t *testing.T) {
	l := NewLocal(proc.New(), filepath.Join(t.TempDir(), "clon"), fakeToken, author)
	var remoteErr *RemoteError
	if err := l.Clone(t.Context(), unreachable, dev); !errors.As(err, &remoteErr) {
		t.Errorf("err = %v, se esperaba *RemoteError", err)
	}
}

func TestHeadBranchInAWorktree(t *testing.T) {
	wt, dir := newWorktree(t)
	if got := headBranch(t, wt); got != issueBranch {
		t.Errorf("HeadBranch = %q, se esperaba %q", got, issueBranch)
	}
	setupGit(t, dir, "switch", "-q", "--detach")
	if got := headBranch(t, wt); got != "" {
		t.Errorf("HeadBranch con HEAD separado = %q", got)
	}
}

func TestRemoteIssueBranch(t *testing.T) {
	ctx := t.Context()
	clone, work := newLocal(t)
	// Ni la 30 ni una con guion son del issue 3.
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/issue_30_otra", "HEAD:refs/heads/issue-3")
	if err := clone.Fetch(ctx); err != nil {
		t.Fatal(err)
	}
	for n, want := range map[int]string{3: issueBranch, 30: "issue_30_otra", 4: ""} {
		if got, err := clone.RemoteIssueBranch(ctx, n); err != nil || got != want {
			t.Errorf("RemoteIssueBranch(%d) = %q, %v; se esperaba %q", n, got, err, want)
		}
	}
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/issue_3_segunda")
	if err := clone.Fetch(ctx); err != nil {
		t.Fatal(err)
	}
	got, err := clone.RemoteIssueBranch(ctx, 3)
	if got != "" || !errors.Is(err, ErrSeveralBranches) || !strings.Contains(err.Error(), issueBranch+", issue_3_segunda") {
		t.Errorf("RemoteIssueBranch con dos = %q, %v", got, err)
	}
}

func TestWorkingChanges(t *testing.T) {
	wt, dir := newWorktree(t)
	if files := changes(t, wt); files != nil {
		t.Errorf("WorkingChanges de un worktree limpio = %q", files)
	}
	writeFile(t, filepath.Join(dir, "README.md"), "cambiado\n")
	writeFile(t, filepath.Join(dir, "nueva", "con espacios y ñ.txt"), "x\n")
	writeFile(t, filepath.Join(dir, "nueva", "b.txt"), "x\n")
	writeFile(t, filepath.Join(dir, "traza.log"), "x\n")
	setupGit(t, dir, "mv", "src/a.txt", "src/z.txt")
	want := []string{"README.md", "src/a.txt", "src/z.txt", "nueva/b.txt", "nueva/con espacios y ñ.txt"}
	if diff := cmp.Diff(want, changes(t, wt)); diff != "" {
		t.Errorf("ficheros (-quiere +hay):\n%s", diff)
	}
}

func TestMergeHalfDone(t *testing.T) {
	ctx := t.Context()
	wt, dir := newWorktree(t)
	if merging, err := wt.MergeInProgress(ctx); err != nil || merging {
		t.Errorf("MergeInProgress = %v, %v; se esperaba false", merging, err)
	}
	startConflict(t, dir)
	head := setupGit(t, dir, "rev-parse", "HEAD")
	if merging, err := wt.MergeInProgress(ctx); err != nil || !merging {
		t.Errorf("MergeInProgress = %v, %v; se esperaba true", merging, err)
	}
	want := []string{"README.md", "otro.txt"}
	if diff := cmp.Diff(want, changes(t, wt)); diff != "" {
		t.Errorf("ficheros (-quiere +hay):\n%s", diff)
	}
	if _, err := wt.CommitAll(ctx, "restos", true); err == nil {
		t.Error("CommitAll con un merge a medias no ha dado error")
	}
	if err := wt.Clean(ctx); err == nil {
		t.Error("Clean con un merge a medias no ha dado error")
	}
	if got := setupGit(t, dir, "rev-parse", "HEAD"); got != head {
		t.Errorf("HEAD se ha movido a %s", got)
	}
	setupGit(t, dir, "rev-parse", "--verify", "MERGE_HEAD")
	if diff := cmp.Diff(want, changes(t, wt)); diff != "" {
		t.Errorf("el merge a medias ha cambiado (-quiere +hay):\n%s", diff)
	}
}

func TestCommitAll(t *testing.T) {
	ctx := t.Context()
	wt, dir := newWorktree(t)
	head := setupGit(t, dir, "rev-parse", "HEAD")
	if sha, err := wt.CommitAll(ctx, "restos", false); err != nil || sha != "" {
		t.Errorf("CommitAll sin cambios = %q, %v; se esperaba sin commit", sha, err)
	}
	if got := setupGit(t, dir, "rev-parse", "HEAD"); got != head {
		t.Errorf("HEAD se ha movido a %s", got)
	}

	writeFile(t, filepath.Join(dir, "README.md"), "cambiado\n")
	writeFile(t, filepath.Join(dir, "nuevo.txt"), "x\n")
	writeFile(t, filepath.Join(dir, "traza.log"), "x\n")
	sha, err := wt.CommitAll(ctx, "restos", false)
	if err != nil || sha != setupGit(t, dir, "rev-parse", "HEAD") || sha == head {
		t.Fatalf("CommitAll = %q, %v", sha, err)
	}
	got := setupGit(t, dir, "show", "--format=%s|%an|%ae|%cn|%ce", "--name-only", "HEAD")
	who := author.Name + "|" + author.Email
	if want := "restos|" + who + "|" + who + "\n\nREADME.md\nnuevo.txt"; got != want {
		t.Errorf("commit = %q, se esperaba %q", got, want)
	}

	empty, err := wt.CommitAll(ctx, "sin commits", true)
	if err != nil || empty == "" || empty == sha {
		t.Fatalf("CommitAll vacío = %q, %v", empty, err)
	}
	if got := setupGit(t, dir, "show", "--format=%s", "--name-only", "HEAD"); got != "sin commits" {
		t.Errorf("commit vacío = %q", got)
	}
}

// CommitDir solo se lleva lo de su carpeta: lo de fuera se queda como estaba, preparado o no.
func TestCommitDir(t *testing.T) {
	ctx := t.Context()
	wt, dir := newWorktree(t)
	head := setupGit(t, dir, "rev-parse", "HEAD")
	writeFile(t, filepath.Join(dir, "README.md"), "cambiado\n")
	writeFile(t, filepath.Join(dir, "fuera.txt"), "x\n")
	setupGit(t, dir, "add", "fuera.txt")
	if sha, err := wt.CommitDir(ctx, "notas", "planes/1-a"); err != nil || sha != "" {
		t.Errorf("CommitDir sin cambios en la carpeta = %q, %v; se esperaba sin commit", sha, err)
	}
	if got := setupGit(t, dir, "rev-parse", "HEAD"); got != head {
		t.Errorf("HEAD se ha movido a %s", got)
	}

	writeFile(t, filepath.Join(dir, "planes", "1-a", "notas.md"), "no me sale\n")
	sha, err := wt.CommitDir(ctx, "notas", "planes/1-a")
	if err != nil || sha != setupGit(t, dir, "rev-parse", "HEAD") || sha == head {
		t.Fatalf("CommitDir = %q, %v", sha, err)
	}
	if got := setupGit(t, dir, "show", "--format=%s", "--name-only", "HEAD"); got != "notas\n\nplanes/1-a/notas.md" {
		t.Errorf("commit = %q", got)
	}
	if diff := cmp.Diff([]string{"README.md", "fuera.txt"}, changes(t, wt)); diff != "" {
		t.Errorf("lo de fuera (-quiere +hay):\n%s", diff)
	}
}

// Ni los ganchos del repositorio ni los de un core.hooksPath de su configuración corren en el host.
func TestLocalRunsNoHooks(t *testing.T) {
	ctx := t.Context()
	wt, dir := newWorktree(t)
	hooks := t.TempDir()
	mark := filepath.Join(hooks, "ejecutado")
	for _, hook := range []string{"pre-commit", "post-commit", "post-checkout", "reference-transaction"} {
		writeScript(t, filepath.Join(hooks, hook), "touch '"+mark+"'\n")
	}
	setupGit(t, dir, "config", "core.hooksPath", hooks)
	head := setupGit(t, dir, "-c", "core.hooksPath=/dev/null", "rev-parse", "HEAD")

	writeFile(t, filepath.Join(dir, "nuevo.txt"), "x\n")
	if _, err := wt.CommitAll(ctx, "restos", false); err != nil {
		t.Fatal(err)
	}
	if err := wt.ResetTo(ctx, head); err != nil {
		t.Fatal(err)
	}
	if err := wt.Clean(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(mark); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("se ha ejecutado un gancho: %v", err)
	}
}

func TestResetTo(t *testing.T) {
	ctx := t.Context()
	wt, dir := newWorktree(t)
	published := setupGit(t, dir, "rev-parse", "HEAD")
	commit(t, dir, "uno", map[string]string{"uno.txt": "1\n"})
	one := setupGit(t, dir, "rev-parse", "HEAD")
	commit(t, dir, "dos", map[string]string{"dos.txt": "2\n"})

	// A un commit sin subir y después a lo publicado.
	for _, sha := range []string{one, published} {
		if err := wt.ResetTo(ctx, sha); err != nil {
			t.Fatal(err)
		}
		if got := setupGit(t, dir, "rev-parse", issueBranch); got != sha {
			t.Errorf("la rama está en %s, se esperaba %s", got, sha)
		}
		if files := changes(t, wt); files != nil {
			t.Errorf("quedan cambios: %q", files)
		}
	}
}

func TestResetToRefuses(t *testing.T) {
	below := func(t *testing.T, dir string) string {
		return setupGit(t, dir, "rev-parse", "origin/"+issueBranch+"~1")
	}
	head := func(t *testing.T, dir string) string { return setupGit(t, dir, "rev-parse", "HEAD") }
	for name, c := range map[string]struct {
		prepare func(t *testing.T, dir string)
		sha     func(t *testing.T, dir string) string
		want    string
	}{
		"por debajo de lo publicado": {sha: below, want: "por debajo de lo publicado"},
		"otra historia": {
			sha:  func(t *testing.T, dir string) string { return setupGit(t, dir, "rev-parse", "origin/main") },
			want: "por debajo de lo publicado",
		},
		"HEAD separado": {
			prepare: func(t *testing.T, dir string) { setupGit(t, dir, "switch", "-q", "--detach") },
			sha:     head, want: "HEAD está separado",
		},
		"rama sin subir": {
			prepare: func(t *testing.T, dir string) { setupGit(t, dir, "switch", "-q", "-c", "otra") },
			sha:     head, want: "la rama otra no está en origin",
		},
		"sha que no existe": {
			sha:  func(*testing.T, string) string { return strings.Repeat("0", 40) },
			want: "rev-parse",
		},
	} {
		t.Run(name, func(t *testing.T) {
			wt, dir := newWorktree(t)
			if c.prepare != nil {
				c.prepare(t, dir)
			}
			commit(t, dir, "sin subir", map[string]string{"uno.txt": "1\n"})
			writeFile(t, filepath.Join(dir, "README.md"), "a medias\n")
			before := head(t, dir)
			if err := wt.ResetTo(t.Context(), c.sha(t, dir)); err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("err = %v, se esperaba uno con %q", err, c.want)
			}
			if got := head(t, dir); got != before {
				t.Errorf("HEAD = %s, no debía moverse de %s", got, before)
			}
			if diff := cmp.Diff([]string{"README.md"}, changes(t, wt)); diff != "" {
				t.Errorf("los cambios sin commitear han cambiado (-quiere +hay):\n%s", diff)
			}
		})
	}
}

func TestClean(t *testing.T) {
	wt, dir := newWorktree(t)
	head := setupGit(t, dir, "rev-parse", "HEAD")
	writeFile(t, filepath.Join(dir, "README.md"), "cambiado\n")
	writeFile(t, filepath.Join(dir, "preparado.txt"), "x\n")
	setupGit(t, dir, "add", "preparado.txt")
	setupGit(t, dir, "rm", "-q", "src/a.txt")
	writeFile(t, filepath.Join(dir, "nueva", "b.txt"), "x\n")
	writeFile(t, filepath.Join(dir, "traza.log"), "x\n")

	if err := wt.Clean(t.Context()); err != nil {
		t.Fatal(err)
	}
	if files := changes(t, wt); files != nil {
		t.Errorf("quedan cambios: %q", files)
	}
	if got := setupGit(t, dir, "rev-parse", "HEAD"); got != head {
		t.Errorf("HEAD = %s, no debía moverse de %s", got, head)
	}
	if _, err := os.Stat(filepath.Join(dir, "nueva")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("la carpeta sin seguir sigue ahí: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "traza.log")); err != nil {
		t.Errorf("se ha borrado un fichero ignorado: %v", err)
	}
}
