package factory

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// requireStopped falla si la vuelta del issue n no ha acabado como una parada limpia: su worktree,
// si lo tiene, en su rama y sin merge ni cambios sin commitear, el issue sin la etiqueta, y su línea
// final cortada. A la VM la para agent-sandbox al cancelarse el contexto.
func requireStopped(t *testing.T, e *startEnv, n int) {
	t.Helper()
	requireWorktreeClean(t, e, n)
	if labels := e.gh.Issues[n-1].Labels; slices.Contains(labels, issues.WorkingLabel) {
		t.Errorf("el issue %d sigue con la etiqueta: %q", n, labels)
	}
	requireTurnEnd(t, e, n, telemetry.ResultCut, "")
}

// requireWorktreeClean falla si el worktree del issue n no está en su rama, sin merge a medias ni
// cambios sin commitear.
func requireWorktreeClean(t *testing.T, e *startEnv, n int) {
	t.Helper()
	dir := e.worktree(n)
	if head := setupGit(t, dir, "symbolic-ref", "--short", "HEAD"); head != issueBranch(n) {
		t.Errorf("el worktree está en %s; quiere %s", head, issueBranch(n))
	}
	if _, err := fakes.RunGit(t.Context(), dir, "rev-parse", "-q", "--verify", "MERGE_HEAD"); err == nil {
		t.Error("queda un merge a medias en el worktree del issue")
	}
	if status := setupGit(t, dir, "status", "--porcelain"); status != "" {
		t.Errorf("el worktree tiene cambios sin commitear:\n%s", status)
	}
}

// stopScript es una orden de sh que avisa de que se ha llegado a ella y se queda esperando: con el
// aviso se llama a cancel, así que proc mata lo que la ha lanzado a mitad.
func stopScript(t *testing.T, cancel func()) string {
	t.Helper()
	fifo := filepath.Join(t.TempDir(), "parada")
	if err := syscall.Mkfifo(fifo, 0o600); err != nil {
		t.Fatal(err)
	}
	go func() {
		// Se bloquea hasta que la orden escribe.
		if _, err := os.ReadFile(filepath.Clean(fifo)); err == nil {
			cancel()
		}
	}()
	t.Cleanup(func() {
		// Si la orden no ha llegado a escribir, abrir la fifo para escribir despierta la goroutine.
		if w, err := os.OpenFile(filepath.Clean(fifo), os.O_WRONLY|syscall.O_NONBLOCK, 0); err == nil {
			_ = w.Close()
		}
	})
	return "echo parada >" + shQuote(fifo) + "\nexec sleep 60\n"
}

// La parada con el agente de fase en marcha quita la etiqueta, deja el worktree sin cambios y la
// vuelta cortada sin subir nada, aunque el agente ya tenga commits: Run devuelve nil. Los commits sin
// subir los tira la vuelta siguiente del issue antes de empezar.
func TestStopWhileTheAgentRuns(t *testing.T) {
	e, f, n := workEnv(t, Options{})
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	var left string
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
		agent.Phase: func(ctx context.Context, spec sandboxes.RunSpec) sandboxes.RunResult {
			left = fakes.AgentCommit(ctx, t, spec.Project, "[Implementando] a medias", "a medias.txt")
			leaveChanges(t, spec.Project)
			cancel()
			<-ctx.Done()
			return fakes.Failed(143)
		},
	})
	if err := f.Run(ctx); err != nil {
		t.Fatalf("Run = %v tras la parada; se esperaba nil", err)
	}

	requireStopped(t, e, n)
	requireCleanOnDev(t, e.testEnv)
	if got := issueSubjects(t, e, n); len(got) != 0 {
		t.Errorf("se ha subido a issue_%d_* %q", n, got)
	}
	want := slices.Concat([]string{"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue_1_un_issue"}, workWrites(n)[:3], []string{"label #1 -" + issues.WorkingLabel})
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 cortada normal"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}

	// La vuelta siguiente.
	f = e.started(t, Options{RunOnce: true})
	e.agents.Agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
		if head, err := fakes.RunGit(ctx, dir, "rev-parse", "HEAD"); err != nil || head == left {
			t.Errorf("HEAD del worktree = %s, %v; sigue el commit sin subir de la vuelta cortada", head, err)
		}
	}, nil)
	runOnce(t, e, f, nil)
	if got, want := issueSubjects(t, e, n), []string{"[Implementando] sin commits"}; !slices.Equal(got, want) {
		t.Errorf("commits de issue_%d_* = %q, se esperaban %q", n, got, want)
	}
}

