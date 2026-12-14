package gitmanager_test

import (
	"bytes"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
)

func TestStart(t *testing.T) {
	e := newEnv(t)
	got := e.start(t)
	want := gitmanager.Branch{
		Rama:     "issue_1_login",
		Worktree: filepath.Join(e.folder, "clon-wt-issue_1_login"),
		SHA:      e.originSHA(t, "develop"),
		Creada:   true,
	}
	if got != want {
		t.Errorf("Start = %+v; quiere %+v", got, want)
	}
	again, err := e.client.Start(t.Context(), 1, "otro_titulo", e.folder)
	must(t, err)
	want.Creada = false
	if again != want {
		t.Errorf("Start repetido = %+v; quiere %+v", again, want)
	}

	cmd := e.run.last()
	wantArgs := []string{
		"start", "1", "otro_titulo", "--carpeta", e.folder, "--repo", e.clone, "--base", "develop", "--json",
	}
	if !slices.Equal(cmd.Args, wantArgs) {
		t.Errorf("Args = %q; quiere %q", cmd.Args, wantArgs)
	}
	if cmd.Limit != 10*time.Minute {
		t.Errorf("Limit = %s", cmd.Limit)
	}
	for _, v := range []string{
		"GIT_MANAGER_TOKEN=" + token, "GIT_CONFIG_COUNT=2", "GIT_CONFIG_KEY_0=core.excludesFile", "GIT_AUTHOR_NAME=Fábrica de pruebas",
		"GIT_COMMITTER_EMAIL=fabrica@example.com",
	} {
		if !slices.Contains(cmd.Env, v) {
			t.Errorf("Env no tiene %q: %q", v, cmd.Env)
		}
	}
}

func TestStatus(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	st, err := e.client.Status(t.Context(), 1, "", "")
	must(t, err)
	if st.Rama != b.Rama || st.Worktree != b.Worktree || !st.Limpio || st.MergeEnCurso || !st.BaseDentro ||
		len(st.Conflictos) != 0 || st.PorDelante == nil || *st.PorDelante != 0 || *st.PorDetras != 0 {
		t.Errorf("Status = %+v", st)
	}

	fakes.AgentCommit(t.Context(), t, b.Worktree, "resto", "a.txt")
	commit(t, b.Worktree, "bloque", map[string]string{"b.txt": "<<<<<<< HEAD\nuno\n=======\ndos\n>>>>>>> otro\n"})
	dev := e.pushDevelop(t, map[string]string{"c.txt": "c\n"})
	st, err = e.client.Status(t.Context(), 1, b.SHA, dev)
	must(t, err)
	if !st.DesciendeDe || st.Contiene || st.BaseDentro || *st.PorDelante != 2 ||
		!slices.Equal(st.Bloques, []string{"b.txt:1"}) {
		t.Errorf("Status con desde y contiene = %+v (por delante %d)", st, *st.PorDelante)
	}
	st, err = e.client.Status(t.Context(), 1, "0000000", b.SHA)
	must(t, err)
	if st.DesciendeDe || !st.Contiene {
		t.Errorf("Status = %+v; quiere desciende_de false y contiene true", st)
	}
}

func TestPull(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	sha := e.pushIssue(t, b.Rama, map[string]string{"persona.txt": "x\n"})
	got, err := e.client.Pull(t.Context(), 1)
	must(t, err)
	if want := (gitmanager.Pulled{SHA: sha, Avanzada: true}); got != want {
		t.Errorf("Pull = %+v; quiere %+v", got, want)
	}
	got, err = e.client.Pull(t.Context(), 1)
	must(t, err)
	if got.Avanzada {
		t.Errorf("Pull repetido = %+v", got)
	}

	write(t, b.Worktree, "persona.txt", "cambiado\n")
	write(t, b.Worktree, "año nuevo.txt", "x\n")
	_, err = e.client.Pull(t.Context(), 1)
	dirty := wantAs[*gitmanager.DirtyError](t, err)
	if want := []string{"persona.txt", "año nuevo.txt"}; !slices.Equal(dirty.Files, want) {
		t.Errorf("Files = %q; quiere %q (%s)", dirty.Files, want, dirty.Msg)
	}
	gitRun(t, b.Worktree, "checkout", "-q", "--", ".")
	gitRun(t, b.Worktree, "clean", "-qfd")

	fakes.AgentCommit(t.Context(), t, b.Worktree, "local", "local.txt")
	e.pushIssue(t, b.Rama, map[string]string{"otra.txt": "x\n"})
	_, err = e.client.Pull(t.Context(), 1)
	wantIs(t, err, gitmanager.ErrOriginMoved)
}

