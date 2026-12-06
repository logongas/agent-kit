package factory

import (
	"context"
	"errors"
	"fmt"
	"io"
	"maps"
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
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// requireStopped falla si la vuelta del issue n no ha acabado como una parada limpia: su sandbox
// parado, sin la etiqueta, y su línea final cortada.
func requireStopped(t *testing.T, e *startEnv, n int) {
	t.Helper()
	box := sandboxes.IssueName(sandboxes.Prefix(config.Slug(e.cfg.Repo)), n)
	if countCalls(e.sbx.Calls, "Stop "+box) != 1 || e.sbx.Boxes[box].Running {
		t.Errorf("el sandbox %s no se ha parado una vez: llamadas a sbx %q", box, e.sbx.Calls)
	}
	if labels := e.gh.Issues[n-1].Labels; slices.Contains(labels, issues.WorkingLabel) {
		t.Errorf("el issue %d sigue con la etiqueta: %q", n, labels)
	}
	requireTurnEnd(t, e, n, telemetry.ResultCut, "")
}

// La parada con el agente de fase en marcha para su sandbox, quita la etiqueta y deja la vuelta
// cortada sin subir nada, aunque el agente ya tenga commits: Run devuelve nil.
func TestStopWhileTheAgentRuns(t *testing.T) {
	e, f, n := workEnv(t, Options{})
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), sbx.Exit{}, nil),
		agent.Phase: func(ctx context.Context, _, dir, _ string, _, _ io.Writer, _ []string) sbx.Exit {
			fakes.AgentCommit(ctx, t, dir, "[Implementando] a medias", "a medias.txt")
			cancel()
			<-ctx.Done()
			return sbx.Exit{Code: 143}
		},
	})
	if err := f.Run(ctx); err != nil {
		t.Fatalf("Run = %v tras la parada; se esperaba nil", err)
	}

	requireStopped(t, e, n)
	if got := issueSubjects(t, e, n); len(got) != 0 {
		t.Errorf("se ha subido a issue-%d %q", n, got)
	}
	want := slices.Concat([]string{"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue-1"}, workWrites(n)[:3], []string{"label #1 -" + issues.WorkingLabel})
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 cortada normal"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// La parada con el squash del cierre hecho y sin subir deja la rama de desarrollo del clon como
// origin/<rama>, sin subir nada.
func TestStopWithTheSquashNotPushed(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	hookGit(e, func(args []string) {
		if pushTo(args, e.cfg.DevBranch) {
			cancel()
		}
	})
	if err := f.Run(ctx); err != nil {
		t.Fatalf("Run = %v tras la parada; se esperaba nil", err)
	}

	requireStopped(t, e, n)
	requireCleanOnDev(t, e.testEnv)
	if got, want := devSubjects(t, e), []string{"inicio"}; !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q; se esperaba sin tocar, %q", got, want)
	}
	if written(e, "push develop") || written(e, "### Cerrado") || written(e, "close #1") {
		t.Errorf("se ha seguido con el cierre: escrituras %q", e.gh.Writes)
	}
}

// La parada mientras se trae la rama de desarrollo en el host, a mitad del merge o con el merge hecho
// y sin subir, deja el clon en la rama de desarrollo, sin el merge, y issue-N sin tocar.
func TestStopWithTheMergeOnTheHost(t *testing.T) {
	for _, tc := range []struct {
		name string
		stop func(t *testing.T, e *startEnv, f *factory, cancel func())
	}{
		{"durante el merge", stopDuringTheMerge},
		{"antes de subirlo", func(_ *testing.T, e *startEnv, f *factory, cancel func()) {
			hookGit(e, func(args []string) {
				if pushTo(args, "issue-1") {
					cancel()
				}
			})
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, issue, _ := devEnvWith(t, Options{}, false)
			e.workingAgents(t)
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			tc.stop(t, e, f, cancel)
			if err := f.Run(ctx); err != nil {
				t.Fatalf("Run = %v tras la parada; se esperaba nil", err)
			}

			requireCleanOnDev(t, e.testEnv)
			requireCloneClean(t, e)
			if !strings.Contains(e.logs.String(), "el clon no estaba en la rama de desarrollo") {
				t.Errorf("el clon no se ha devuelto a la rama de desarrollo desde HEAD separado:\n%s", e.logs)
			}
			if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != issue {
				t.Errorf("issue-1 = %s; se esperaba sin tocar, %s", got, issue)
			}
			requireTurnEnd(t, e, n, telemetry.ResultCut, "")
			if labels := e.gh.Issues[n-1].Labels; slices.Contains(labels, issues.WorkingLabel) {
				t.Errorf("el issue sigue con la etiqueta: %q", labels)
			}
		})
	}
}

