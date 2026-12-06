package git

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

const (
	dev       = "develop"
	fakeToken = secret.Secret("ghp_tokenfalso0123456789")
	// fakeAuth es base64("x-access-token:" + fakeToken).
	fakeAuth = "eC1hY2Nlc3MtdG9rZW46Z2hwX3Rva2VuZmFsc28wMTIzNDU2Nzg5"
)

var author = Author{Name: "Fábrica de pruebas", Email: "fabrica@example.com"}

// setupGit lanza git en dir para preparar o mirar una prueba, con el mismo aislamiento de la
// configuración de quien la lanza que Repo, y devuelve su salida sin el salto de línea final.
func setupGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	env := environment("", Author{Name: "persona", Email: "persona@example.com"})
	// Con el git de verdad: las órdenes que preparan la prueba no son de Repo y no se registran.
	res, err := proc.New().Run(t.Context(), proc.Cmd{Name: realGit, Args: args, Dir: dir, Env: env})
	if err != nil {
		t.Fatalf("git %s: %v", strings.Join(args, " "), err)
	}
	return strings.TrimSuffix(string(res.Stdout), "\n")
}

// commit escribe files (ruta → contenido) en el árbol de dir y hace un commit con msg.
func commit(t *testing.T, dir, msg string, files map[string]string) {
	t.Helper()
	for path, content := range files {
		writeFile(t, filepath.Join(dir, path), content)
	}
	setupGit(t, dir, "add", "-A")
	setupGit(t, dir, "commit", "--allow-empty", "-q", "-m", msg)
}

// newOrigin crea un repositorio bare cuya rama por defecto es main, con las ramas main, develop
// e issue-3, y devuelve su ruta y una copia de trabajo desde la que subirle commits.
func newOrigin(t *testing.T) (origin, work string) {
	t.Helper()
	root := t.TempDir()
	origin, work = filepath.Join(root, "origin.git"), filepath.Join(root, "work")
	setupGit(t, root, "init", "-q", "--bare", "-b", "main", origin)
	setupGit(t, root, "clone", "-q", origin, work)
	commit(t, work, "inicio", map[string]string{"README.md": "hola\n"})
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/main", "HEAD:refs/heads/"+dev)
	commit(t, work, "trabajo del issue", map[string]string{"src/a.txt": "a\n"})
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/issue-3")
	setupGit(t, work, "reset", "-q", "--hard", "origin/"+dev)
	return origin, work
}

// cloneOrigin clona origin con Clone en una carpeta nueva.
func cloneOrigin(t *testing.T, origin string) (Repo, string) {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "clon")
	r, err := Clone(t.Context(), proc.New(), origin, dir, dev, fakeToken, author)
	if err != nil {
		t.Fatal(err)
	}
	return r, dir
}

// requireOnlyDev falla si el clon tiene alguna rama local que no sea la de desarrollo.
func requireOnlyDev(t *testing.T, dir string) {
	t.Helper()
	if branches := setupGit(t, dir, "for-each-ref", "--format=%(refname:short)", "refs/heads/"); branches != dev {
		t.Errorf("ramas locales = %q, se esperaba solo %q", branches, dev)
	}
}

func TestCloneLeavesOnlyDevBranch(t *testing.T) {
	origin, _ := newOrigin(t)
	_, dir := cloneOrigin(t, origin)
	requireOnlyDev(t, dir)
	if head := setupGit(t, dir, "symbolic-ref", "HEAD"); head != "refs/heads/"+dev {
		t.Errorf("HEAD = %q, se esperaba la rama de desarrollo", head)
	}
	remotes := setupGit(t, dir, "for-each-ref", "--format=%(refname)", "refs/remotes/origin/")
	want := "refs/remotes/origin/HEAD\nrefs/remotes/origin/develop\nrefs/remotes/origin/issue-3\nrefs/remotes/origin/main"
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
	r, _ := cloneOrigin(t, origin)
	if err := r.Fetch(t.Context(), "origin"); err != nil {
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
		"GIT_CONFIG_COUNT=3",
		"GIT_CONFIG_KEY_0=http.https://github.com/.extraheader",
		"GIT_CONFIG_VALUE_0=Authorization: Basic " + fakeAuth,
		"GIT_TERMINAL_PROMPT=0",
	} {
		if !env[v] {
			t.Errorf("falta %q en el entorno de las órdenes", v)
		}
	}
}

func TestCommitsCarryTheAuthor(t *testing.T) {
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	if _, err := r.(*repo).git(t.Context(), "commit", "--allow-empty", "-q", "-m", "prueba"); err != nil {
		t.Fatal(err)
	}
	got := setupGit(t, dir, "log", "-1", "--format=%an|%ae|%cn|%ce")
	if want := "Fábrica de pruebas|fabrica@example.com|Fábrica de pruebas|fabrica@example.com"; got != want {
		t.Errorf("autor = %q, se esperaba %q", got, want)
	}
}

