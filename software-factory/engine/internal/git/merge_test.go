package git

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// advance sube a la rama branch de origin, desde la copia de trabajo work, un commit con files
// sobre origin/base, y devuelve su SHA. Deja work con HEAD separado.
func advance(t *testing.T, work, base, branch string, files map[string]string) string {
	t.Helper()
	setupGit(t, work, "fetch", "-q", "origin")
	setupGit(t, work, "switch", "-q", "--detach", "origin/"+base)
	commit(t, work, "avance de "+branch, files)
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+branch)
	return setupGit(t, work, "rev-parse", "HEAD")
}

// conflictOrigin es un origin en el que issue-3 y develop cambian README.md y crean src/a.txt
// cada una a su manera: dos ficheros en conflicto, uno con tres versiones y otro con dos.
func conflictOrigin(t *testing.T) string {
	t.Helper()
	origin, work := newOrigin(t)
	advance(t, work, "issue-3", "issue-3", map[string]string{"README.md": "hola desde el issue\n"})
	advance(t, work, dev, dev, map[string]string{"README.md": "hola desde develop\n", "src/a.txt": "otra a\n"})
	return origin
}

// requireClean falla si HEAD no está en head o si el índice o el árbol tienen cambios.
func requireClean(t *testing.T, dir, head string) {
	t.Helper()
	if got := setupGit(t, dir, "rev-parse", "HEAD"); got != head {
		t.Errorf("HEAD = %s, se esperaba %s", got, head)
	}
	if status := setupGit(t, dir, "status", "--porcelain"); status != "" {
		t.Errorf("quedan cambios:\n%s", status)
	}
}

func TestMergeConflicts(t *testing.T) {
	ctx := t.Context()
	r, dir := cloneOrigin(t, conflictOrigin(t))
	head := setupGit(t, dir, "rev-parse", "HEAD")
	files, err := r.MergeConflicts(ctx, "origin/issue-3", "origin/"+dev)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]string{"README.md", "src/a.txt"}, files); diff != "" {
		t.Errorf("ficheros en conflicto (-quiere +hay):\n%s", diff)
	}
	requireClean(t, dir, head)

	origin, work := newOrigin(t)
	advance(t, work, dev, dev, map[string]string{"b.txt": "b\n"})
	r, dir = cloneOrigin(t, origin)
	head = setupGit(t, dir, "rev-parse", "HEAD")
	if files, err := r.MergeConflicts(ctx, "origin/issue-3", "origin/"+dev); err != nil || len(files) != 0 {
		t.Errorf("MergeConflicts con cambios en ficheros distintos = %q, %v; se esperaba ninguno", files, err)
	}
	requireClean(t, dir, head)
	if _, err := r.MergeConflicts(ctx, "origin/issue-3", "origin/no-existe"); err == nil {
		t.Error("MergeConflicts con un rev que no existe no ha dado error")
	}
}

