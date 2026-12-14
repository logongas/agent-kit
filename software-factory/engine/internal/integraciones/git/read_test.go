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

func TestCloneLeavesOnlyDevBranch(t *testing.T) {
	origin, _ := newOrigin(t)
	_, dir := cloneOrigin(t, origin)
	requireOnlyDev(t, dir)
	if head := setupGit(t, dir, "symbolic-ref", "HEAD"); head != "refs/heads/"+dev {
		t.Errorf("HEAD = %q, se esperaba la rama de desarrollo", head)
	}
	remotes := setupGit(t, dir, "for-each-ref", "--format=%(refname)", "refs/remotes/origin/")
	want := "refs/remotes/origin/HEAD\nrefs/remotes/origin/develop\nrefs/remotes/origin/" + issueBranch + "\nrefs/remotes/origin/main"
	if diff := cmp.Diff(want, remotes); diff != "" {
		t.Errorf("refs de origin (-quiere +hay):\n%s", diff)
	}
}

func TestCloneKeepsTokenOutOfTheClone(t *testing.T) {
	origin, _ := newOrigin(t)
	_, dir := cloneOrigin(t, origin)
	cfg, err := os.ReadFile(filepath.Clean(filepath.Join(dir, ".git", "config")))
	if err != nil {
		t.Fatal(err)
	}
	remotes := setupGit(t, dir, "remote", "-v")
	for _, secret := range []string{fakeToken.Reveal(), fakeAuth} {
		if strings.Contains(string(cfg), secret) || strings.Contains(remotes, secret) {
			t.Errorf("el clon guarda %q:\n%s\n%s", secret, cfg, remotes)
		}
	}
	if !strings.Contains(remotes, "origin\t"+origin+" (fetch)") {
		t.Errorf("git remote -v = %q, se esperaba origin con la URL tal cual", remotes)
	}
}

// fakeGit pone al principio del PATH un git que apunta sus argumentos y su entorno en dump y lanza
// el git que había en el PATH (el que registra las órdenes, ver TestMain). Devuelve la ruta de dump.
func fakeGit(t *testing.T) string {
	t.Helper()
	next, err := proc.New().LookPath("git")
	if err != nil {
		t.Fatal(err)
	}
	bin := t.TempDir()
	dump := filepath.Join(bin, "dump")
	writeScript(t, filepath.Join(bin, "git"), "{ echo \"ARGS: $*\"; env; } >>'"+dump+"'\n"+
		"exec '"+next+"' \"$@\"\n")
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	return dump
}

func TestTokenGoesInTheEnvironmentNotInTheArguments(t *testing.T) {
	origin, _ := newOrigin(t)
	dump := fakeGit(t)
	l, _ := cloneOrigin(t, origin)
	if err := l.Fetch(t.Context()); err != nil {
		t.Fatal(err)
	}
	out, err := os.ReadFile(filepath.Clean(dump))
	if err != nil {
		t.Fatal(err)
	}
	var args []string
	env := map[string]bool{}
	for line := range strings.Lines(string(out)) {
		line = strings.TrimSuffix(line, "\n")
		if a, ok := strings.CutPrefix(line, "ARGS: "); ok {
			args = append(args, a)
		} else {
			env[line] = true
		}
	}
	if len(args) != 2 {
		t.Fatalf("órdenes lanzadas = %q, se esperaban clone y fetch", args)
	}
	for _, a := range args {
		if strings.Contains(a, fakeToken.Reveal()) || strings.Contains(a, fakeAuth) {
			t.Errorf("el token va en los argumentos: %q", a)
		}
	}
	for _, v := range []string{
		"GIT_CONFIG_COUNT=5",
		"GIT_CONFIG_KEY_0=http.https://github.com/.extraheader",
		"GIT_CONFIG_VALUE_0=Authorization: Basic " + fakeAuth,
		"GIT_TERMINAL_PROMPT=0",
	} {
		if !env[v] {
			t.Errorf("falta %q en el entorno de las órdenes", v)
		}
	}
}