func TestDetachAndSwitchDev(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	r, dir := cloneOrigin(t, origin)

	if err := r.Detach(ctx, "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	requireDetachedAt(t, dir, setupGit(t, dir, "rev-parse", "origin/issue-3"))
	// Un commit que se queda en HEAD separado: SwitchDev lo deja atrás.
	if _, err := r.(*repo).git(ctx, "commit", "--allow-empty", "-q", "-m", "a medias"); err != nil {
		t.Fatal(err)
	}
	requireOnlyDev(t, dir)

	commit(t, work, "avance de desarrollo", map[string]string{"b.txt": "b\n"})
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+dev)
	if err := r.Fetch(ctx, "origin"); err != nil {
		t.Fatal(err)
	}
	if err := r.SwitchDev(ctx); err != nil {
		t.Fatal(err)
	}
	if head := setupGit(t, dir, "symbolic-ref", "HEAD"); head != "refs/heads/"+dev {
		t.Errorf("HEAD = %q, se esperaba la rama de desarrollo", head)
	}
	if head, want := setupGit(t, dir, "rev-parse", "HEAD"), setupGit(t, work, "rev-parse", "HEAD"); head != want {
		t.Errorf("la rama de desarrollo está en %s, se esperaba origin/%s (%s)", head, dev, want)
	}
	requireOnlyDev(t, dir)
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
	r := Open(proc.New(), dir, dev, fakeToken, author)
	if sha, err := r.RevParse(t.Context(), "HEAD"); err == nil {
		t.Errorf("RevParse(HEAD) en un clon roto = %s: ha ido al repositorio de arriba", sha)
	}
	if onDev, err := r.OnDev(t.Context()); err == nil {
		t.Errorf("OnDev en un clon roto = %v sin error: ha ido al repositorio de arriba", onDev)
	}
}

func TestOriginURL(t *testing.T) {
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	if got, err := r.OriginURL(t.Context()); err != nil || got != origin {
		t.Errorf("OriginURL = %q, %v; se esperaba %q", got, err, origin)
	}
	setupGit(t, dir, "remote", "remove", "origin")
	if got, err := r.OriginURL(t.Context()); err == nil || !strings.Contains(err.Error(), "el clon no tiene remoto origin") {
		t.Errorf("OriginURL sin origin = %q, %v; se esperaba un error que lo diga", got, err)
	}
	if err := os.RemoveAll(filepath.Join(dir, ".git")); err != nil {
		t.Fatal(err)
	}
	if got, err := r.OriginURL(t.Context()); err == nil || strings.Contains(err.Error(), "no tiene remoto origin") {
		t.Errorf("OriginURL sin repositorio = %q, %v; se esperaba otro error", got, err)
	}
}

func TestOnDev(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	requireOnDev := func(want bool) {
		t.Helper()
		if got, err := r.OnDev(ctx); err != nil || got != want {
			t.Errorf("OnDev = %v, %v; se esperaba %v", got, err, want)
		}
	}

	requireOnDev(true)
	if err := r.Detach(ctx, "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	requireOnDev(false)
	// Una rama local que no es la de desarrollo, como la dejaría la persona a mano.
	setupGit(t, dir, "switch", "-q", "-c", "otra")
	requireOnDev(false)
	if err := r.SwitchDev(ctx); err != nil {
		t.Fatal(err)
	}
	requireOnDev(true)
}

// requireDetachedAt falla si HEAD no está separado en sha.
func requireDetachedAt(t *testing.T, dir, sha string) {
	t.Helper()
	if head := setupGit(t, dir, "rev-parse", "--symbolic-full-name", "HEAD"); head != "HEAD" {
		t.Errorf("HEAD está en %q, se esperaba separado", head)
	}
	if head := setupGit(t, dir, "rev-parse", "HEAD"); head != sha {
		t.Errorf("HEAD = %s, se esperaba %s", head, sha)
	}
}

func TestSwitchDevRefusesANonFastForward(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	// Un squash sin subir en la rama de desarrollo y otro commit en origin: no es de avance rápido.
	if _, err := r.(*repo).git(ctx, "commit", "--allow-empty", "-q", "-m", "squash sin subir"); err != nil {
		t.Fatal(err)
	}
	local := setupGit(t, dir, "rev-parse", "HEAD")
	commit(t, work, "avance de desarrollo", nil)
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+dev)
	if err := r.Fetch(ctx, "origin"); err != nil {
		t.Fatal(err)
	}
	if err := r.SwitchDev(ctx); err == nil {
		t.Error("SwitchDev sin avance rápido no ha dado error")
	}
	if head := setupGit(t, dir, "rev-parse", "HEAD"); head != local {
		t.Errorf("HEAD = %s, no debía moverse de %s", head, local)
	}
}

