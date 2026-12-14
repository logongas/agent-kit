package workspace_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

const branch = "issue_1_anadir_el_login"

func TestPrepare(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	wantEqual(t, gitRun(t, e.clone, "symbolic-ref", "--short", "HEAD"), "develop")
	wantEqual(t, ok(e.ws.RevParse(ctx, "origin/develop"))(t), e.originSHA(t, "develop"))

	// Otro arranque trae lo nuevo sin arreglar nada.
	sha := e.pushDevelop(t, map[string]string{"nuevo.txt": "x\n"})
	ws := e.manager()
	must(t, e.prepare(t, ws))
	wantEqual(t, ok(ws.RevParse(ctx, "origin/develop"))(t), sha)
	wantEqual(t, ws.FixCause(), nil)
}

// El clon roto se vuelve a clonar, y los worktrees del de antes se borran: el nuevo no los conoce.
func TestPrepareBrokenClone(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	b, _ := e.start(t)
	must(t, os.Remove(filepath.Join(e.clone, ".git", "HEAD")))
	other := filepath.Join(e.folder, "issues")
	must(t, os.Mkdir(other, 0o700))

	ws := e.manager()
	must(t, e.prepare(t, ws))
	if ws.FixCause() == nil {
		t.Error("FixCause = nil tras volver a clonar")
	}
	wantNoDir(t, b.Worktree)
	if _, err := os.Stat(other); err != nil {
		t.Error(err)
	}
	e.ws = ws
	again, _ := e.start(t)
	wantEqual(t, again, workspace.Branch{Rama: branch, Worktree: b.Worktree, SHA: b.SHA})
	wantEqual(t, ok(ws.Branch(ctx, 1))(t), branch)
}

func TestPrepareOtherRepository(t *testing.T) {
	e := prepared(t)
	gitRun(t, e.clone, "remote", "set-url", "origin", "/otro/repositorio.git")
	err := e.prepare(t, e.manager())
	if err == nil || !strings.Contains(err.Error(), "de otro repositorio") {
		t.Fatalf("error = %v", err)
	}
}

func TestStart(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	wantEqual(t, ok(e.ws.Branch(ctx, 1))(t), "")
	_, err := e.ws.Worktree(ctx, 1)
	wantIs(t, err, workspace.ErrNotFound)

	b, wt := e.start(t)
	dir := e.worktreeDir()
	wantEqual(t, b, workspace.Branch{Rama: branch, Worktree: dir, SHA: e.originSHA(t, "develop"), Creada: true})
	wantEqual(t, workspace.BranchName(1, "Añadir el login"), branch)
	wantEqual(t, ok(wt.HeadBranch(ctx))(t), branch)
	// Traído: el Engine lee origin/<rama> justo después.
	wantEqual(t, ok(e.ws.RevParse(ctx, "origin/"+branch))(t), b.SHA)
	wantEqual(t, ok(e.ws.Worktrees(ctx))(t), []workspace.IssueWorktree{{Issue: 1, Branch: branch, Dir: dir}})

	// Con el título cambiado la rama es la misma.
	again, err := e.ws.Start(ctx, 1, "Otro título")
	must(t, err)
	wantEqual(t, again.Rama, branch)
	wantEqual(t, again.Creada, false)
	wantEqual(t, ok(e.ws.Branch(ctx, 1))(t), branch)
	wantEqual(t, ok(e.ws.Branch(ctx, 10))(t), "")

	// Un agente que se va de la rama no hace perder el worktree.
	gitRun(t, dir, "switch", "-q", "--detach")
	wantEqual(t, ok(e.ws.Branch(ctx, 1))(t), branch)
	ok(e.ws.Worktree(ctx, 1))(t)
}

// Sin worktree y con el título cambiado, Start usa la rama que ya está en origin.
func TestStartExistingBranchInOrigin(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	e.pushBranch(t, "develop", "issue_7_de_antes", map[string]string{"antes.txt": "x\n"})
	must(t, e.ws.Fetch(ctx))
	b, err := e.ws.Start(ctx, 7, "Otro título")
	must(t, err)
	wantEqual(t, b.Rama, "issue_7_de_antes")
	wantEqual(t, b.Creada, false)
	wantEqual(t, b.SHA, e.originSHA(t, "issue_7_de_antes"))
}