func TestBrokenCloneDoesNotReachTheRepoAbove(t *testing.T) {
	// La carpeta de trabajo dentro de otro repositorio, y en ella un clon con el .git roto.
	above := t.TempDir()
	setupGit(t, above, "init", "-q", "-b", dev)
	commit(t, above, "de arriba", nil)
	dir := filepath.Join(above, "factoria", "clon")
	if err := os.MkdirAll(filepath.Join(dir, ".git"), 0o700); err != nil {
		t.Fatal(err)
	}
	l := NewLocal(proc.New(), dir, fakeToken, author)
	if sha, err := l.RevParse(t.Context(), "HEAD"); err == nil {
		t.Errorf("RevParse(HEAD) en un clon roto = %s: ha ido al repositorio de arriba", sha)
	}
	if branch, err := l.HeadBranch(t.Context()); err == nil {
		t.Errorf("HeadBranch en un clon roto = %q sin error: ha ido al repositorio de arriba", branch)
	}
}

func TestOriginURL(t *testing.T) {
	origin, _ := newOrigin(t)
	l, dir := cloneOrigin(t, origin)
	if got, err := l.OriginURL(t.Context()); err != nil || got != origin {
		t.Errorf("OriginURL = %q, %v; se esperaba %q", got, err, origin)
	}
	setupGit(t, dir, "remote", "remove", "origin")
	if got, err := l.OriginURL(t.Context()); err == nil || !strings.Contains(err.Error(), "el clon no tiene remoto origin") {
		t.Errorf("OriginURL sin origin = %q, %v; se esperaba un error que lo diga", got, err)
	}
	if err := os.RemoveAll(filepath.Join(dir, ".git")); err != nil {
		t.Fatal(err)
	}
	if got, err := l.OriginURL(t.Context()); err == nil || strings.Contains(err.Error(), "no tiene remoto origin") {
		t.Errorf("OriginURL sin repositorio = %q, %v; se esperaba otro error", got, err)
	}
}

func TestIsAncestor(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	l, _ := cloneOrigin(t, origin)
	if ok, err := l.IsAncestor(ctx, "origin/"+dev, "origin/"+issueBranch); err != nil || !ok {
		t.Errorf("IsAncestor(develop, issue) = %v, %v; se esperaba true", ok, err)
	}
	if ok, err := l.IsAncestor(ctx, "origin/"+issueBranch, "origin/"+dev); err != nil || ok {
		t.Errorf("IsAncestor(issue, develop) = %v, %v; se esperaba false", ok, err)
	}
	if _, err := l.IsAncestor(ctx, "origin/no-existe", "origin/"+dev); err == nil {
		t.Error("IsAncestor con un rev que no existe no ha dado error")
	}
}

func TestHasCommit(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	l, _ := cloneOrigin(t, origin)
	if ok, err := l.HasCommit(ctx, setupGit(t, work, "rev-parse", "HEAD")); err != nil || !ok {
		t.Errorf("HasCommit de origin/develop = %v, %v; se esperaba true", ok, err)
	}
	// Un commit que solo está en el clon de la persona, sin subir.
	commit(t, work, "sin subir", map[string]string{"nuevo.txt": "x\n"})
	if ok, err := l.HasCommit(ctx, setupGit(t, work, "rev-parse", "HEAD")); err != nil || ok {
		t.Errorf("HasCommit de un commit que el clon no tiene = %v, %v; se esperaba false sin error", ok, err)
	}
	for ref, want := range map[string]bool{"refs/remotes/origin/" + dev: true, "refs/remotes/origin/issue_9_no": false} {
		if ok, err := l.HasCommit(ctx, ref); err != nil || ok != want {
			t.Errorf("HasCommit de %s = %v, %v; se esperaba %v sin error", ref, ok, err, want)
		}
	}
}

const historyBranch = "issue_5_historia"

