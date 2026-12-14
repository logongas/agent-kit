package git

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

func TestWorktrees(t *testing.T) {
	ctx := t.Context()
	clone, _ := newLocal(t)
	dir := clone.dir + "-wt-" + issueBranch
	setupGit(t, clone.dir, "worktree", "add", "-q", "--no-track", "-b", issueBranch, dir, "origin/"+issueBranch)
	real, err := filepath.EvalSymlinks(clone.dir)
	if err != nil {
		t.Fatal(err)
	}
	want := []Worktree{{Dir: real, Branch: dev}, {Dir: real + "-wt-" + issueBranch, Branch: issueBranch}}
	got, err := clone.Worktrees(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("worktrees (-quiere +hay):\n%s", diff)
	}

	// Separado y borrado a mano, sigue saliendo.
	setupGit(t, dir, "switch", "-q", "--detach")
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	got, err = clone.Worktrees(ctx)
	if err != nil {
		t.Fatal(err)
	}
	want[1].Branch = ""
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("worktrees (-quiere +hay):\n%s", diff)
	}
}

// worktreeCase es una manera de dejar el worktree, con la operación de git que queda a medias.
type worktreeCase struct {
	leave func(t *testing.T, dir string)
	op    string
}

// leftWorktrees son las maneras de dejar el worktree de las que Switch tiene que volver a la rama
// del issue.
func leftWorktrees() map[string]worktreeCase {
	// fails lanza una orden de git que tiene que dejar algo a medias.
	fails := func(t *testing.T, dir string, args ...string) {
		t.Helper()
		_, err := proc.New().Run(t.Context(), proc.Cmd{
			Name: realGit, Args: args, Dir: dir,
			Env: environment("", Author{Name: "persona", Email: "persona@example.com"}),
		})
		if err == nil {
			t.Fatalf("git %q no ha chocado", args)
		}
	}
	// sides deja dos ramas que chocan: lado y la del issue.
	sides := func(t *testing.T, dir string) {
		t.Helper()
		setupGit(t, dir, "switch", "-q", "-c", "lado")
		commit(t, dir, "del lado", map[string]string{"README.md": "lado\n"})
		setupGit(t, dir, "switch", "-q", issueBranch)
		commit(t, dir, "del issue", map[string]string{"README.md": "issue\n"})
	}
	return map[string]worktreeCase{
		"nada":          {leave: func(*testing.T, string) {}},
		"HEAD separado": {leave: func(t *testing.T, dir string) { setupGit(t, dir, "switch", "-q", "--detach", "HEAD~1") }},
		"sin seguir que la rama pisaría": {leave: func(t *testing.T, dir string) {
			setupGit(t, dir, "switch", "-q", "--detach", "HEAD~1")
			writeFile(t, filepath.Join(dir, ".gitignore"), "*.log\n")
		}},
		"otra rama": {leave: func(t *testing.T, dir string) {
			setupGit(t, dir, "switch", "-q", "-c", "otra")
			commit(t, dir, "en otra", map[string]string{"otra.txt": "x\n"})
		}},
		"rama borrada": {leave: func(t *testing.T, dir string) {
			setupGit(t, dir, "switch", "-q", "--detach")
			setupGit(t, dir, "branch", "-q", "-d", issueBranch)
		}},
		"merge": {op: OpMerge, leave: func(t *testing.T, dir string) {
			sides(t, dir)
			fails(t, dir, "merge", "lado")
		}},
		"rebase": {op: OpRebase, leave: func(t *testing.T, dir string) {
			sides(t, dir)
			fails(t, dir, "rebase", "lado")
		}},
		"cherry-pick": {op: OpCherryPick, leave: func(t *testing.T, dir string) {
			sides(t, dir)
			fails(t, dir, "cherry-pick", "lado")
		}},
		"revert": {op: OpCherryPick, leave: func(t *testing.T, dir string) {
			commit(t, dir, "uno", map[string]string{"README.md": "uno\n"})
			commit(t, dir, "dos", map[string]string{"README.md": "dos\n"})
			fails(t, dir, "revert", "--no-edit", "HEAD~1")
		}},
		"bisect": {op: OpBisect, leave: func(t *testing.T, dir string) {
			setupGit(t, dir, "bisect", "start", "HEAD", "HEAD~1")
		}},
	}
}