// La rama que se ha borrado en GitHub se vuelve a crear desde la de desarrollo, sin lo que tenía.
func TestStartDeletedBranch(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	_, wt := e.start(t)
	write(t, wt.Dir(), "trabajo.txt", "x\n")
	ok(wt.CommitAll(ctx, "trabajo", false))(t)
	ok(e.ws.Push(ctx, 1))(t)
	gitRun(t, e.origin, "branch", "-D", branch)
	must(t, e.ws.Fetch(ctx))

	b, err := e.ws.Start(ctx, 1, "Añadir el login")
	must(t, err)
	wantEqual(t, b.Rama, branch)
	wantEqual(t, b.Creada, true)
	wantEqual(t, e.originSHA(t, branch), e.originSHA(t, "develop"))
}

// Sin worktree, la rama se busca en origin por el número, según el último Fetch.
func TestBranchWithoutWorktree(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	e.pushBranch(t, "develop", "issue_7_de_la_persona", map[string]string{"agents_plans/7-mio/plan.md": "x\n"})
	wantEqual(t, ok(e.ws.Branch(ctx, 7))(t), "")
	must(t, e.ws.Fetch(ctx))
	wantEqual(t, ok(e.ws.Branch(ctx, 7))(t), "issue_7_de_la_persona")
	wantEqual(t, ok(e.ws.IssueFolder(ctx, 7, "Otra cosa"))(t), "agents_plans/7-mio")

	_, err := e.ws.IssueFolder(ctx, 8, "Sin rama")
	wantIs(t, err, workspace.ErrNotFound)

	e.pushBranch(t, "develop", "issue_7_otra", map[string]string{"otra.txt": "x\n"})
	must(t, e.ws.Fetch(ctx))
	_, err = e.ws.Branch(ctx, 7)
	wantIs(t, err, workspace.ErrSeveralBranches)
	wantEqual(t, wantAs[*infra.Failure](t, err).Reason != "", true)
}

func TestIssueCycle(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	e.times = 2 // cada operación se puede repetir
	b, wt := e.start(t)

	mine, err := wt.CommitAll(ctx, "plan", true)
	must(t, err)
	pushed, err := e.ws.Push(ctx, 1)
	must(t, err)
	wantEqual(t, pushed.SHA, mine)
	wantEqual(t, e.originSHA(t, branch), mine)
	wantEqual(t, ok(e.ws.Contains(ctx, mine, b.SHA))(t), true)
	wantEqual(t, ok(e.ws.Contains(ctx, mine, strings.Repeat("a", 40)))(t), false)

	theirs := e.pushBranch(t, branch, branch, map[string]string{"persona.txt": "x\n"})
	pulled, err := e.ws.Pull(ctx, 1)
	must(t, err)
	wantEqual(t, pulled.SHA, theirs)

	devSHA := e.pushDevelop(t, map[string]string{"nuevo.txt": "x\n"})
	updated, err := e.ws.Update(ctx, 1)
	must(t, err)
	wantEqual(t, updated.SHA, e.originSHA(t, branch))
	status, err := e.ws.Status(ctx, 1, mine, devSHA)
	must(t, err)
	wantEqual(t, []bool{status.BaseDentro, status.DesciendeDe, status.Contiene}, []bool{true, true, true})

	// Close no se repite: tras acabar bien ya no hay rama.
	e.times = 1
	plan := filepath.Join(t.TempDir(), "PLAN.md")
	must(t, os.WriteFile(plan, []byte("el plan\n"), 0o600))
	closed, err := e.ws.Close(ctx, 1, "feat(#1):Login", map[string]string{"PLAN.md": plan}, func() string { return "test -f PLAN.md" }, discard)
	must(t, err)
	wantEqual(t, closed.Squash, e.originSHA(t, "develop"))
	wantNoDir(t, b.Worktree)
	wantEqual(t, ok(e.ws.Branch(ctx, 1))(t), "")
	wantEqual(t, ok(e.ws.Worktrees(ctx))(t), nil)
	_, err = e.ws.Close(ctx, 1, "feat(#1):Login", nil, nil, discard)
	wantIs(t, err, workspace.ErrNotFound)
}