// stopDuringTheMerge hace que la parada llegue mientras git hace el merge en el host: el hook
// pre-merge-commit avisa por una fifo y se queda esperando, y entonces se cancela, así que proc mata
// git y el hook a mitad del merge. git aún no ha escrito MERGE_HEAD (lo escribe al volver el hook):
// queda HEAD separado con el índice del merge, que deshacen SwitchDev y ResetHard.
func stopDuringTheMerge(t *testing.T, e *startEnv, _ *factory, cancel func()) {
	t.Helper()
	fifo := filepath.Join(t.TempDir(), "merge")
	if err := syscall.Mkfifo(fifo, 0o600); err != nil {
		t.Fatal(err)
	}
	writeHook(t, filepath.Join(e.clone, ".git", "hooks", "pre-merge-commit"), "echo merge > '"+fifo+"'\nexec sleep 60\n")
	go func() {
		// Se bloquea hasta que el hook escribe.
		if _, err := os.ReadFile(filepath.Clean(fifo)); err == nil {
			cancel()
		}
	}()
	t.Cleanup(func() {
		// Si el hook no ha llegado a escribir, abrir la fifo para escribir despierta la goroutine.
		if w, err := os.OpenFile(filepath.Clean(fifo), os.O_WRONLY|syscall.O_NONBLOCK, 0); err == nil {
			_ = w.Close()
		}
	})
}

// Con --run-once, un fallo de GitHub dentro de work con la etiqueta ya puesta hace la misma limpieza
// que la parada: sandbox parado, etiqueta quitada y línea final cortada; Run devuelve infra.ErrWouldWait.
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
	failing := byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)})
	turn := func(agents fakes.AgentFunc, want error) {
		t.Helper()
		f := e.started(t, Options{RunOnce: true})
		e.sbx.Agent = agents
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
	sha := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n))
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
			e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)})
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
	if runs := countCalls(e.sbx.Calls, "Run"); (runs > 0) != ran {
		t.Errorf("%d Run; se esperaba que se lanzara el agente: %v", runs, ran)
	}
	if rows == nil {
		requireNoFailuresRound(t, e, n)
		return
	}
	// Sin agente nadie crea issue-1: la marca lleva la rama de desarrollo.
	marked := e.cfg.DevBranch
	if ran {
		marked = workspace.IssueBranch(n)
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
				if runs := countCalls(e.sbx.Calls, "Run"); runs == 0 {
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
			e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)})
			e.sbx.Calls = nil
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
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	e.gh.Errs["SetColumn"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	if got := titled(e, n, "### Cerrado"); got != 1 {
		t.Fatalf("%d comentarios «Cerrado»; se esperaba uno", got)
	}
	for range e.cfg.MaxFailures - 1 {
		writeTurn(t, e, n, "")
	}
	e.gh.Writes, e.sbx.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, reasonAfterCut)
	if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 1 {
		t.Fatalf("%d rondas fallos; se esperaba una", got)
	}
	if got := e.turns(t, n); got[len(got)-1] != fmt.Sprintf("%d fallo respuesta", e.cfg.MaxFailures+1) {
		t.Errorf("telemetría = %q; la vuelta que abre la ronda acaba en fallo de respuesta", got)
	}
	if written(e, "### Cerrado") || countCalls(e.sbx.Calls, "Run") != 0 {
		t.Errorf("escrituras %q, sbx %q; la vuelta que abre la ronda no toca el cierre", e.gh.Writes, e.sbx.Calls)
	}
	tick(t, e, n, boxRetry)
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes, e.sbx.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireCutResumed(t, e, n, "### Cerrado", github.CloseCompleted)
}