// Switch vuelve a la rama del issue, esté como esté el worktree.
func TestSwitch(t *testing.T) {
	for name, c := range leftWorktrees() {
		t.Run(name, func(t *testing.T) {
			ctx := t.Context()
			wt, dir := newWorktree(t)
			c.leave(t, dir)
			writeFile(t, filepath.Join(dir, "suelto.txt"), "x\n")
			writeFile(t, filepath.Join(dir, "traza.log"), "x\n")
			if op, err := wt.InProgress(ctx); err != nil || op != c.op {
				t.Fatalf("InProgress = %q, %v; se esperaba %q", op, err, c.op)
			}

			if err := wt.Switch(ctx, issueBranch); err != nil {
				t.Fatal(err)
			}
			wantClean(t, wt, dir)
		})
	}
}

// wantClean comprueba que el worktree dir está en la rama del issue, sin nada a medias ni cambios y
// con el fichero ignorado traza.log.
func wantClean(t *testing.T, wt *Local, dir string) {
	t.Helper()
	if got := headBranch(t, wt); got != issueBranch {
		t.Errorf("HeadBranch = %q", got)
	}
	if op, err := wt.InProgress(t.Context()); err != nil || op != "" {
		t.Errorf("InProgress = %q, %v; se esperaba nada", op, err)
	}
	if files := changes(t, wt); files != nil {
		t.Errorf("quedan cambios: %q", files)
	}
	if _, err := os.Stat(filepath.Join(dir, "traza.log")); err != nil {
		t.Errorf("se ha borrado un fichero ignorado: %v", err)
	}
}

func TestMergeChanges(t *testing.T) {
	ctx := t.Context()
	wt, dir := newWorktree(t)
	changed := func() []string {
		t.Helper()
		files, err := wt.MergeChanges(ctx, "lado")
		if err != nil {
			t.Fatal(err)
		}
		return files
	}
	commit(t, dir, "base", map[string]string{"borrado.txt": "x\n", "resuelto.txt": "base\n"})
	setupGit(t, dir, "switch", "-q", "-c", "lado")
	commit(t, dir, "del lado", map[string]string{
		"README.md": "lado\n", "resuelto.txt": "lado\n", "nuevo del lado.txt": "n\n",
	})
	setupGit(t, dir, "rm", "-q", "borrado.txt")
	setupGit(t, dir, "commit", "-q", "-m", "borra")
	setupGit(t, dir, "switch", "-q", issueBranch)
	commit(t, dir, "del issue", map[string]string{"README.md": "issue\n", "resuelto.txt": "issue\n", "propio.txt": "p\n"})
	_, err := proc.New().Run(ctx, proc.Cmd{
		Name: realGit, Args: []string{"merge", "lado"}, Dir: dir,
		Env: environment("", Author{Name: "persona", Email: "persona@example.com"}),
	})
	if err == nil {
		t.Fatal("el merge de prueba no ha chocado")
	}
	before := setupGit(t, dir, "status", "--porcelain")

	// Con las marcas, los dos ficheros en conflicto no están como en ninguno de los dos lados.
	if diff := cmp.Diff([]string{"README.md", "resuelto.txt"}, changed()); diff != "" {
		t.Errorf("sin resolver (-quiere +hay):\n%s", diff)
	}
	// Resuelto como el otro lado o como el nuestro no es un cambio de quien resuelve.
	writeFile(t, filepath.Join(dir, "README.md"), "lado\n")
	writeFile(t, filepath.Join(dir, "resuelto.txt"), "issue\n")
	if got := changed(); len(got) != 0 {
		t.Errorf("resuelto con uno de los lados = %q", got)
	}
	writeFile(t, filepath.Join(dir, "README.md"), "los dos\n")
	writeFile(t, filepath.Join(dir, "notas.md"), "n\n")
	writeFile(t, filepath.Join(dir, "traza.log"), "x\n")
	writeFile(t, filepath.Join(dir, "nuevo del lado.txt"), "tocado\n")
	if diff := cmp.Diff([]string{"README.md", "notas.md", "nuevo del lado.txt"}, changed()); diff != "" {
		t.Errorf("resuelto (-quiere +hay):\n%s", diff)
	}
	// El índice del worktree no se ha tocado.
	setupGit(t, dir, "rev-parse", "--verify", "MERGE_HEAD")
	if got := setupGit(t, dir, "diff", "--name-only", "--diff-filter=U"); got != "README.md\nresuelto.txt" {
		t.Errorf("sin fusionar en el índice = %q (antes: %s)", got, before)
	}

	if err := wt.StageAll(ctx); err != nil {
		t.Fatal(err)
	}
	if got := setupGit(t, dir, "diff", "--name-only", "--diff-filter=U"); got != "" {
		t.Errorf("tras StageAll quedan sin fusionar: %q", got)
	}
	if got := setupGit(t, dir, "status", "--porcelain", "--untracked-files=all", "--", "notas.md"); got != "A  notas.md" {
		t.Errorf("notas.md tras StageAll = %q", got)
	}
}
