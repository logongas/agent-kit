//go:build integration

package sandboxes

import (
	"archive/tar"
	"bytes"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

const issueRef = "refs/remotes/origin/issue-1"

// box es un sandbox de prueba ya preparado sobre los repositorios de repos.
type box struct {
	s     Sandboxes
	name  string
	repos *hostRepos
}

// newBox registra el borrado del sandbox name de la factoría con la red hosts sobre unos
// repositorios nuevos. No lo crea: lo hace Prepare.
func newBox(t *testing.T, name string, hosts []string) *box {
	t.Helper()
	repos := newHostRepos(t)
	s := newSandboxes(repos.ws, hosts)
	s.SetTemplate(itTemplate)
	removeAtEnd(t, s, name)
	return &box{s: s, name: name, repos: repos}
}

// prepare lanza Prepare y falla si da error.
func (b *box) prepare(t *testing.T, branch, ref string) {
	t.Helper()
	if err := b.s.Prepare(t.Context(), b.name, branch, ref); err != nil {
		t.Fatalf("Prepare(%s, %s): %v", branch, ref, err)
	}
}

// sh lanza el guion script con args en el clon del sandbox y devuelve su salida y su código.
func (b *box) sh(t *testing.T, script string, args ...string) (string, int) {
	t.Helper()
	var out, errw bytes.Buffer
	exit, err := b.s.Run(t.Context(), b.name, 2*time.Minute, &out, &errw, append([]string{"sh", "-c", script, "sh"}, args...)...)
	if err != nil || exit.TimedOut {
		t.Fatalf("sh -c %q: %+v, %v\n%s", script, exit, err, errw.String())
	}
	return strings.TrimSpace(out.String()), exit.Code
}

// must lanza el guion script con args en el clon y falla si no sale con 0.
func (b *box) must(t *testing.T, script string, args ...string) string {
	t.Helper()
	out, code := b.sh(t, script, args...)
	if code != 0 {
		t.Fatalf("sh -c %q salió con %d: %s", script, code, out)
	}
	return out
}

// state comprueba que el clon está en want, según GitState.
func (b *box) state(t *testing.T, want sbx.GitState) {
	t.Helper()
	got, err := b.s.GitState(t.Context(), b.name)
	if err != nil || got != want {
		t.Errorf("GitState = %+v, %v; quiere %+v", got, err, want)
	}
}

// head comprueba que HEAD del clon es want.
func (b *box) head(t *testing.T, want string) {
	t.Helper()
	got, err := b.s.Head(t.Context(), b.name)
	if err != nil || got != want {
		t.Errorf("Head = %q, %v; quiere %q", got, err, want)
	}
}

// clean comprueba que el clon no tiene cambios ni ficheros sin seguimiento, tampoco ignorados.
func (b *box) clean(t *testing.T) {
	t.Helper()
	if out := b.must(t, "git status --porcelain --ignored"); out != "" {
		t.Errorf("el clon no está limpio:\n%s", out)
	}
}

// subject devuelve el asunto del último commit del clon.
func (b *box) subject(t *testing.T) string {
	t.Helper()
	return b.must(t, "git log -1 --format=%s")
}

// TestPrepareIT prepara un sandbox de issue con red «**» y lo usa en orden en los subtests:
// crearlo cuesta unos segundos.
func TestPrepareIT(t *testing.T) {
	prefix := requireSbx(t)
	b := newBox(t, IssueName(prefix, 211), []string{"**"})

	t.Run("Create", func(t *testing.T) { testCreate(t, b) })
	t.Run("Network", func(t *testing.T) { testNetwork(t, b) })
	t.Run("SameRules", func(t *testing.T) { testSameRules(t, b) })
	t.Run("Restore", func(t *testing.T) { testRestore(t, b) })
	t.Run("NewCommit", func(t *testing.T) {
		sha := b.repos.commitIssue(t, false, "nuevo")
		b.prepare(t, "issue-1", issueRef)
		b.head(t, sha)
	})
	for _, c := range dirtyCases() {
		t.Run("Dirty/"+c.name, func(t *testing.T) { testDirty(t, b, c) })
	}
	t.Run("Stopped", func(t *testing.T) {
		// Un guion sobre un sandbox parado lo arranca, y sbx lo dice en stderr, no en la salida.
		if err := b.s.Stop(t.Context(), b.name); err != nil {
			t.Fatal(err)
		}
		b.state(t, sbx.GitState{Branch: "issue-1"})
	})
	t.Run("ResetTo", func(t *testing.T) { testResetTo(t, b) })
	t.Run("CommitLeftovers", func(t *testing.T) { testCommitLeftovers(t, b) })
	t.Run("Merge", func(t *testing.T) { testMerge(t, b) })
	t.Run("Copy", func(t *testing.T) { testCopy(t, b) })
}

func testCreate(t *testing.T, b *box) {
	b.prepare(t, "issue-1", issueRef)
	if exists, err := b.s.Exists(t.Context(), b.name); err != nil || !exists {
		t.Fatalf("Exists tras Prepare = %v, %v", exists, err)
	}
	b.state(t, sbx.GitState{Branch: "issue-1"})
	b.head(t, b.repos.sha(t, issueRef))
	b.clean(t)
	if got := b.must(t, "git config --global user.name; git config --global user.email"); got != "factory\nfactory@localhost" {
		t.Errorf("identidad = %q", got)
	}
}

// Con red «**», la denegación de GitHub por sandbox gana: el proxy de sbx responde 403 «Blocked
// by local rule» (curl sale con 0). Lo demás sale.
func testNetwork(t *testing.T, b *box) {
	if out, _ := b.sh(t, "curl -sS -m 60 https://api.github.com"); !strings.Contains(out, "Blocked by") {
		t.Errorf("api.github.com no está denegado: %s", out)
	}
	if out, code := b.sh(t, "curl -sSf -m 60 -o /dev/null https://repo.maven.apache.org/maven2/"); code != 0 {
		t.Errorf("repo.maven.apache.org: código %d: %s", code, out)
	}
}

func testSameRules(t *testing.T, b *box) {
	before := rulesOf(t, b.name)
	b.prepare(t, "issue-1", issueRef)
	if after := rulesOf(t, b.name); len(after) != len(before) {
		t.Errorf("reglas tras otro Prepare: %d, antes %d", len(after), len(before))
	}
}

// Una denegación de GitHub y la identidad quitadas a mano vuelven con Prepare.
func testRestore(t *testing.T, b *box) {
	id := denyRule(t, b.name, "api.github.com")
	if id == "" {
		t.Fatal("no hay denegación de api.github.com")
	}
	if _, err := sbxIT(t.Context(), "policy", "rm", "network", "--force", "--sandbox", b.name, "--id", id); err != nil {
		t.Fatal(err)
	}
	b.must(t, "git config --global --unset user.name")
	if denyRule(t, b.name, "api.github.com") != "" {
		t.Fatal("la denegación sigue ahí")
	}

	b.prepare(t, "issue-1", issueRef)
	if denyRule(t, b.name, "api.github.com") == "" {
		t.Error("Prepare no ha vuelto a poner la denegación de api.github.com")
	}
	if got := b.must(t, "git config --global user.name"); got != "factory" {
		t.Errorf("user.name = %q", got)
	}
}

// denyRule devuelve el id de la denegación de host del sandbox name, o "".
func denyRule(t *testing.T, name, host string) string {
	t.Helper()
	// NetworkRules no usa el clon: da igual cuál se le pase.
	rules, err := sbx.New(proc.New(), t.TempDir()).NetworkRules(t.Context(), name)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rules {
		if r.Decision == "deny" && slices.Contains(r.Resources, host) {
			return r.ID
		}
	}
	return ""
}

// dirtyCase es un estado en que una vuelta cortada puede dejar el clon: script lo prepara (con
// su nombre como $1) y want es lo que da entonces GitState.
type dirtyCase struct {
	name, script string
	want         sbx.GitState
}

func dirtyCases() []dirtyCase {
	// Dos commits que chocan en issue.txt: uno en la rama x-$1, que además trae g.txt sin
	// conflicto, y otro en issue-1.
	const diverge = `git switch -q -c "x-$1"
echo a >issue.txt && echo g >g.txt && git add g.txt && git commit -q -am a
git switch -q issue-1
echo b >issue.txt && git commit -q -am b
`
	// Con g.txt cambiado tras traerlo, merge --abort y cherry-pick --abort fallan.
	const editG = "\necho z >>g.txt"
	return []dirtyCase{
		{
			name:   "cambios",
			script: "echo c >>issue.txt && echo n >nuevo.txt && mkdir -p node_modules && echo x >node_modules/x",
			want:   sbx.GitState{Branch: "issue-1"},
		},
		{name: "rebase", script: diverge + `git rebase "x-$1" || true`, want: sbx.GitState{InProgress: "rebase"}},
		{name: "merge", script: diverge + `git merge "x-$1" || true` + editG, want: sbx.GitState{Branch: "issue-1", InProgress: "merge"}},
		{name: "cherry-pick", script: diverge + `git cherry-pick "x-$1" || true` + editG, want: sbx.GitState{Branch: "issue-1", InProgress: "cherry-pick"}},
		{
			// Una secuencia de dos commits parada en el primero, con g.txt cambiado: cherry-pick
			// --abort falla y reset --hard no quita la carpeta sequencer.
			name: "cherry-pick-varios",
			script: diverge + `git switch -q "x-$1" && echo h >h.txt && git add h.txt && git commit -q -m h
git switch -q issue-1
git cherry-pick "issue-1..x-$1" || true` + editG,
			want: sbx.GitState{Branch: "issue-1", InProgress: "cherry-pick"},
		},
		{
			// El conflicto resuelto con un commit a mano: ya no hay CHERRY_PICK_HEAD, pero la
			// secuencia sigue.
			name: "secuencia",
			script: diverge + `git switch -q "x-$1" && echo h >h.txt && git add h.txt && git commit -q -m h
git switch -q issue-1
git cherry-pick "issue-1..x-$1" || true
echo r >issue.txt && git add issue.txt && git commit -q --no-edit`,
			want: sbx.GitState{Branch: "issue-1", InProgress: "cherry-pick"},
		},
		{name: "am", script: diverge + `git format-patch -1 --stdout "x-$1" | git am || true`, want: sbx.GitState{Branch: "issue-1", InProgress: "rebase"}},
		{name: "otra-rama", script: `git switch -q -c "y-$1"`, want: sbx.GitState{Branch: "y-otra-rama"}},
		{name: "separado", script: "git switch -q --detach", want: sbx.GitState{}},
	}
}

// Prepare deja en origin/issue-1, rehecha sin descender de lo que hay, un clon sucio.
func testDirty(t *testing.T, b *box, c dirtyCase) {
	b.must(t, c.script, c.name)
	b.state(t, c.want)
	sha := b.repos.commitIssue(t, true, "rehecha "+c.name)

	b.prepare(t, "issue-1", issueRef)
	b.state(t, sbx.GitState{Branch: "issue-1"})
	b.head(t, sha)
	b.clean(t)
}

// ResetTo lleva la rama a un SHA anterior y borra lo ignorado del clon, pero no lo de fuera.
func testResetTo(t *testing.T, b *box) {
	before := b.repos.sha(t, issueRef)
	b.repos.commitIssue(t, false, "reset")
	b.prepare(t, "issue-1", issueRef)
	b.must(t, "mkdir -p node_modules && echo x >node_modules/x && echo h >~/fuera.txt && echo c >>issue.txt")

	if err := b.s.ResetTo(t.Context(), b.name, "issue-1", before); err != nil {
		t.Fatal(err)
	}
	b.state(t, sbx.GitState{Branch: "issue-1"})
	b.head(t, before)
	b.clean(t)
	if _, code := b.sh(t, "test -e ~/fuera.txt"); code != 0 {
		t.Error("ResetTo ha borrado ~/fuera.txt, fuera del clon")
	}
}

func testCommitLeftovers(t *testing.T, b *box) {
	ctx := t.Context()
	h0 := b.must(t, "git rev-parse HEAD")
	b.must(t, "echo restos >restos.txt")
	if err := b.s.CommitLeftovers(ctx, b.name, "restos", "vacio", h0); err != nil {
		t.Fatal(err)
	}
	if got := b.subject(t); got != "restos" || b.must(t, "git rev-parse HEAD~1") != h0 {
		t.Errorf("con cambios: último commit %q", got)
	}
	b.clean(t)

	h1 := b.must(t, "git rev-parse HEAD")
	if err := b.s.CommitLeftovers(ctx, b.name, "restos", "vacio", h1); err != nil {
		t.Fatal(err)
	}
	if got := b.subject(t); got != "vacio" || b.must(t, "git rev-parse HEAD~1") != h1 {
		t.Errorf("sin cambios ni commits: último commit %q", got)
	}

	h2 := b.must(t, "git rev-parse HEAD")
	if err := b.s.CommitLeftovers(ctx, b.name, "restos", "", h2); err != nil {
		t.Fatal(err)
	}
	b.head(t, h2)

	if err := b.s.CommitLeftovers(ctx, b.name, "restos", "vacio", h0); err != nil {
		t.Fatal(err)
	}
	b.head(t, h2)
}

// StartMerge con un conflicto deja el merge a medias; AbortMerge lo cancela y repetido no falla.
func testMerge(t *testing.T, b *box) {
	ctx := t.Context()
	// Si git falla dentro (un SHA que no existe en la fuente), también sbx.ErrUnavailable: factory
	// pregunta a Exists, que responde, y es un fallo del issue.
	if err := b.s.StartMerge(ctx, b.name, strings.Repeat("0", 40)); !errors.Is(err, sbx.ErrUnavailable) {
		t.Errorf("StartMerge de un SHA que no existe = %v; quiere sbx.ErrUnavailable", err)
	}
	b.must(t, "echo sandbox >f.txt && git commit -q -am conflicto")
	dev := b.repos.commitDevelop(t)

	if err := b.s.StartMerge(ctx, b.name, dev); err != nil {
		t.Fatal(err)
	}
	if in, err := b.s.MergeInProgress(ctx, b.name); err != nil || !in {
		t.Errorf("MergeInProgress tras StartMerge = %v, %v; quiere true", in, err)
	}
	b.state(t, sbx.GitState{Branch: "issue-1", InProgress: "merge"})
	// f.txt chocaba; g.txt no: así merge --abort falla y AbortMerge tiene que acabar igual.
	b.must(t, "echo z >>g.txt")
	for range 2 {
		if err := b.s.AbortMerge(ctx, b.name); err != nil {
			t.Fatal(err)
		}
		if in, err := b.s.MergeInProgress(ctx, b.name); err != nil || in {
			t.Errorf("MergeInProgress tras AbortMerge = %v, %v; quiere false", in, err)
		}
	}
}

// Copy pone el tar en el home, no en el clon, y vacía antes las carpetas que se le dicen.
func testCopy(t *testing.T, b *box) {
	clean := []string{".claude/skills", ".claude/agents", "factory"}
	first := tarOf(t, map[string]string{".claude/skills/x/SKILL.md": "x", "factory/entrada.json": "{}"})
	if err := b.s.Copy(t.Context(), b.name, bytes.NewReader(first), clean); err != nil {
		t.Fatal(err)
	}
	b.must(t, "test -e ~/.claude/skills/x/SKILL.md && test -e ~/factory/entrada.json && test ! -e .claude && test ! -e factory")
	b.clean(t)

	second := tarOf(t, map[string]string{".claude/skills/y/SKILL.md": "y"})
	if err := b.s.Copy(t.Context(), b.name, bytes.NewReader(second), clean); err != nil {
		t.Fatal(err)
	}
	b.must(t, "test -e ~/.claude/skills/y/SKILL.md && test ! -e ~/.claude/skills/x && test ! -e ~/factory")
}

// tarOf devuelve un tar con files, ruta y contenido.
func tarOf(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := tar.NewWriter(&buf)
	for path, content := range files {
		if err := w.WriteHeader(&tar.Header{Name: path, Mode: 0o644, Size: int64(len(content))}); err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// Red de seguridad en un sandbox nuevo: la rama del issue no existe en él y se crea; la de
// desarrollo ya existe (el clon parte de la rama sacada del clon del Engine) y se lleva al commit
// local sin subir.
func TestSafetyNetIT(t *testing.T) {
	prefix := requireSbx(t)
	b := newBox(t, VerifyName(prefix, "develop"), nil)

	b.prepare(t, "issue-1", issueRef)
	b.state(t, sbx.GitState{Branch: "issue-1"})
	b.head(t, b.repos.sha(t, issueRef))

	hostGit(t, b.repos.ws, "commit", "-q", "--allow-empty", "-m", "squash sin subir")
	b.must(t, "git show-ref --verify -q refs/heads/develop")
	b.prepare(t, "develop", "refs/heads/develop")
	b.state(t, sbx.GitState{Branch: "develop"})
	b.head(t, b.repos.sha(t, "refs/heads/develop"))
}

// Un fallo a mitad de Prepare (un host de red que sbx no acepta) deja el sandbox borrado, sin
// reglas.
func TestPrepareRollbackIT(t *testing.T) {
	prefix := requireSbx(t)
	b := newBox(t, IssueName(prefix, 213), []string{"bad host!"})
	if err := b.s.Prepare(t.Context(), b.name, "issue-1", issueRef); err == nil {
		t.Fatal("Prepare con un host inválido no ha fallado")
	}
	if exists, err := b.s.Exists(t.Context(), b.name); err != nil || exists {
		t.Errorf("Exists tras el fallo = %v, %v; quiere false", exists, err)
	}
	if ids := rulesOf(t, b.name); len(ids) != 0 {
		t.Errorf("quedan reglas: %v", ids)
	}
}