// historyClone clona un origin con historyBranch, que tiene, sobre develop, dos commits: uno que
// crea dos carpetas de planes y otro que renombra README.md y añade una ruta larga con un acento.
func historyClone(t *testing.T) *Local {
	t.Helper()
	origin, work := newOrigin(t)
	setupGit(t, work, "switch", "-q", "-c", "issue", "origin/"+dev)
	commit(t, work, "planes", map[string]string{
		"agents_plans/3-uno/plan.md": "1\n",
		"agents_plans/3-dos/plan.md": "2\n",
		"agents_plans/suelto.md":     "x\n",
	})
	setupGit(t, work, "mv", "README.md", "LEEME.md")
	commit(t, work, "renombrar", map[string]string{longPath: "largo\n"})
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+historyBranch)
	l, _ := cloneOrigin(t, origin)
	return l
}

var longPath = "src/" + strings.Repeat("carpeta-con-un-nombre-largo/", 4) + "canción.txt"

func TestLog(t *testing.T) {
	l := historyClone(t)
	commits, err := l.Log(t.Context(), "origin/develop..origin/"+historyBranch)
	if err != nil {
		t.Fatal(err)
	}
	var subjects []string
	for _, c := range commits {
		if len(c.SHA) != 40 {
			t.Errorf("SHA = %q", c.SHA)
		}
		subjects = append(subjects, c.Subject)
	}
	if diff := cmp.Diff([]string{"renombrar", "planes"}, subjects); diff != "" {
		t.Errorf("asuntos (-quiere +hay):\n%s", diff)
	}
	if commits, err := l.Log(t.Context(), "origin/develop..origin/develop"); err != nil || commits != nil {
		t.Errorf("Log de un rango vacío = %v, %v", commits, err)
	}
}

func TestDiffStat(t *testing.T) {
	l := historyClone(t)
	stat, err := l.DiffStat(t.Context(), "origin/develop...origin/"+historyBranch)
	if err != nil {
		t.Fatal(err)
	}
	// Con --stat=200 la ruta larga sale entera, sin "...", y con su acento, sin comillas ni escapes.
	for _, want := range []string{longPath, "agents_plans/3-uno/plan.md", "README.md => LEEME.md", "5 files changed"} {
		if !strings.Contains(stat, want) {
			t.Errorf("DiffStat no tiene %q:\n%s", want, stat)
		}
	}
	if stat, err := l.DiffStat(t.Context(), "origin/develop...origin/develop"); err != nil || stat != "" {
		t.Errorf("DiffStat sin cambios = %q, %v", stat, err)
	}
}

func TestChangedFiles(t *testing.T) {
	l := historyClone(t)
	files, err := l.ChangedFiles(t.Context(), "origin/develop", "origin/"+historyBranch)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"LEEME.md", "README.md", "agents_plans/3-dos/plan.md", "agents_plans/3-uno/plan.md", "agents_plans/suelto.md", longPath}
	if diff := cmp.Diff(want, files); diff != "" {
		t.Errorf("ficheros (-quiere +hay):\n%s", diff)
	}
}

func TestHasFile(t *testing.T) {
	ctx := t.Context()
	l := historyClone(t)
	issue := "origin/" + historyBranch
	for _, c := range []struct {
		rev, path string
		want      bool
	}{
		{issue, "LEEME.md", true},
		{issue, "agents_plans/3-uno", true},
		{issue, "README.md", false},
		{"origin/develop", "README.md", true},
		{"origin/develop", "agents_plans/3-uno/plan.md", false},
	} {
		if got, err := l.HasFile(ctx, c.rev, c.path); err != nil || got != c.want {
			t.Errorf("HasFile(%s, %s) = %v, %v; se esperaba %v", c.rev, c.path, got, err, c.want)
		}
	}
	if _, err := l.HasFile(ctx, "origin/no-existe", "README.md"); err == nil {
		t.Error("HasFile con un rev que no existe no ha dado error")
	}
}