// conflicted es un env con la rama del issue 1 y la de desarrollo cambiando README.md, y el SHA de
// esta.
func conflicted(t *testing.T) (e *env, wt *workspace.Local, devSHA string) {
	t.Helper()
	e = prepared(t)
	_, wt = e.start(t)
	write(t, e.worktreeDir(), "README.md", "del issue\n")
	_, err := wt.CommitAll(t.Context(), "en el issue", false)
	must(t, err)
	_, err = e.ws.Push(t.Context(), 1)
	must(t, err)
	devSHA = e.pushDevelop(t, map[string]string{"README.md": "de develop\n", "nuevo.txt": "x\n"})
	_, err = e.ws.Update(t.Context(), 1)
	wantEqual(t, wantAs[*workspace.ConflictError](t, err).Files, []string{"README.md"})
	return e, wt, devSHA
}

func TestContinue(t *testing.T) {
	ctx := t.Context()
	e, wt, devSHA := conflicted(t)
	dir := e.worktreeDir()

	// El agente no toca nada: quedan los bloques y el merge sigue a medias.
	_, err := e.ws.Continue(ctx, 1)
	wantEqual(t, wantAs[*workspace.ConflictError](t, err).Files, []string{"README.md"})
	wantEqual(t, ok(wt.MergeInProgress(ctx))(t), true)
	// MergeChanges da los ficheros con bloques, que no están como en ningún lado.
	wantEqual(t, ok(e.ws.MergeChanges(ctx, 1, devSHA))(t), []string{"README.md"})

	write(t, dir, "README.md", "resuelto\n")
	write(t, dir, "notas.md", "cómo\n")
	wantEqual(t, ok(e.ws.MergeChanges(ctx, 1, devSHA))(t), []string{"README.md", "notas.md"})
	// Repetido, como si se hubiera perdido la respuesta.
	e.times = 2
	updated, err := e.ws.Continue(ctx, 1)
	must(t, err)
	wantEqual(t, updated.SHA, e.originSHA(t, branch))
	wantEqual(t, updated.Fusionada, true)
	wantEqual(t, ok(wt.MergeInProgress(ctx))(t), false)
	wantEqual(t, gitRun(t, e.origin, "show", branch+":notas.md"), "cómo")
}

func TestConflictStatus(t *testing.T) {
	ctx := t.Context()
	e, wt, _ := conflicted(t)
	dir := e.worktreeDir()
	before := ok(wt.RevParse(ctx, "HEAD"))(t)
	// Los bloques commiteados a mano.
	gitRun(t, dir, "add", "-A")
	gitRun(t, dir, "commit", "-q", "--no-edit")
	status, err := e.ws.Status(ctx, 1, before, "")
	must(t, err)
	files, err := workspace.ConflictFiles(status.Bloques)
	must(t, err)
	wantEqual(t, files, []comment.ConflictFile{{Path: "README.md", Lines: []int{1}}})
}

func TestAbort(t *testing.T) {
	ctx := t.Context()
	e, wt, _ := conflicted(t)
	must(t, e.ws.Abort(ctx, 1))
	wantEqual(t, ok(wt.MergeInProgress(ctx))(t), false)
}

// Cada manera en que una sesión puede dejar el worktree, descartada.
func TestDiscard(t *testing.T) {
	for name, leave := range map[string]func(t *testing.T, dir string){
		"sin commitear": func(t *testing.T, dir string) { write(t, dir, "README.md", "otra cosa\n") },
		"con commits": func(t *testing.T, dir string) {
			commit(t, dir, "del agente", map[string]string{"a.txt": "x\n"})
		},
		"HEAD separado": func(t *testing.T, dir string) {
			gitRun(t, dir, "switch", "-q", "--detach")
			commit(t, dir, "suelto", map[string]string{"a.txt": "x\n"})
		},
		"otra rama": func(t *testing.T, dir string) { gitRun(t, dir, "switch", "-q", "-c", "otra") },
	} {
		t.Run(name, func(t *testing.T) {
			ctx := t.Context()
			e := prepared(t)
			b, wt := e.start(t)
			local, err := wt.CommitAll(ctx, "sin subir", true)
			must(t, err)
			leave(t, b.Worktree)
			write(t, b.Worktree, "traza.log", "x\n")

			must(t, e.ws.Discard(ctx, 1, local))
			wantEqual(t, ok(wt.HeadBranch(ctx))(t), branch)
			wantEqual(t, ok(wt.RevParse(ctx, "HEAD"))(t), local)
			wantEqual(t, ok(wt.WorkingChanges(ctx))(t), nil)

			must(t, e.ws.Discard(ctx, 1, ""))
			wantEqual(t, ok(wt.RevParse(ctx, "HEAD"))(t), b.SHA)
			if _, err := os.Stat(filepath.Join(b.Worktree, "traza.log")); err != nil {
				t.Errorf("se ha borrado un fichero ignorado: %v", err)
			}
		})
	}
}