func TestResetHard(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	devSHA := setupGit(t, dir, "rev-parse", "origin/"+dev)

	if err := r.Detach(ctx, "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	issueSHA := setupGit(t, dir, "rev-parse", "origin/issue-3")
	if err := r.ResetHard(ctx, "origin/"+dev); err == nil {
		t.Error("ResetHard con HEAD separado no ha dado error")
	}
	requireDetachedAt(t, dir, issueSHA)
	if sha := setupGit(t, dir, "rev-parse", dev); sha != devSHA {
		t.Errorf("la rama de desarrollo se ha movido a %s", sha)
	}

	if err := r.SwitchDev(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := r.(*repo).git(ctx, "merge", "--squash", "-q", "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	if _, err := r.(*repo).git(ctx, "commit", "-q", "-m", "squash"); err != nil {
		t.Fatal(err)
	}
	if err := r.ResetHard(ctx, "origin/"+dev); err != nil {
		t.Fatal(err)
	}
	if sha := setupGit(t, dir, "rev-parse", "HEAD"); sha != devSHA {
		t.Errorf("HEAD = %s, se esperaba %s", sha, devSHA)
	}
	if status := setupGit(t, dir, "status", "--porcelain"); status != "" {
		t.Errorf("quedan cambios tras ResetHard:\n%s", status)
	}
	requireOnlyDev(t, dir)
}

func TestIsAncestor(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, _ := cloneOrigin(t, origin)
	if ok, err := r.IsAncestor(ctx, "origin/"+dev, "origin/issue-3"); err != nil || !ok {
		t.Errorf("IsAncestor(develop, issue-3) = %v, %v; se esperaba true", ok, err)
	}
	if ok, err := r.IsAncestor(ctx, "origin/issue-3", "origin/"+dev); err != nil || ok {
		t.Errorf("IsAncestor(issue-3, develop) = %v, %v; se esperaba false", ok, err)
	}
	if _, err := r.IsAncestor(ctx, "origin/no-existe", "origin/"+dev); err == nil {
		t.Error("IsAncestor con un rev que no existe no ha dado error")
	}
}

func TestHasCommit(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	r, _ := cloneOrigin(t, origin)
	if ok, err := r.HasCommit(ctx, setupGit(t, work, "rev-parse", "HEAD")); err != nil || !ok {
		t.Errorf("HasCommit de origin/develop = %v, %v; se esperaba true", ok, err)
	}
	// Un commit que solo está en el clon de la persona, sin subir.
	commit(t, work, "sin subir", map[string]string{"nuevo.txt": "x\n"})
	if ok, err := r.HasCommit(ctx, setupGit(t, work, "rev-parse", "HEAD")); err != nil || ok {
		t.Errorf("HasCommit de un commit que el clon no tiene = %v, %v; se esperaba false sin error", ok, err)
	}
	for ref, want := range map[string]bool{"refs/remotes/origin/" + dev: true, "refs/remotes/origin/issue-9": false} {
		if ok, err := r.HasCommit(ctx, ref); err != nil || ok != want {
			t.Errorf("HasCommit de %s = %v, %v; se esperaba %v sin error", ref, ok, err, want)
		}
	}
}

// historyRepo clona un origin con una issue-5 que tiene, sobre develop, dos commits: uno que crea dos
// carpetas de planes y otro que renombra README.md y añade una ruta larga con un acento.
func historyRepo(t *testing.T) Repo {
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
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/issue-5")
	r, _ := cloneOrigin(t, origin)
	return r
}

var longPath = "src/" + strings.Repeat("carpeta-con-un-nombre-largo/", 4) + "canción.txt"

func TestLog(t *testing.T) {
	r := historyRepo(t)
	commits, err := r.Log(t.Context(), "origin/develop..origin/issue-5")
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
	if commits, err := r.Log(t.Context(), "origin/issue-5..origin/issue-5"); err != nil || commits != nil {
		t.Errorf("Log de un rango vacío = %v, %v", commits, err)
	}
}

func TestDiffStat(t *testing.T) {
	r := historyRepo(t)
	stat, err := r.DiffStat(t.Context(), "origin/develop...origin/issue-5")
	if err != nil {
		t.Fatal(err)
	}
	// Con --stat=200 la ruta larga sale entera, sin "...", y con su acento, sin comillas ni escapes.
	for _, want := range []string{longPath, "agents_plans/3-uno/plan.md", "README.md => LEEME.md", "5 files changed"} {
		if !strings.Contains(stat, want) {
			t.Errorf("DiffStat no tiene %q:\n%s", want, stat)
		}
	}
	if stat, err := r.DiffStat(t.Context(), "origin/issue-5...origin/issue-5"); err != nil || stat != "" {
		t.Errorf("DiffStat sin cambios = %q, %v", stat, err)
	}
}

func TestChangedFiles(t *testing.T) {
	r := historyRepo(t)
	files, err := r.ChangedFiles(t.Context(), "origin/develop", "origin/issue-5")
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
	r := historyRepo(t)
	for _, c := range []struct {
		rev, path string
		want      bool
	}{
		{"origin/issue-5", "LEEME.md", true},
		{"origin/issue-5", "agents_plans/3-uno", true},
		{"origin/issue-5", "README.md", false},
		{"origin/develop", "README.md", true},
		{"origin/develop", "agents_plans/3-uno/plan.md", false},
	} {
		if got, err := r.HasFile(ctx, c.rev, c.path); err != nil || got != c.want {
			t.Errorf("HasFile(%s, %s) = %v, %v; se esperaba %v", c.rev, c.path, got, err, c.want)
		}
	}
	if _, err := r.HasFile(ctx, "origin/no-existe", "README.md"); err == nil {
		t.Error("HasFile con un rev que no existe no ha dado error")
	}
}

func TestDirs(t *testing.T) {
	ctx := t.Context()
	r := historyRepo(t)
	for _, path := range []string{"agents_plans", "agents_plans/"} {
		dirs, err := r.Dirs(ctx, "origin/issue-5", path)
		if err != nil {
			t.Fatal(err)
		}
		if diff := cmp.Diff([]string{"agents_plans/3-dos", "agents_plans/3-uno"}, dirs); diff != "" {
			t.Errorf("Dirs(%q) (-quiere +hay):\n%s", path, diff)
		}
	}
	if dirs, err := r.Dirs(ctx, "origin/develop", "agents_plans"); err != nil || dirs != nil {
		t.Errorf("Dirs de una carpeta que no existe = %v, %v", dirs, err)
	}
	if _, err := r.Dirs(ctx, "origin/no-existe", "agents_plans"); err == nil {
		t.Error("Dirs con un rev que no existe no ha dado error")
	}
}

func TestRevParse(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	r, _ := cloneOrigin(t, origin)
	if sha, err := r.RevParse(ctx, "origin/"+dev); err != nil || sha != setupGit(t, work, "rev-parse", "HEAD") {
		t.Errorf("RevParse = %q, %v", sha, err)
	}
	if _, err := r.RevParse(ctx, "origin/no-existe"); err == nil {
		t.Error("RevParse de un rev que no existe no ha dado error")
	}
}

const unreachable = "http://127.0.0.1:1/x.git"

func TestUnreachableRemoteIsRemoteError(t *testing.T) {
	origin, _ := newOrigin(t)
	r, _ := cloneOrigin(t, origin)
	var remoteErr *RemoteError
	if err := r.Fetch(t.Context(), unreachable); !errors.As(err, &remoteErr) {
		t.Errorf("Fetch a un remoto que no responde: err = %v, se esperaba *RemoteError", err)
	}
	_, err := Clone(t.Context(), proc.New(), unreachable, filepath.Join(t.TempDir(), "clon"), dev, fakeToken, author)
	if !errors.As(err, &remoteErr) {
		t.Errorf("Clone de un remoto que no responde: err = %v, se esperaba *RemoteError", err)
	}
}

func TestFetchPrunes(t *testing.T) {
	origin, work := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	setupGit(t, work, "push", "-q", "origin", "--delete", "issue-3")
	if err := r.Fetch(t.Context(), "origin"); err != nil {
		t.Fatal(err)
	}
	if refs := setupGit(t, dir, "for-each-ref", "refs/remotes/origin/issue-3"); refs != "" {
		t.Errorf("origin/issue-3 sigue tras borrar la rama en origin: %q", refs)
	}
}

func TestOtherFetchFailuresAreNotRemoteErrors(t *testing.T) {
	origin, _ := newOrigin(t)
	r, _ := cloneOrigin(t, origin)
	err := r.Fetch(t.Context(), "origin", "refs/heads/no-existe")
	var remoteErr *RemoteError
	if err == nil || errors.As(err, &remoteErr) {
		t.Fatalf("Fetch de una rama que no existe: err = %v, se esperaba un error sin clase", err)
	}
	if !strings.HasPrefix(err.Error(), "git fetch --prune origin refs/heads/no-existe: ") {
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