func TestUpdate(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	fakes.AgentCommit(t.Context(), t, b.Worktree, "del issue", "a.txt")
	e.pushDevelop(t, map[string]string{"c.txt": "c\n"})
	got, err := e.client.Update(t.Context(), 1)
	must(t, err)
	if !got.Fusionada || got.SHA != e.originSHA(t, b.Rama) {
		t.Errorf("Update = %+v", got)
	}
	got, err = e.client.Update(t.Context(), 1)
	must(t, err)
	if got.Fusionada {
		t.Errorf("Update repetido = %+v", got)
	}

	// Un fichero ignorado que el merge pisaría.
	write(t, b.Worktree, "x.log", "mío\n")
	write(t, e.work, "x.log", "suyo\n")
	gitRun(t, e.work, "add", "-f", "x.log")
	e.pushDevelop(t, nil)
	_, err = e.client.Update(t.Context(), 1)
	dirty := wantAs[*gitmanager.DirtyError](t, err)
	if !slices.Equal(dirty.Files, []string{"x.log"}) {
		t.Errorf("Files = %q (%s)", dirty.Files, dirty.Msg)
	}
}

// conflict deja el issue 1 con un merge a medias, con conflicto en README.md.
func (e *env) conflict(t *testing.T) gitmanager.Branch {
	t.Helper()
	b := e.start(t)
	commit(t, b.Worktree, "del issue", map[string]string{"README.md": "del issue\n"})
	e.pushDevelop(t, map[string]string{"README.md": "de develop\n"})
	e.wantConflict(t)
	return b
}

func (e *env) wantConflict(t *testing.T) {
	t.Helper()
	_, err := e.client.Update(t.Context(), 1)
	got := wantAs[*gitmanager.ConflictError](t, err)
	if !slices.Equal(got.Files, []string{"README.md"}) {
		t.Errorf("Files = %q (%s)", got.Files, got.Msg)
	}
}

func (e *env) wantMerging(t *testing.T, want bool) {
	t.Helper()
	st, err := e.client.Status(t.Context(), 1, "", "")
	must(t, err)
	if st.MergeEnCurso != want {
		t.Errorf("MergeEnCurso = %v; quiere %v", st.MergeEnCurso, want)
	}
}

func TestContinueAndAbort(t *testing.T) {
	e := newEnv(t)
	b := e.conflict(t)
	e.wantMerging(t, true)

	_, err := e.client.Continue(t.Context(), 1)
	left := wantAs[*gitmanager.ConflictError](t, err)
	if !slices.Equal(left.Files, []string{"README.md"}) {
		t.Errorf("Files = %q (%s)", left.Files, left.Msg)
	}
	_, err = e.client.Pull(t.Context(), 1)
	if dirty := wantAs[*gitmanager.DirtyError](t, err); dirty.Files != nil {
		t.Errorf("con un merge a medias Files = %q", dirty.Files)
	}

	must(t, e.client.Abort(t.Context(), 1))
	e.wantMerging(t, false)
	wantIs(t, e.client.Abort(t.Context(), 1), gitmanager.ErrUsage)

	e.wantConflict(t)
	write(t, b.Worktree, "README.md", "los dos\n")
	write(t, b.Worktree, "suelto.txt", "x\n")
	_, err = e.client.Continue(t.Context(), 1)
	dirty := wantAs[*gitmanager.DirtyError](t, err)
	if !slices.Equal(dirty.Files, []string{"suelto.txt"}) {
		t.Errorf("Files = %q (%s)", dirty.Files, dirty.Msg)
	}
	must(t, os.Remove(filepath.Join(b.Worktree, "suelto.txt")))
	got, err := e.client.Continue(t.Context(), 1)
	must(t, err)
	if !got.Fusionada || got.SHA != e.originSHA(t, b.Rama) {
		t.Errorf("Continue = %+v", got)
	}
}

func TestPush(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	sha := fakes.AgentCommit(t.Context(), t, b.Worktree, "del issue", "a.txt")
	got, err := e.client.Push(t.Context(), 1)
	must(t, err)
	if want := (gitmanager.Pushed{SHA: sha, Subida: true}); got != want {
		t.Errorf("Push = %+v; quiere %+v", got, want)
	}
	got, err = e.client.Push(t.Context(), 1)
	must(t, err)
	if got.Subida {
		t.Errorf("Push repetido = %+v", got)
	}

	script(t, filepath.Join(e.origin, "hooks", "pre-receive"), "echo rama protegida >&2\nexit 1\n")
	fakes.AgentCommit(t.Context(), t, b.Worktree, "otro", "b.txt")
	_, err = e.client.Push(t.Context(), 1)
	refused := wantAs[*gitmanager.PushRefusedError](t, err)
	wantContains(t, strings.Join(refused.Lines, "\n"), "remote: rama protegida", "pre-receive hook declined")
}