// Tras una vuelta que ha acabado bien no hay vuelta en curso: si la siguiente falla antes de elegir
// issue, la limpieza de Run no para el sandbox de la anterior.
func TestCleanupAfterAGoodTurnStopsNothing(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		n := e.issueIn(colPending)
		e.workingAgents(t)
		f := e.started(t, Options{})
		notFound := fmt.Errorf("leer las tarjetas: %w", &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"})
		e.gh.Errs["Cards"] = []fakes.Injected{{}, {Err: notFound}}
		stop := runInBackground(t, f)
		synctest.Wait()
		<-time.After(readDelay)
		synctest.Wait()
		stop()
		requireSpent(t, e)
		if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 bien normal"}; !slices.Equal(got, want) {
			t.Errorf("telemetría = %q, se esperaba %q", got, want)
		}
		if stops := countCalls(e.sbx.Calls, "Stop"); stops != 0 {
			t.Errorf("%d Stop sin vuelta en curso; se esperaba ninguno", stops)
		}
	})
}

// leftBox deja en el fake el sandbox name, como lo dejó una vuelta de antes, en la rama branch y en
// ref del clon del Engine.
func (e *startEnv) leftBox(t *testing.T, name, branch, ref string) {
	t.Helper()
	e.sbx.SetTemplate("software-factory-java-angular:0123456789ab")
	if err := e.sbx.Prepare(t.Context(), name, branch, ref); err != nil {
		t.Fatal(err)
	}
}