// La parada con el squash del cierre hecho y sin subir, durante la red de seguridad, no sube nada a
// la rama de desarrollo ni deja el worktree temporal del cierre.
func TestStopWithTheSquashNotPushed(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	e.agents.Verify = stopScript(t, cancel)
	if err := f.Run(ctx); err != nil {
		t.Fatalf("Run = %v tras la parada; se esperaba nil", err)
	}

	requireStopped(t, e, n)
	requireCloneClean(t, e)
	requireRemote(t, f, n, sha)
	if got, want := devSubjects(t, e), []string{"inicio"}; !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q; se esperaba sin tocar, %q", got, want)
	}
	if written(e, "push develop") || written(e, "### Cerrado") || written(e, "close #1") {
		t.Errorf("se ha seguido con el cierre: escrituras %q", e.gh.Writes)
	}
}

// La parada mientras se trae la rama de desarrollo, a mitad del merge o con el merge hecho y sin
// subir, deja el worktree sin merge ni cambios, el clon como estaba e issue_N_* sin tocar en GitHub.
func TestStopWithTheMergeOnTheHost(t *testing.T) {
	for _, tc := range []struct {
		name string
		stop func(t *testing.T, e *startEnv, cancel func())
	}{
		{"durante el merge", func(t *testing.T, e *startEnv, cancel func()) {
			e.cloneHook(t, "pre-merge-commit", stopScript(t, cancel))
		}},
		{"antes de subirlo", func(t *testing.T, e *startEnv, cancel func()) {
			e.onPush(t, `[ "$ref" = refs/heads/issue_1_un_issue ] || exit 0`+"\n"+stopScript(t, cancel))
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, issue, _ := devEnvWith(t, Options{}, false)
			e.workingAgents(t)
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			tc.stop(t, e, cancel)
			if err := f.Run(ctx); err != nil {
				t.Fatalf("Run = %v tras la parada; se esperaba nil", err)
			}

			requireStopped(t, e, n)
			requireCloneClean(t, e)
			if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != issue {
				t.Errorf("issue_1_un_issue = %s; se esperaba sin tocar, %s", got, issue)
			}
		})
	}
}