func TestMergeAndMergeAbort(t *testing.T) {
	ctx := t.Context()
	r, dir := cloneOrigin(t, conflictOrigin(t))
	if err := r.Detach(ctx, "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	head := setupGit(t, dir, "rev-parse", "HEAD")
	if r.MergeInProgress() {
		t.Fatal("MergeInProgress antes del merge")
	}
	if err := r.Merge(ctx, "origin/"+dev, "traer develop"); err == nil {
		t.Fatal("Merge con conflicto no ha dado error")
	}
	if !r.MergeInProgress() {
		t.Error("MergeInProgress = false con el merge a medias")
	}
	if err := r.MergeAbort(ctx); err != nil {
		t.Fatal(err)
	}
	if r.MergeInProgress() {
		t.Error("MergeInProgress = true tras MergeAbort")
	}
	requireClean(t, dir, head)
}

// El merge de la rama de desarrollo en el host: HEAD separado sobre origin/issue-N y el push
// directo a issue-N, sin ninguna rama local issue-N.
func TestMergeDetachedAndPushHEAD(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	advance(t, work, dev, dev, map[string]string{"b.txt": "b\n"})
	r, dir := cloneOrigin(t, origin)
	if err := r.Detach(ctx, "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	if err := r.Merge(ctx, "origin/"+dev, "Merge de develop en issue-3"); err != nil {
		t.Fatal(err)
	}
	if err := r.Push(ctx, "HEAD", "issue-3"); err != nil {
		t.Fatal(err)
	}
	head := setupGit(t, dir, "rev-parse", "HEAD")
	if got := setupGit(t, origin, "rev-parse", "refs/heads/issue-3"); got != head {
		t.Errorf("issue-3 en origin = %s, se esperaba el merge %s", got, head)
	}
	if got := setupGit(t, dir, "rev-parse", "origin/issue-3"); got != head {
		t.Errorf("origin/issue-3 = %s, se esperaba %s", got, head)
	}
	parents, subject, _ := strings.Cut(setupGit(t, dir, "log", "-1", "--format=%P|%s"), "|")
	if len(strings.Fields(parents)) != 2 || subject != "Merge de develop en issue-3" {
		t.Errorf("padres = %q y asunto = %q, se esperaba un merge con dos padres y el mensaje dado", parents, subject)
	}
	requireOnlyDev(t, dir)
}

func TestSquashCommit(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	devSHA := setupGit(t, dir, "rev-parse", "HEAD")
	extra := map[string][]byte{"agents_plans/3-titulo/telemetria.jsonl": []byte("{\"tipo\":\"vuelta\"}\n")}

	sha, err := r.SquashCommit(ctx, "origin/issue-3", "feat(#3): Título del issue", extra)
	if err != nil {
		t.Fatal(err)
	}
	requireClean(t, dir, sha)
	if got := setupGit(t, dir, "log", "--format=%P|%s|%an|%ae", devSHA+"..HEAD"); got != devSHA+"|feat(#3): Título del issue|"+author.Name+"|"+author.Email {
		t.Errorf("commits del squash = %q, se esperaba uno sobre develop con el mensaje y el autor dados", got)
	}
	files := setupGit(t, dir, "show", "--name-only", "--format=", "HEAD")
	if want := "agents_plans/3-titulo/telemetria.jsonl\nsrc/a.txt"; files != want {
		t.Errorf("ficheros del squash = %q, se esperaba %q", files, want)
	}
	if got := setupGit(t, dir, "show", "HEAD:agents_plans/3-titulo/telemetria.jsonl"); got != "{\"tipo\":\"vuelta\"}" {
		t.Errorf("contenido del extra = %q", got)
	}
	requireOnlyDev(t, dir)
}

func TestSquashCommitWithNothingToMerge(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	if _, err := r.SquashCommit(ctx, "origin/issue-3", "feat(#3): primero", nil); err != nil {
		t.Fatal(err)
	}
	head := setupGit(t, dir, "rev-parse", "HEAD")
	extra := map[string][]byte{"agents_plans/3-titulo/telemetria.jsonl": []byte("{}\n")}
	// Con los cambios ya en la rama de desarrollo (un cierre cortado tras el push) y con un rev que
	// ya está en su historia.
	for _, rev := range []string{"origin/issue-3", "origin/" + dev} {
		if _, err := r.SquashCommit(ctx, rev, "feat(#3): otra vez", extra); !errors.Is(err, ErrEmptySquash) {
			t.Errorf("SquashCommit(%s) sin nada que fusionar: err = %v, se esperaba ErrEmptySquash", rev, err)
		}
		requireClean(t, dir, head)
	}
}

func TestSquashCommitRefusesDetachedHEAD(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	r, dir := cloneOrigin(t, origin)
	if err := r.Detach(ctx, "origin/"+dev); err != nil {
		t.Fatal(err)
	}
	head := setupGit(t, dir, "rev-parse", "HEAD")
	_, err := r.SquashCommit(ctx, "origin/issue-3", "feat(#3): título", nil)
	if err == nil || errors.Is(err, ErrEmptySquash) {
		t.Errorf("SquashCommit con HEAD separado: err = %v, se esperaba un error que no sea ErrEmptySquash", err)
	}
	requireDetachedAt(t, dir, head)
	if status := setupGit(t, dir, "status", "--porcelain"); status != "" {
		t.Errorf("quedan cambios:\n%s", status)
	}
}

// El .gitignore del proyecto puede ignorar la copia de la telemetría: el extra entra igual, sin
// forzar nada.
func TestSquashCommitExtraIgnoredByTheProject(t *testing.T) {
	origin, work := newOrigin(t)
	advance(t, work, "issue-3", "issue-3", map[string]string{".gitignore": "*.jsonl\n"})
	r, dir := cloneOrigin(t, origin)
	path := "agents_plans/3-titulo/telemetria.jsonl"
	if _, err := r.SquashCommit(t.Context(), "origin/issue-3", "feat(#3): título", map[string][]byte{path: []byte("{}\n")}); err != nil {
		t.Fatal(err)
	}
	if files := setupGit(t, dir, "show", "--name-only", "--format=", "HEAD"); files != ".gitignore\n"+path+"\nsrc/a.txt" {
		t.Errorf("ficheros del squash = %q", files)
	}
}

// La carpeta del issue la hacen los agentes: si es un enlace simbólico a otro sitio, el extra no
// se escribe fuera del clon y no hay commit.
func TestSquashCommitExtraStaysInTheClone(t *testing.T) {
	ctx := t.Context()
	origin, work := newOrigin(t)
	outside := t.TempDir()
	if err := os.Symlink(outside, filepath.Join(work, "enlace")); err != nil {
		t.Fatal(err)
	}
	advance(t, work, "issue-3", "issue-3", nil)
	r, dir := cloneOrigin(t, origin)
	devSHA := setupGit(t, dir, "rev-parse", "HEAD")
	for _, path := range []string{"enlace/telemetria.jsonl", "../telemetria.jsonl"} {
		if _, err := r.SquashCommit(ctx, "origin/issue-3", "feat(#3): título", map[string][]byte{path: []byte("x\n")}); err == nil {
			t.Errorf("SquashCommit con el extra %s no ha dado error", path)
		}
		if got := setupGit(t, dir, "rev-parse", "HEAD"); got != devSHA {
			t.Errorf("con el extra %s ha hecho un commit", path)
		}
		setupGit(t, dir, "reset", "-q", "--hard", devSHA)
	}
	for _, path := range []string{filepath.Join(outside, "telemetria.jsonl"), filepath.Join(filepath.Dir(dir), "telemetria.jsonl")} {
		if _, err := os.Stat(path); err == nil {
			t.Errorf("se ha escrito %s, fuera del clon", path)
		}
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
	advance(t, work, "issue-3", "issue-3", map[string]string{
		"bloque.txt":     "uno\ndos\n<<<<<<< HEAD\nnuestro\n=======\nsuyo\n>>>>>>> develop\nfin\n<<<<<<< HEAD\n=======\n>>>>>>> otro\n",
		"crlf.txt":       "<<<<<<< HEAD\r\na\r\n=======\r\nb\r\n>>>>>>> develop\r\n",
		"subrayado.md":   "Título\n=======\n\ntexto\n",
		"sin-cierre.txt": "<<<<<<< HEAD\na\n=======\nb\n",
		"sin-abrir.txt":  "a\n=======\nb\n>>>>>>> develop\n",
		"limpio.txt":     "nada\n",
	})
	r, _ := cloneOrigin(t, origin)
	files := []string{"bloque.txt", "crlf.txt", "subrayado.md", "sin-cierre.txt", "sin-abrir.txt", "limpio.txt", "borrado.txt", "src"}
	found, err := r.ConflictMarkers(ctx, "origin/issue-3", files)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]string{"bloque.txt:3", "bloque.txt:9", "crlf.txt:1"}, found); diff != "" {
		t.Errorf("bloques (-quiere +hay):\n%s", diff)
	}
	if found, err := r.ConflictMarkers(ctx, "origin/limpia", files); err != nil || found != nil {
		t.Errorf("ConflictMarkers en un commit limpio = %q, %v", found, err)
	}
	if _, err := r.ConflictMarkers(ctx, "origin/no-existe", files); err == nil {
		t.Error("ConflictMarkers con un rev que no existe no ha dado error")
	}
}