// Remove tira el trabajo, esté como esté el worktree, y se puede repetir.
func TestRemove(t *testing.T) {
	for name, leave := range map[string]func(t *testing.T, dir string){
		"limpio":        func(*testing.T, string) {},
		"sin commitear": func(t *testing.T, dir string) { write(t, dir, "a.txt", "x\n") },
		"HEAD separado": func(t *testing.T, dir string) { gitRun(t, dir, "switch", "-q", "--detach") },
		"otra rama":     func(t *testing.T, dir string) { gitRun(t, dir, "switch", "-q", "-c", "otra") },
		"sin carpeta":   func(t *testing.T, dir string) { must(t, os.RemoveAll(dir)) },
	} {
		t.Run(name, func(t *testing.T) {
			ctx := t.Context()
			e := prepared(t)
			b, _ := e.start(t)
			leave(t, b.Worktree)

			removed, err := e.ws.Remove(ctx, 1, false)
			must(t, err)
			wantEqual(t, removed, workspace.Removed{Rama: branch, SHA: b.SHA, RamaRemotaBorrada: true})
			wantNoDir(t, b.Worktree)
			must(t, e.ws.Fetch(ctx))
			wantEqual(t, ok(e.ws.Branch(ctx, 1))(t), "")

			removed, err = e.ws.Remove(ctx, 1, false)
			must(t, err)
			wantEqual(t, removed, workspace.Removed{})
		})
	}
}

func TestRemoveMergingKeepingRemote(t *testing.T) {
	ctx := t.Context()
	e, _, _ := conflicted(t)
	sha := e.originSHA(t, branch)
	_, err := e.ws.Remove(ctx, 1, true)
	must(t, err)
	wantNoDir(t, e.worktreeDir())
	wantEqual(t, e.originSHA(t, branch), sha)
	must(t, e.ws.Fetch(ctx))
	wantEqual(t, ok(e.ws.Branch(ctx, 1))(t), branch)

	// La rama sigue y Start la recupera.
	b, _ := e.start(t)
	wantEqual(t, b.SHA, sha)
}

// La parada corta las operaciones con el error de Retry.
func TestRetryError(t *testing.T) {
	e := prepared(t)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err := e.ws.Start(ctx, 1, "x")
	if !errors.Is(err, context.Canceled) {
		t.Errorf("error = %v", err)
	}
}

// CopyBranch deja una copia suelta y limpia de la rama, sin los cambios del worktree.
func TestCopyBranch(t *testing.T) {
	ctx := t.Context()
	e := prepared(t)
	b, _ := e.start(t)
	must(t, os.WriteFile(filepath.Join(b.Worktree, "sin_commit.txt"), []byte("x\n"), 0o600))

	dir := filepath.Join(t.TempDir(), "copia")
	must(t, e.ws.CopyBranch(ctx, dir, b.Rama, b.SHA))
	wantEqual(t, gitRun(t, dir, "rev-parse", "HEAD"), b.SHA)
	wantEqual(t, gitRun(t, dir, "symbolic-ref", "--short", "HEAD"), b.Rama)
	wantEqual(t, gitRun(t, dir, "status", "--porcelain"), "")

	other := filepath.Join(t.TempDir(), "copia")
	err := e.ws.CopyBranch(ctx, other, b.Rama, strings.Repeat("0", 40))
	if err == nil || !strings.Contains(err.Error(), "y no en 0000") {
		t.Errorf("con otro commit: CopyBranch = %v", err)
	}
}