// Con --run-once, un fallo de GitHub dentro de work con la etiqueta ya puesta hace la misma limpieza
// que la parada: worktree limpio, etiqueta quitada y línea final cortada; Run devuelve
// infra.ErrWouldWait.
func TestRunOnceWaitInsideWork(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.workingAgents(t)
	e.gh.Errs["Comment"] = []fakes.Injected{{Err: unavailable("x")}}
	err := f.Run(t.Context())
	requireSpent(t, e)
	if !errors.Is(err, infra.ErrWouldWait) || !errors.Is(err, github.ErrUnavailable) {
		t.Fatalf("Run = %v; se esperaba infra.ErrWouldWait con el fallo de GitHub", err)
	}
	requireStopped(t, e, n)
	requireCleanOnDev(t, e.testEnv)
	if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 cortada normal"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// Las vueltas cortadas por una parada no cuentan para los fallos ni cortan su cuenta: con dos fallos
// separados por una vuelta cortada, la cuenta es dos; con un fallo más, la ronda fallos solo tiene
// los tres fallos.
func TestCutTurnsDoNotCountAsFailures(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colPending)
	failing := byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, fakes.Failed(1), nil)})
	turn := func(agents fakes.AgentFunc, want error) {
		t.Helper()
		f := e.started(t, Options{RunOnce: true})
		e.agents.Agent = agents
		if err := f.Run(t.Context()); !errors.Is(err, want) || (err == nil) != (want == nil) {
			t.Fatalf("Run = %v; se esperaba %v", err, want)
		}
	}
	cut := func() {
		t.Helper()
		e.gh.Errs["Comment"] = []fakes.Injected{{Err: unavailable("x")}}
		turn(phaseAgents(t, nil, nil), infra.ErrWouldWait)
	}
	turn(failing, nil)
	cut()
	turn(failing, nil)
	cut()
	if got := consecutiveFailures(t, e, n); got != 2 {
		t.Fatalf("%d fallos seguidos; se esperaban 2", got)
	}
	requireNoFailuresRound(t, e, n)
	turn(failing, nil)
	sha := setupGit(t, e.origin, "rev-parse", issueBranch(n))
	requireFailuresRound(t, e, n, sha, "rc 1", "rc 1", "rc 1")
	want := []string{
		"1 iniciada normal", "1 fallo normal", "2 iniciada normal", "2 cortada normal", "3 iniciada normal", "3 fallo normal",
		"4 iniciada normal", "4 cortada normal", "5 iniciada normal", "5 fallo normal",
	}
	if got := e.turns(t, n); !slices.Equal(got, want) {
		t.Errorf("telemetría = %q\nse esperaba %q", got, want)
	}
}

// Una vuelta cortada por una caída (su iniciada sin final, con la etiqueta puesta) se recoge al
// relanzar el Engine: el arranque quita la etiqueta, y la vuelta siguiente la cuenta como fallo
// «vuelta cortada». Con fallos_max fallos seguidos y el último una caída, la vuelta siguiente no
// lanza nada: su línea es fallo y abre la ronda fallos, con una fila por fallo y la suya. Si el
// último es una línea fallo, la ronda ya la intentó recordTurn, y la vuelta se lanza como siempre.
func TestTurnCutByACrash(t *testing.T) {
	cut, failed := telemetry.ReasonCut, telemetry.ResultFailed
	for _, tc := range []struct {
		name   string
		before []string // las vueltas de antes: "" es una caída
		reason string   // el motivo de la línea fallo de la vuelta: rc 1 si lanza el agente
		rows   []string // los motivos de la ronda fallos; nil, sin ronda
	}{
		{"una caída", []string{""}, "rc 1", nil},
		{"fallos_max caídas", []string{"", "", ""}, reasonAfterCut, []string{cut, cut, cut, reasonAfterCut}},
		{"fallos y una caída", []string{failed, failed, ""}, reasonAfterCut, []string{"rc 1", "rc 1", cut, reasonAfterCut}},
		{"una caída y fallos", []string{"", failed, failed}, "rc 1", []string{cut, "rc 1", "rc 1", "rc 1"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			n := e.issueIn(colPending)
			for _, result := range tc.before {
				writeTurn(t, e, n, result)
			}
			e.gh.Issues[n-1].Labels = []string{issues.WorkingLabel}
			f := e.started(t, Options{RunOnce: true})
			if labels := e.gh.Issues[n-1].Labels; len(labels) != 0 {
				t.Errorf("etiquetas tras arrancar = %q; se esperaba ninguna", labels)
			}
			e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, fakes.Failed(1), nil)})
			runOnce(t, e, f, nil)
			requireCrashTurn(t, e, n, tc.reason, tc.rows)
		})
	}
}