func TestClose(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	fakes.AgentCommit(t.Context(), t, b.Worktree, "del issue", "a.txt")
	source := filepath.Join(t.TempDir(), "telemetria.jsonl")
	write(t, filepath.Dir(source), filepath.Base(source), "{}\n")

	var log bytes.Buffer
	got, err := e.client.Close(t.Context(), 1, "feat(#1):Login", map[string]string{"planes/t.jsonl": source},
		"echo verificando $GIT_MANAGER_SQUASH; test -f a.txt", &log)
	must(t, err)
	want := gitmanager.Closed{
		Squash: e.originSHA(t, "develop"), Rama: b.Rama, RamaRemotaBorrada: true, BaseLocalActualizada: true,
	}
	if got != want {
		t.Errorf("Close = %+v; quiere %+v", got, want)
	}
	wantContains(t, log.String(), "verificando "+got.Squash)
	if out := gitRun(t, e.origin, "show", got.Squash+":planes/t.jsonl"); out != "{}" {
		t.Errorf("planes/t.jsonl = %q", out)
	}
	if _, err := os.Stat(b.Worktree); !os.IsNotExist(err) {
		t.Errorf("el worktree sigue: %v", err)
	}
	cmd := e.run.last()
	if cmd.Limit != time.Hour+10*time.Minute {
		t.Errorf("Limit = %s", cmd.Limit)
	}
	wantIs(t, e.closeIssue(t), gitmanager.ErrNotFound)
}

func TestCloseVerifyFails(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	fakes.AgentCommit(t.Context(), t, b.Worktree, "del issue", "a.txt")
	before := e.originSHA(t, "develop")

	var log bytes.Buffer
	_, err := e.client.Close(t.Context(), 1, "feat(#1):Login", nil, "echo fallan los tests; exit 7", &log)
	wantIs(t, err, gitmanager.ErrVerifyFailed)
	wantContains(t, err.Error(), "fallan los tests", "code 7")
	wantContains(t, log.String(), "fallan los tests")
	if after := e.originSHA(t, "develop"); after != before {
		t.Errorf("develop se ha movido")
	}
}

func TestCloseOriginMoved(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	fakes.AgentCommit(t.Context(), t, b.Worktree, "del issue", "a.txt")
	// Alguien sube a develop mientras se verifica.
	verify := "cd '" + e.work + "' && git commit -q --allow-empty -m otro && git push -q origin develop"
	_, err := e.client.Close(t.Context(), 1, "feat(#1):Login", nil, verify, nil)
	wantIs(t, err, gitmanager.ErrOriginMoved)
	// Y ahora la base ya no está dentro del issue.
	wantIs(t, e.closeIssue(t), gitmanager.ErrBaseOutside)
}

func TestCloseErrors(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	wantIs(t, e.closeIssue(t), gitmanager.ErrNothingToMerge)

	fakes.AgentCommit(t.Context(), t, b.Worktree, "del issue", "a.txt")
	_, err := e.client.Close(t.Context(), 1, "m", map[string]string{"a=b": "x"}, "", nil)
	wantIs(t, err, gitmanager.ErrUsage)

	hook := filepath.Join(e.origin, "hooks", "pre-receive")
	script(t, hook, "while read -r _ _ ref; do [ \"$ref\" = refs/heads/develop ] && { echo protegida >&2; exit 1; }; done\nexit 0\n")
	refused := wantAs[*gitmanager.PushRefusedError](t, e.closeIssue(t))
	wantContains(t, strings.Join(refused.Lines, "\n"), "remote: protegida")
	must(t, os.Remove(hook))

	// Un hook que cambia el commit del squash.
	script(t, filepath.Join(e.clone, ".git", "hooks", "pre-commit"), "echo x >extra.txt\ngit add extra.txt\n")
	mismatch := wantAs[*gitmanager.MismatchError](t, e.closeIssue(t))
	if mismatch.Squash != e.originSHA(t, "develop") || !slices.Equal(mismatch.Files, []string{"extra.txt"}) {
		t.Errorf("MismatchError = %+v", mismatch)
	}
}

func TestRemove(t *testing.T) {
	e := newEnv(t)
	b := e.start(t)
	sha := fakes.AgentCommit(t.Context(), t, b.Worktree, "del issue", "a.txt")
	_, err := e.client.Push(t.Context(), 1)
	must(t, err)

	got, err := e.client.Remove(t.Context(), 1, true)
	must(t, err)
	if want := (gitmanager.Removed{Rama: b.Rama, SHA: sha}); got != want {
		t.Errorf("Remove = %+v; quiere %+v", got, want)
	}
	if e.originSHA(t, b.Rama) != sha {
		t.Errorf("la rama de origin no sigue")
	}
	if _, err := os.Stat(b.Worktree); !os.IsNotExist(err) {
		t.Errorf("el worktree sigue: %v", err)
	}
	_, err = e.client.Status(t.Context(), 1, "", "")
	wantIs(t, err, gitmanager.ErrNotFound)
}