// leaveACutTurn deja en el clon dir de un sandbox lo que deja una vuelta cortada: commits sin subir,
// un rebase a medias, cambios sin commit y una compilación ignorada por git, en target/.
func leaveACutTurn(t *testing.T, dir string) {
	t.Helper()
	ctx := t.Context()
	fakes.AgentCommit(ctx, t, dir, "[Implementando] uno", "uno.md")
	fakes.AgentCommit(ctx, t, dir, "[Implementando] dos", "dos.md")
	if _, err := fakes.RunGit(ctx, dir, "rebase", "--exec", "false", "HEAD~1"); err == nil {
		t.Fatal("el rebase con un exec que falla ha acabado")
	}
	leaveChanges(t, dir)
	if err := os.WriteFile(filepath.Join(dir, ".git", "info", "exclude"), []byte("target/\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "target"), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "target", "app.jar"), []byte("viejo\n"), 0o600); err != nil {
		t.Fatal(err)
	}
}

// boxDir es el clon del sandbox name del fake.
func boxDir(e *startEnv, name string) string {
	e.sbx.Mu.Lock()
	defer e.sbx.Mu.Unlock()
	return e.sbx.Boxes[name].Dir
}

// Al arrancar se recoge lo que dejó una caída sin subir nada: el sandbox de un issue en el bucle
// vuelve a origin/issue-N (también si la persona ha subido con el Engine parado), sin sus commits,
// sus cambios, su rebase a medias ni lo ignorado; se borran el de un issue en Humano, el de un issue
// en el bucle sin issue-N y el de una red de seguridad; el de otra factoría no se toca, y la
// etiqueta se quita de todos los issues, también de los cerrados.
func TestStartCleansWhatACrashLeft(t *testing.T) {
	e := newStartEnv(t)
	ctx := t.Context()
	loop, human, noBranch := e.issueIn(colPending), e.issueIn(colHuman), e.issueIn(colPending)
	closed := e.issueIn(colDone)
	e.gh.Issues[closed-1].Open = false
	for _, n := range []int{loop, human, closed} {
		e.gh.Issues[n-1].Labels = []string{issues.WorkingLabel}
	}
	e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(loop), "en el issue", map[string]string{"issue.md": "issue\n"})
	humanSHA := e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(human), "en humano", map[string]string{"humano.md": "humano\n"})
	setupGit(t, e.clone, "fetch", "-q", "origin")

	prefix := sandboxes.Prefix(config.Slug(e.cfg.Repo))
	box := func(n int) string { return sandboxes.IssueName(prefix, n) }
	verify := sandboxes.VerifyName(prefix, e.cfg.DevBranch)
	e.leftBox(t, box(loop), workspace.IssueBranch(loop), "refs/remotes/origin/"+workspace.IssueBranch(loop))
	e.leftBox(t, box(human), workspace.IssueBranch(human), "refs/remotes/origin/"+workspace.IssueBranch(human))
	e.leftBox(t, box(noBranch), workspace.IssueBranch(noBranch), "refs/remotes/origin/develop")
	e.leftBox(t, verify, e.cfg.DevBranch, "refs/remotes/origin/develop")
	other := sandboxes.IssueName(sandboxes.Prefix(config.Slug(github.Repo{Owner: "otra", Name: "repo"})), loop)
	e.sbx.Boxes[other] = &fakes.Box{Dir: filepath.Join(t.TempDir(), "clon"), Home: t.TempDir()}
	dir := boxDir(e, box(loop))
	leaveACutTurn(t, dir)
	fakes.AgentCommit(ctx, t, boxDir(e, box(human)), "[Implementando] sin subir", "humano2.md")
	// La persona sube a issue-N con el Engine parado: el sandbox no tiene ese commit.
	loopSHA := e.pushOn(t, workspace.IssueBranch(loop), workspace.IssueBranch(loop), "de la persona", map[string]string{"persona.md": "mío\n"})

	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}

	requireBoxAt(t, e, &turnCtx{box: box(loop), issue: github.Issue{Number: loop}}, loopSHA)
	if _, err := os.Stat(filepath.Join(dir, "target")); err == nil {
		t.Error("queda target/ en el sandbox")
	}
	for _, name := range []string{box(human), box(noBranch), verify} {
		if _, ok := e.sbx.Boxes[name]; ok {
			t.Errorf("queda el sandbox %s", name)
		}
	}
	if _, ok := e.sbx.Boxes[other]; !ok {
		t.Errorf("se ha borrado %s, de otra factoría", other)
	}
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(loop)); got != loopSHA {
		t.Errorf("issue-%d = %s; se esperaba sin tocar, %s", loop, got, loopSHA)
	}
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(human)); got != humanSHA {
		t.Errorf("issue-%d = %s; se esperaba sin tocar, %s", human, got, humanSHA)
	}
	if out, err := fakes.RunGit(ctx, e.origin, "rev-parse", "--verify", "-q", "refs/heads/"+workspace.IssueBranch(noBranch)); err == nil {
		t.Errorf("se ha creado %s en origin: %s", workspace.IssueBranch(noBranch), out)
	}
	for _, i := range e.gh.Issues {
		if slices.Contains(i.Labels, issues.WorkingLabel) {
			t.Errorf("el issue %d sigue con la etiqueta", i.Number)
		}
	}
}