// requireCrashTurn falla si la vuelta del issue n tras unas caídas no ha acabado en fallo con
// reason, si ha lanzado el agente sin que reason sea su rc 1 (o al revés), o si no ha dejado una sola
// ronda fallos con los motivos rows (ninguna con rows nil).
func requireCrashTurn(t *testing.T, e *startEnv, n int, reason string, rows []string) {
	t.Helper()
	requireTurnEnd(t, e, n, telemetry.ResultFailed, reason)
	ran := reason != reasonAfterCut
	if runs := countCalls(e.agents.Calls, "Run"); (runs > 0) != ran {
		t.Errorf("%d Run; se esperaba que se lanzara el agente: %v", runs, ran)
	}
	if rows == nil {
		requireNoFailuresRound(t, e, n)
		return
	}
	// Sin agente nadie crea issue_1_un_issue: la marca lleva la rama de desarrollo.
	marked := e.cfg.DevBranch
	if ran {
		marked = issueBranch(n)
	}
	requireFailuresRound(t, e, n, setupGit(t, e.origin, "rev-parse", marked), rows...)
	if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 1 {
		t.Errorf("%d rondas fallos; se esperaba una", got)
	}
}

// La ronda fallos de las caídas no se vuelve a abrir mientras no haya otro fallo: la vuelta que
// aplica «Reintentar» lo aplica, y con la tarjeta movida a mano a Pendiente la vuelta se lanza, y es
// su fallo el que abre otra.
func TestRoundAfterCrashesIsNotReopened(t *testing.T) {
	for _, tc := range []struct {
		name   string
		answer func(e *startEnv, n int)
		check  func(t *testing.T, e *startEnv, n int)
		rounds int
	}{
		{
			name: "reintentar",
			answer: func(e *startEnv, n int) {
				tick(t, e, n, boxRetry)
				e.gh.PutCard(n, colAnswered)
			},
			check: func(t *testing.T, e *startEnv, n int) {
				requireTurnEnd(t, e, n, telemetry.ResultOK, "")
				requireCountsReset(t, e, n)
				requireOpenIn(t, e, n, colPending)
			},
			rounds: 1,
		},
		{
			name:   "a Pendiente a mano",
			answer: func(e *startEnv, n int) { e.gh.PutCard(n, colPending) },
			check: func(t *testing.T, e *startEnv, n int) {
				requireTurnEnd(t, e, n, telemetry.ResultFailed, "rc 1")
				if runs := countCalls(e.agents.Calls, "Run"); runs == 0 {
					t.Error("con la tarjeta en Pendiente no se ha lanzado el agente")
				}
			},
			rounds: 2,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			for range e.cfg.MaxFailures {
				writeTurn(t, e, n, "")
			}
			runOnce(t, e, f, nil)
			requireTurnEnd(t, e, n, telemetry.ResultFailed, reasonAfterCut)
			tc.answer(e, n)
			e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, fakes.Failed(1), nil)})
			e.agents.Calls = nil
			runOnce(t, e, f, nil)
			tc.check(t, e, n)
			if got := titled(e, n, "### Fallos: falta tu ayuda"); got != tc.rounds {
				t.Errorf("%d rondas fallos; se esperaban %d", got, tc.rounds)
			}
		})
	}
}

// Las vueltas de respuesta que fallan o se caen terminando un cierre cortado tras «Cerrado» llegan a
// la ronda fallos, que no lo tapa: su línea es fallo, no bien (closedLater), y con «Reintentar» la vuelta
// siguiente termina el cierre (ADR-14 de agents_wiki/software-factory/factory/bucle/ADR.md).
func TestCrashesOverACutClose(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet)
	e.gh.Errs["Move"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	if got := titled(e, n, "### Cerrado"); got != 1 {
		t.Fatalf("%d comentarios «Cerrado»; se esperaba uno", got)
	}
	for range e.cfg.MaxFailures - 1 {
		writeTurn(t, e, n, "")
	}
	e.gh.Writes, e.agents.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, reasonAfterCut)
	if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 1 {
		t.Fatalf("%d rondas fallos; se esperaba una", got)
	}
	if got := e.turns(t, n); got[len(got)-1] != fmt.Sprintf("%d fallo respuesta", e.cfg.MaxFailures+1) {
		t.Errorf("telemetría = %q; la vuelta que abre la ronda acaba en fallo de respuesta", got)
	}
	if written(e, "### Cerrado") || countCalls(e.agents.Calls, "Run") != 0 {
		t.Errorf("escrituras %q, agent-sandbox %q; la vuelta que abre la ronda no toca el cierre", e.gh.Writes, e.agents.Calls)
	}
	tick(t, e, n, boxRetry)
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes, e.agents.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireCutResumed(t, e, n, "### Cerrado", github.CloseCompleted)
}