func TestDirs(t *testing.T) {
	ctx := t.Context()
	l := historyClone(t)
	for _, path := range []string{"agents_plans", "agents_plans/"} {
		dirs, err := l.Dirs(ctx, "origin/"+historyBranch, path)
		if err != nil {
			t.Fatal(err)
		}
		if diff := cmp.Diff([]string{"agents_plans/3-dos", "agents_plans/3-uno"}, dirs); diff != "" {
			t.Errorf("Dirs(%q) (-quiere +hay):\n%s", path, diff)
		}
	}
	if dirs, err := l.Dirs(ctx, "origin/develop", "agents_plans"); err != nil || dirs != nil {
		t.Errorf("Dirs de una carpeta que no existe = %v, %v", dirs, err)
	}
	if _, err := l.Dirs(ctx, "origin/no-existe", "agents_plans"); err == nil {
		t.Error("Dirs con un rev que no existe no ha dado error")
	}
}

func TestRevParse(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	l, _ := cloneOrigin(t, origin)
	if sha, err := l.RevParse(ctx, "origin/"+dev); err != nil || sha != setupGit(t, work, "rev-parse", "HEAD") {
		t.Errorf("RevParse = %q, %v", sha, err)
	}
	if _, err := l.RevParse(ctx, "origin/no-existe"); err == nil {
		t.Error("RevParse de un rev que no existe no ha dado error")
	}
}

func TestConflictMarkers(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	clean := map[string]string{
		"bloque.txt": "uno\n", "crlf.txt": "a\r\n", "subrayado.md": "Título\n=======\n", "sin-cierre.txt": "a\n",
		"sin-abrir.txt": "a\n", "limpio.txt": "nada\n",
	}
	advance(t, work, dev, "limpia", clean)
	advance(t, work, issueBranch, issueBranch, map[string]string{
		"bloque.txt":     "uno\ndos\n<<<<<<< HEAD\nnuestro\n=======\nsuyo\n>>>>>>> develop\nfin\n<<<<<<< HEAD\n=======\n>>>>>>> otro\n",
		"crlf.txt":       "<<<<<<< HEAD\r\na\r\n=======\r\nb\r\n>>>>>>> develop\r\n",
		"subrayado.md":   "Título\n=======\n\ntexto\n",
		"sin-cierre.txt": "<<<<<<< HEAD\na\n=======\nb\n",
		"sin-abrir.txt":  "a\n=======\nb\n>>>>>>> develop\n",
		"limpio.txt":     "nada\n",
	})
	l, _ := cloneOrigin(t, origin)
	files := []string{"bloque.txt", "crlf.txt", "subrayado.md", "sin-cierre.txt", "sin-abrir.txt", "limpio.txt", "borrado.txt", "src"}
	found, err := l.ConflictMarkers(ctx, "origin/"+issueBranch, files)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]string{"bloque.txt:3", "bloque.txt:9", "crlf.txt:1"}, found); diff != "" {
		t.Errorf("bloques (-quiere +hay):\n%s", diff)
	}
	if found, err := l.ConflictMarkers(ctx, "origin/limpia", files); err != nil || found != nil {
		t.Errorf("ConflictMarkers en un commit limpio = %q, %v", found, err)
	}
	if _, err := l.ConflictMarkers(ctx, "origin/no-existe", files); err == nil {
		t.Error("ConflictMarkers con un rev que no existe no ha dado error")
	}
}

// ls-remote casa también con refs que acaban igual: RemoteSHA solo da la de la rama.
func TestRemoteSHAIsThatBranch(t *testing.T) {
	origin, work := newOrigin(t)
	advance(t, work, dev, "otra/refs/heads/issue_9_no", nil)
	l, _ := cloneOrigin(t, origin)
	if got, err := l.RemoteSHA(t.Context(), "issue_9_no"); err != nil || got != "" {
		t.Errorf("RemoteSHA = %q, %v; se esperaba \"\"", got, err)
	}
}