// En cada vuelta se borra, sin subir nada, el sandbox de un issue que la persona ha sacado del
// bucle; el de otro issue en el bucle, que la vuelta no elige, y el de una red de seguridad se quedan.
func TestTurnRemovesTheSandboxesOutOfTheLoop(t *testing.T) {
	e := newStartEnv(t)
	ctx := t.Context()
	moved, kept, picked := e.issueIn(colPending), e.issueIn(colPending), e.issueIn(colPending)
	sha := e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(moved), "en el issue", map[string]string{"issue.md": "issue\n"})
	f := e.started(t, Options{RunOnce: true, Filter: Filter{Issue: picked}})
	prefix := sandboxes.Prefix(config.Slug(e.cfg.Repo))
	verify := sandboxes.VerifyName(prefix, e.cfg.DevBranch)
	for _, name := range []string{sandboxes.IssueName(prefix, moved), sandboxes.IssueName(prefix, kept), verify} {
		e.leftBox(t, name, workspace.IssueBranch(moved), "refs/remotes/origin/"+workspace.IssueBranch(moved))
	}
	fakes.AgentCommit(ctx, t, boxDir(e, sandboxes.IssueName(prefix, moved)), "[Implementando] sin subir", "sin subir.md")
	e.gh.PutCard(moved, colBacklog)
	e.workingAgents(t)

	runOnce(t, e, f, nil)
	if _, ok := e.sbx.Boxes[sandboxes.IssueName(prefix, moved)]; ok {
		t.Error("queda el sandbox del issue que la persona ha pasado a Backlog")
	}
	for _, name := range []string{sandboxes.IssueName(prefix, kept), verify} {
		if _, ok := e.sbx.Boxes[name]; !ok {
			t.Errorf("se ha borrado %s", name)
		}
	}
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(moved)); got != sha {
		t.Errorf("issue-%d = %s; se esperaba sin tocar, %s", moved, got, sha)
	}
}

func TestInLoop(t *testing.T) {
	cards := []github.Card{
		{Issue: 1, Column: colPending},
		{Issue: 2, Column: "Implementando"},
		{Issue: 3, Column: colBacklog},
		{Issue: 4, Column: colHuman},
		{Issue: 5, Column: colAnswered},
		{Issue: 6, Column: colDone},
		{Issue: 7, Column: "Implementando", Closed: true},
		{Issue: 8},
		{Issue: 9, Column: "Una fase que ya no está"},
	}
	got := inLoop(cards, func(col string) bool { return col == "Implementando" })
	if want := map[int]bool{1: true, 2: true}; !maps.Equal(got, want) {
		t.Errorf("inLoop = %v; se esperaba %v", got, want)
	}
}