// Tras una vuelta que ha acabado bien no hay vuelta en curso: si la siguiente falla antes de elegir
// issue, la limpieza de Run no toca el worktree de la anterior.
func TestCleanupAfterAGoodTurnTouchesNothing(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		n := e.issueIn(colPending)
		e.workingAgents(t)
		f := e.started(t, Options{})
		notFound := fmt.Errorf("leer las tarjetas: %w", &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"})
		e.gh.Errs["Cards"] = []fakes.Injected{{}, {Err: notFound}}
		stop := runInBackground(t, f)
		synctest.Wait()
		left := filepath.Join(e.worktree(n), "de la persona.txt")
		if err := os.WriteFile(left, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		<-time.After(readDelay)
		synctest.Wait()
		stop()
		requireSpent(t, e)
		if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 bien normal"}; !slices.Equal(got, want) {
			t.Errorf("telemetría = %q, se esperaba %q", got, want)
		}
		if _, err := os.Stat(left); err != nil {
			t.Errorf("la limpieza sin vuelta en curso ha tocado el worktree: %v", err)
		}
	})
}

// leftWorktree deja el worktree del issue n, como lo dejó una vuelta de antes, y devuelve su
// carpeta.
func (e *startEnv) leftWorktree(t *testing.T, f *factory, n int) string {
	t.Helper()
	if _, err := f.ws.Start(t.Context(), n, "un issue"); err != nil {
		t.Fatal(err)
	}
	return e.worktree(n)
}

// leaveACutTurn deja en el worktree dir lo que deja una vuelta cortada: commits sin subir, un rebase
// a medias y cambios sin commit.
func leaveACutTurn(t *testing.T, dir string) {
	t.Helper()
	ctx := t.Context()
	fakes.AgentCommit(ctx, t, dir, "[Implementando] uno", "uno.md")
	fakes.AgentCommit(ctx, t, dir, "[Implementando] dos", "dos.md")
	if _, err := fakes.RunGit(ctx, dir, "rebase", "--exec", "false", "HEAD~1"); err == nil {
		t.Fatal("el rebase con un exec que falla ha acabado")
	}
	leaveChanges(t, dir)
}