// Sin clon se pregunta a la URL, con el mismo resultado.
func TestRemoteSHAWithoutClone(t *testing.T) {
	origin, _ := newOrigin(t)
	want := setupGit(t, origin, "rev-parse", "refs/heads/"+issueBranch)
	for branch, sha := range map[string]string{issueBranch: want, "issue_9_no": ""} {
		if got, err := RemoteSHA(t.Context(), proc.New(), origin, branch, fakeToken); err != nil || got != sha {
			t.Errorf("RemoteSHA(%s) = %q, %v; se esperaba %q", branch, got, err, sha)
		}
	}
}

func TestUnreachableOriginIsRemoteError(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	l, dir := cloneOrigin(t, origin)
	setupGit(t, dir, "remote", "set-url", "origin", unreachable)
	var remoteErr *RemoteError
	if err := l.Fetch(ctx); !errors.As(err, &remoteErr) {
		t.Errorf("Fetch: err = %v, se esperaba *RemoteError", err)
	}
	if _, err := l.RemoteSHA(ctx, issueBranch); !errors.As(err, &remoteErr) {
		t.Errorf("RemoteSHA: err = %v, se esperaba *RemoteError", err)
	}
	if _, err := RemoteSHA(ctx, proc.New(), unreachable, issueBranch, fakeToken); !errors.As(err, &remoteErr) {
		t.Errorf("RemoteSHA sin clon: err = %v, se esperaba *RemoteError", err)
	}
}

func TestOtherRemoteCommandFailuresAreNotRemoteErrors(t *testing.T) {
	origin, _ := newOrigin(t)
	l := NewLocal(proc.New(), filepath.Join(t.TempDir(), "clon"), fakeToken, author)
	err := l.Clone(t.Context(), origin, "no-existe")
	var remoteErr *RemoteError
	if err == nil || errors.As(err, &remoteErr) {
		t.Fatalf("Clone de una rama que no existe: err = %v, se esperaba un error sin clase", err)
	}
	if !strings.HasPrefix(err.Error(), "git clone --no-hardlinks --branch no-existe -- ") {
		t.Errorf("el error no lleva la orden: %v", err)
	}
}

// El límite no se puede provocar con git real sin esperar 5 minutos: se prueba con el Result que
// da proc al vencerlo.
func TestLimitIsErrLimit(t *testing.T) {
	limitErr := errors.New("git pasó el límite de 5m0s")
	stderr := "fatal: unable to access 'https://github.com/a/b.git/': Operation timed out"
	for _, talksToRemote := range []bool{false, true} {
		err := cmdError("git fetch --prune origin", talksToRemote, proc.Result{LimitHit: true, ExitCode: 128}, limitErr)
		var remoteErr *RemoteError
		if !errors.Is(err, ErrLimit) || errors.As(err, &remoteErr) {
			t.Errorf("talksToRemote = %v: err = %v, se esperaba ErrLimit y no *RemoteError", talksToRemote, err)
		}
		if want := "git fetch --prune origin: pasó el límite de 5m0s"; err.Error() != want {
			t.Errorf("err = %q, se esperaba %q", err, want)
		}
	}
	// Aunque proc diera un *ExitError con un texto de red, manda LimitHit.
	exitErr := &proc.ExitError{Cmd: "git", Code: 128, Stderr: stderr}
	if err := cmdError("git fetch", true, proc.Result{LimitHit: true}, exitErr); !errors.Is(err, ErrLimit) {
		t.Errorf("err = %v, se esperaba ErrLimit", err)
	}
	var remoteErr *RemoteError
	if err := cmdError("git fetch", true, proc.Result{ExitCode: 128}, exitErr); errors.Is(err, ErrLimit) || !errors.As(err, &remoteErr) {
		t.Errorf("sin LimitHit: err = %v, se esperaba *RemoteError y no ErrLimit", err)
	}
}