// Un sandbox que no se deja limpiar al arrancar con sbx vivo se deja como está, con un WARN, y la
// limpieza sigue con los demás; con sbx caído, se espera (con --run-once, infra.ErrWouldWait).
func TestStartLeavesASandboxThatCannotBeCleaned(t *testing.T) {
	for _, tc := range []struct {
		method string
		down   bool
	}{{"Prepare", false}, {"Remove", false}, {"Prepare", true}, {"Remove", true}} {
		t.Run(fmt.Sprintf("%s con sbx caído %v", tc.method, tc.down), func(t *testing.T) {
			e, issue, verify := withLoopAndNetBoxes(t)
			e.sbx.Errs[tc.method] = []error{errSbx}
			if tc.down {
				e.sbx.Errs["Exists"] = []error{errSbx}
			}
			err := e.factory(t, Options{RunOnce: true}, "").Start(t.Context())
			requireSpent(t, e)
			if tc.down {
				if !errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "limpiar los sandboxes de la factoría") {
					t.Fatalf("Start = %v; se esperaba infra.ErrWouldWait al limpiar los sandboxes", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			requireLeftWarning(t, e)
			// El otro se ha limpiado igual: el del issue se queda y el de la red se borra.
			_, kept := e.sbx.Boxes[issue]
			_, left := e.sbx.Boxes[verify]
			if !kept || left != (tc.method == "Remove") {
				t.Errorf("sandbox del issue %v y de la red %v; se esperaban true y %v", kept, left, tc.method == "Remove")
			}
		})
	}
}

// withLoopAndNetBoxes prepara un arranque con dos sandboxes de antes: el de un issue en el bucle con
// issue-N y el de una red de seguridad. Devuelve sus nombres.
func withLoopAndNetBoxes(t *testing.T) (e *startEnv, issue, verify string) {
	t.Helper()
	e = newStartEnv(t)
	n := e.issueIn(colPending)
	e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(n), "en el issue", map[string]string{"issue.md": "issue\n"})
	setupGit(t, e.clone, "fetch", "-q", "origin")
	prefix := sandboxes.Prefix(config.Slug(e.cfg.Repo))
	issue, verify = sandboxes.IssueName(prefix, n), sandboxes.VerifyName(prefix, e.cfg.DevBranch)
	for _, name := range []string{issue, verify} {
		e.leftBox(t, name, workspace.IssueBranch(n), "refs/remotes/origin/"+workspace.IssueBranch(n))
	}
	return e, issue, verify
}

// errSbx es un fallo de sbx.
var errSbx = fmt.Errorf("sbx falla: %w", sbx.ErrUnavailable)

// requireLeftWarning falla si el log de e no avisa de un sandbox que no se ha podido limpiar.
func requireLeftWarning(t *testing.T, e *startEnv) {
	t.Helper()
	if logs := e.logs.String(); !strings.Contains(logs, `level=WARN msg="se deja el sandbox como está`) {
		t.Errorf("el log no avisa del sandbox que no se ha podido limpiar:\n%s", logs)
	}
}

// En la vuelta, un sandbox fuera del bucle que no se deja borrar con sbx vivo se deja, con un WARN,
// y la vuelta sigue hasta elegir; con sbx caído, se espera (con --run-once, infra.ErrWouldWait).
func TestTurnLeavesASandboxThatCannotBeRemoved(t *testing.T) {
	for _, down := range []bool{false, true} {
		t.Run(fmt.Sprintf("con sbx caído %v", down), func(t *testing.T) {
			e := newStartEnv(t)
			moved, picked := e.issueIn(colPending), e.issueIn(colPending)
			f := e.started(t, Options{RunOnce: true})
			e.leftBox(t, sandboxes.IssueName(sandboxes.Prefix(config.Slug(e.cfg.Repo)), moved), workspace.IssueBranch(moved), "refs/remotes/origin/develop")
			e.gh.PutCard(moved, colBacklog)
			e.workingAgents(t)
			e.sbx.Errs["Remove"] = []error{errSbx}
			if down {
				e.sbx.Errs["Exists"] = []error{errSbx}
			}
			err := f.Run(t.Context())
			requireSpent(t, e)
			switch {
			case down && (!errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "borrar los sandboxes de los issues fuera del bucle")):
				t.Fatalf("Run = %v; se esperaba infra.ErrWouldWait al borrar los sandboxes", err)
			case !down && err != nil:
				t.Fatal(err)
			case !down:
				requireLeftWarning(t, e)
				requireTurnEnd(t, e, picked, telemetry.ResultOK, "")
			}
		})
	}
}

// Los tar de la imagen que dejó una construcción de la plantilla cortada se borran al arrancar,
// antes de construir otra; lo demás de la carpeta de trabajo se queda.
func TestStartRemovesTheTemplateTars(t *testing.T) {
	e := newStartEnv(t)
	if err := os.MkdirAll(e.cfg.Dir, 0o700); err != nil {
		t.Fatal(err)
	}
	tar, other := filepath.Join(e.cfg.Dir, "plantilla-123.tar"), filepath.Join(e.cfg.Dir, "plantilla.txt")
	for _, file := range []string{tar, other} {
		if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(tar); err == nil {
		t.Error("queda el tar de la plantilla")
	}
	if _, err := os.Stat(other); err != nil {
		t.Errorf("se ha borrado %s: %v", other, err)
	}
	logs := e.logs.String()
	if removed, built := strings.Index(logs, "borrado un tar de la plantilla"), strings.Index(logs, "construyendo la plantilla"); removed < 0 || built < removed {
		t.Errorf("el tar no se ha borrado antes de construir la plantilla:\n%s", logs)
	}
}