// Al arrancar se recoge lo que dejó una caída sin subir nada: se quita la etiqueta de todos los
// issues y se borran los worktrees de los cerrados. Los de los abiertos se quedan como están, y la
// vuelta de cada issue los devuelve a origin/issue_N_* (también si la persona ha subido con el Engine
// parado), sin sus commits, sus cambios ni su rebase a medias.
func TestStartCleansWhatACrashLeft(t *testing.T) {
	e := newStartEnv(t)
	ctx := t.Context()
	loop, human, closed := e.issueIn(colPending), e.issueIn(colHuman), e.issueIn(colPending)
	e.pushOn(t, e.cfg.DevBranch, issueBranch(loop), "en el issue", map[string]string{"issue.md": "issue\n"})
	humanSHA := e.pushOn(t, e.cfg.DevBranch, issueBranch(human), "en humano", map[string]string{"humano.md": "humano\n"})
	closedSHA := e.pushOn(t, e.cfg.DevBranch, issueBranch(closed), "en cerrado", map[string]string{"cerrado.md": "cerrado\n"})
	f := e.started(t, Options{})
	dir := e.leftWorktree(t, f, loop)
	leaveACutTurn(t, dir)
	humanDir := e.leftWorktree(t, f, human)
	unpushed := fakes.AgentCommit(ctx, t, humanDir, "[Implementando] sin subir", "humano2.md")
	leaveChanges(t, e.leftWorktree(t, f, closed))
	e.gh.Issues[closed-1].Open = false
	e.gh.PutCard(closed, colDone)
	for _, n := range []int{loop, human, closed} {
		e.gh.Issues[n-1].Labels = []string{issues.WorkingLabel}
	}
	// La persona sube a issue_N_* con el Engine parado: el worktree no tiene ese commit.
	loopSHA := e.pushOn(t, issueBranch(loop), issueBranch(loop), "de la persona", map[string]string{"persona.md": "mío\n"})

	f, err := e.start(t)
	if err != nil {
		t.Fatal(err)
	}

	requireNoWorktree(t, e, closed)
	if head := setupGit(t, humanDir, "rev-parse", "HEAD"); head != unpushed {
		t.Errorf("el worktree de un issue abierto no se toca al arrancar: HEAD %s, se esperaba %s", head, unpushed)
	}
	for n, sha := range map[int]string{loop: loopSHA, human: humanSHA, closed: closedSHA} {
		if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != sha {
			t.Errorf("issue_%d_* = %s; se esperaba sin tocar, %s", n, got, sha)
		}
	}
	for _, i := range e.gh.Issues {
		if slices.Contains(i.Labels, issues.WorkingLabel) {
			t.Errorf("el issue %d sigue con la etiqueta", i.Number)
		}
	}

	f.opts = Options{RunOnce: true}
	seen := false
	e.agents.Agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
		seen = true
		requireDirAt(ctx, t, dir, issueBranch(loop), loopSHA)
	}, nil)
	if err := f.Run(t.Context()); err != nil {
		t.Fatal(err)
	}
	if !seen {
		t.Error("no se ha lanzado decidir-fase")
	}
}

// En cada vuelta se borra, sin subir nada, el worktree de un issue que la persona ha cerrado; el de
// uno que ha sacado del bucle y el de otro en el bucle, que la vuelta no elige, se quedan.
func TestTurnRemovesTheWorktreesOfTheClosedIssues(t *testing.T) {
	e := newStartEnv(t)
	ctx := t.Context()
	closed, moved, kept, picked := e.issueIn(colPending), e.issueIn(colPending), e.issueIn(colPending), e.issueIn(colPending)
	sha := e.pushOn(t, e.cfg.DevBranch, issueBranch(closed), "en el issue", map[string]string{"issue.md": "issue\n"})
	f := e.started(t, Options{RunOnce: true, Filter: Filter{Issue: picked}})
	for _, n := range []int{closed, moved, kept} {
		e.leftWorktree(t, f, n)
	}
	fakes.AgentCommit(ctx, t, e.worktree(closed), "[Implementando] sin subir", "sin subir.md")
	e.gh.Issues[closed-1].Open = false
	e.gh.PutCard(closed, colDone)
	e.gh.PutCard(moved, colBacklog)
	e.workingAgents(t)

	runOnce(t, e, f, nil)
	requireNoWorktree(t, e, closed)
	for _, n := range []int{moved, kept} {
		if _, err := os.Stat(e.worktree(n)); err != nil {
			t.Errorf("se ha borrado el worktree del issue %d: %v", n, err)
		}
	}
	if got := setupGit(t, e.origin, "rev-parse", issueBranch(closed)); got != sha {
		t.Errorf("issue_%d_* = %s; se esperaba sin tocar, %s", closed, got, sha)
	}
	if !strings.Contains(e.logs.String(), "borrado el worktree de un issue cerrado") {
		t.Errorf("el log no apunta el worktree borrado:\n%s", e.logs)
	}
}

// Un worktree de un issue cerrado que no se deja borrar al arrancar se deja como está, con un WARN, y
// la limpieza sigue con los demás; si es por la infraestructura, se espera (con --run-once,
// infra.ErrWouldWait).
func TestStartLeavesAWorktreeThatCannotBeRemoved(t *testing.T) {
	for _, down := range []bool{false, true} {
		t.Run(fmt.Sprintf("por la infraestructura %v", down), func(t *testing.T) {
			e := newStartEnv(t)
			locked, other := e.issueIn(colPending), e.issueIn(colPending)
			f := e.started(t, Options{})
			e.leftWorktree(t, f, locked)
			e.leftWorktree(t, f, other)
			for _, n := range []int{locked, other} {
				e.gh.Issues[n-1].Open = false
				e.gh.PutCard(n, colDone)
			}
			e.refuseRemove(t, locked, down)
			err := e.factory(t, Options{RunOnce: true}, "").Start(t.Context())
			if down {
				if !errors.Is(err, infra.ErrWouldWait) || !errors.Is(err, gitmanager.ErrUnavailable) {
					t.Fatalf("Start = %v; se esperaba infra.ErrWouldWait al borrar los worktrees", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			requireLeftWarning(t, e)
			// El otro se ha borrado igual.
			requireNoWorktree(t, e, other)
			if _, err := os.Stat(e.worktree(locked)); err != nil {
				t.Errorf("el worktree bloqueado no sigue: %v", err)
			}
		})
	}
}

// refuseRemove hace que no se pueda borrar el worktree del issue n: con down, porque git-manager
// remove falla como sin red; sin él, porque está bloqueado.
func (e *startEnv) refuseRemove(t *testing.T, n int, down bool) {
	t.Helper()
	if down {
		e.run.hook(func(r proc.Runner) proc.Runner { return noNetwork{Runner: r, order: "remove"} })
		return
	}
	setupGit(t, e.clone, "worktree", "lock", e.worktree(n))
}

// noNetwork es el proc.Runner de una factoría en la que la orden order de git-manager falla como sin
// red.
type noNetwork struct {
	proc.Runner
	order string
}

func (r noNetwork) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if gitManagerDoes(c, r.order) {
		return lostAnswer(c)
	}
	return r.Runner.Run(ctx, c)
}

// requireLeftWarning falla si el log de e no avisa de un worktree que no se ha podido borrar.
func requireLeftWarning(t *testing.T, e *startEnv) {
	t.Helper()
	if logs := e.logs.String(); !strings.Contains(logs, `level=WARN msg="no se ha podido borrar el worktree de un issue cerrado"`) {
		t.Errorf("el log no avisa del worktree que no se ha podido borrar:\n%s", logs)
	}
}

// En la vuelta, un worktree de un issue cerrado que no se deja borrar se deja, con un WARN, y la
// vuelta sigue hasta elegir; si es por la infraestructura, se espera (con --run-once,
// infra.ErrWouldWait).
func TestTurnLeavesAWorktreeThatCannotBeRemoved(t *testing.T) {
	for _, down := range []bool{false, true} {
		t.Run(fmt.Sprintf("por la infraestructura %v", down), func(t *testing.T) {
			e := newStartEnv(t)
			closed, picked := e.issueIn(colPending), e.issueIn(colPending)
			f := e.started(t, Options{RunOnce: true})
			e.leftWorktree(t, f, closed)
			e.gh.Issues[closed-1].Open = false
			e.gh.PutCard(closed, colDone)
			e.workingAgents(t)
			e.refuseRemove(t, closed, down)
			err := f.Run(t.Context())
			switch {
			case down && (!errors.Is(err, infra.ErrWouldWait) || !errors.Is(err, gitmanager.ErrUnavailable)):
				t.Fatalf("Run = %v; se esperaba infra.ErrWouldWait al borrar el worktree", err)
			case !down && err != nil:
				t.Fatal(err)
			case !down:
				requireLeftWarning(t, e)
				requireTurnEnd(t, e, picked, telemetry.ResultOK, "")
			}
		})
	}
}
