package factory

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// started devuelve una factoría de e con opts ya arrancada, con las llamadas y las escrituras del
// arranque borradas de los fakes.
func (e *startEnv) started(t *testing.T, opts Options) *factory {
	t.Helper()
	f := e.factory(t, opts, "")
	if err := f.Start(t.Context()); err != nil {
		t.Fatal(err)
	}
	e.gh.Calls, e.gh.Writes, e.sbx.Calls = nil, nil, nil
	return f
}

// issueIn abre un issue de persona, que tiene permiso de escritura, con la tarjeta en column, y
// devuelve su número.
func (e *startEnv) issueIn(column string) int {
	n := e.gh.AddIssue(github.Issue{Author: "persona", Title: "un issue"})
	e.gh.Perms["persona"] = "write"
	e.gh.PutCard(n, column)
	return n
}

// telemetryOf es el telemetria.jsonl del issue n.
func (e *startEnv) telemetryOf(n int) telemetry.Log {
	return telemetry.Open(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n), "telemetria.jsonl"))
}

// turns da «vuelta resultado tipo» de cada línea de vuelta de la telemetría del issue n, sin las de
// las sesiones.
func (e *startEnv) turns(t *testing.T, n int) []string {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, l := range lines {
		if l.Session == telemetry.SessionTurn {
			out = append(out, fmt.Sprintf("%d %s %s", l.Turn, l.Result, l.TurnKind))
		}
	}
	return out
}

// ghCalls cuenta las llamadas a GitHub al método method, también con el Engine en marcha.
func (e *startEnv) ghCalls(method string) int {
	e.gh.Mu.Lock()
	defer e.gh.Mu.Unlock()
	return countCalls(e.gh.Calls, method)
}

// sbxCalls cuenta las llamadas a sbx al método method, también con el Engine en marcha.
func (e *startEnv) sbxCalls(method string) int {
	e.sbx.Mu.Lock()
	defer e.sbx.Mu.Unlock()
	return countCalls(e.sbx.Calls, method)
}

// runInBackground lanza Run en otra goroutine con un ctx que se cancela con la función que devuelve;
// la función espera después a que Run acabe y falla si no devuelve nil.
func runInBackground(t *testing.T, f *factory) (stop func()) {
	t.Helper()
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- f.Run(ctx) }()
	return func() {
		t.Helper()
		cancel()
		if err := <-done; err != nil {
			t.Errorf("Run = %v tras la parada; se esperaba nil", err)
		}
	}
}

// requireSpent falla si queda algún error inyectado en los fakes de e sin gastar: con una errata en
// el nombre del método, no saldría nunca (agents_wiki/software-factory/factory/bucle/fakes.md).
func requireSpent(t *testing.T, e *startEnv) {
	t.Helper()
	e.gh.Mu.Lock()
	for method, queue := range e.gh.Errs {
		if len(queue) > 0 {
			t.Errorf("quedan %d errores sin gastar en %s de GitHub", len(queue), method)
		}
	}
	e.gh.Mu.Unlock()
	e.sbx.Mu.Lock()
	defer e.sbx.Mu.Unlock()
	for method, queue := range e.sbx.Errs {
		if len(queue) > 0 {
			t.Errorf("quedan %d errores sin gastar en %s de sbx", len(queue), method)
		}
	}
}

// waitsOf son las esperas que ha apuntado en logs el mensaje msg, en orden.
func waitsOf(logs, msg string) []string {
	var waits []string
	for _, m := range regexp.MustCompile(`msg="`+msg+`".* espera=(\S+)`).FindAllStringSubmatch(logs, -1) {
		waits = append(waits, m[1])
	}
	return waits
}

// infraWaits son las esperas que ha apuntado infra en logs, en orden.
func infraWaits(logs string) []string {
	return waitsOf(logs, infraWait)
}

func TestRunOnceWithoutIssues(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{RunOnce: true})
		begin := time.Now()
		if err := f.Run(t.Context()); err != nil {
			t.Fatal(err)
		}
		if waited := time.Since(begin); waited != 0 {
			t.Errorf("Run ha esperado %s", waited)
		}
		if n := countCalls(e.gh.Calls, "Cards"); n != 1 || !strings.Contains(e.logs.String(), "no hay issues") {
			t.Errorf("%d lecturas del tablero, se esperaba una vuelta sin issues:\n%s", n, e.logs)
		}
	})
}

func TestRunSleepsWithoutIssues(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		stop := runInBackground(t, e.started(t, Options{}))
		defer stop()
		for _, want := range []int{1, 1, 2} {
			synctest.Wait()
			if n := e.ghCalls("Cards"); n != want {
				t.Fatalf("%d lecturas del tablero, se esperaban %d", n, want)
			}
			<-time.After(e.cfg.Wait / 2)
		}
	})
}

// Tras una vuelta que ha trabajado, Run espera readDelay antes de leer otra vez el tablero, para no
// leer lo de antes de sus escrituras; con --run-once no espera, y la parada corta la espera.
func TestRunWaitsForGitHubAfterAWorkedTurn(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		e.issueIn(colPending)
		e.workingAgents(t)
		f := e.started(t, Options{})
		stop := runInBackground(t, f)
		for _, step := range []struct {
			after time.Duration
			reads int
		}{{0, 1}, {readDelay - time.Second, 1}, {time.Second, 2}} {
			<-time.After(step.after)
			synctest.Wait()
			if n := e.ghCalls("Cards"); n != step.reads {
				t.Fatalf("%d lecturas del tablero; se esperaban %d", n, step.reads)
			}
		}
		begin := time.Now()
		stop()
		if waited := time.Since(begin); waited != 0 {
			t.Errorf("la parada ha esperado %s", waited)
		}

		f = e.started(t, Options{RunOnce: true})
		begin = time.Now()
		if err := f.Run(t.Context()); err != nil || time.Since(begin) != 0 {
			t.Errorf("Run con --run-once = %v tras %s; se esperaba nil enseguida", err, time.Since(begin))
		}
	})
}

func TestRunOnceStopsInsteadOfWaiting(t *testing.T) {
	for _, tc := range []struct {
		name, method, want string
		lost               bool
		writes, turns      []string
	}{
		{"al leer el tablero", "Cards", "leer el tablero", false, nil, nil},
		{
			// La etiqueta se pone pero la respuesta se pierde: se quita igual, y la vuelta queda cortada.
			"con la etiqueta ya puesta", "AddLabel", "poner la etiqueta", true,
			[]string{"status #1 Todo", "label #1 +" + issues.WorkingLabel, "label #1 -" + issues.WorkingLabel},
			[]string{"1 iniciada normal", "1 cortada normal"},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				e := newStartEnv(t)
				n := e.issueIn(colPending)
				f := e.started(t, Options{RunOnce: true})
				e.gh.Errs[tc.method] = []fakes.Injected{{Err: unavailable("x"), Lost: tc.lost}}
				begin := time.Now()
				err := f.Run(t.Context())
				requireSpent(t, e)
				if !errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), tc.want) || time.Since(begin) != 0 {
					t.Fatalf("Run = %v tras %s; se esperaba infra.ErrWouldWait con %q enseguida", err, time.Since(begin), tc.want)
				}
				if !slices.Equal(e.gh.Writes, tc.writes) {
					t.Errorf("escrituras = %q, se esperaban %q", e.gh.Writes, tc.writes)
				}
				if got := e.turns(t, n); !slices.Equal(got, tc.turns) {
					t.Errorf("telemetría = %q, se esperaba %q", got, tc.turns)
				}
			})
		})
	}
}

func TestRunOnceWithoutDoProyecto(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		e.issueIn(colPending)
		f := e.started(t, Options{RunOnce: true})
		setupGit(t, e.work, "rm", "-q", "-r", ".claude")
		commit(t, e.work, "sin do-software-factory-build", nil)
		pushDev(t, e)
		begin := time.Now()
		err := f.Run(t.Context())
		if !errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "do-software-factory-build") || time.Since(begin) != 0 {
			t.Fatalf("Run = %v tras %s; se esperaba infra.ErrWouldWait por do-software-factory-build enseguida", err, time.Since(begin))
		}
		if n := countCalls(e.gh.Calls, "AddLabel"); n != 0 {
			t.Errorf("se ha cogido un issue sin do-software-factory-build: %q", e.gh.Calls)
		}
	})
}

func TestRunDoesNotPickWithoutDoProyecto(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		e.issueIn(colPending)
		f := e.started(t, Options{})
		setupGit(t, e.work, "rm", "-q", "-r", ".claude")
		commit(t, e.work, "sin do-software-factory-build", nil)
		pushDev(t, e)
		stop := runInBackground(t, f)
		defer stop()
		synctest.Wait()
		if logs := e.logs.String(); !strings.Contains(logs, "no se coge ningún issue") {
			t.Errorf("el log no dice que no se coge ningún issue:\n%s", logs)
		}
		if n := e.ghCalls("Cards") + e.ghCalls("AddLabel"); n != 0 {
			t.Errorf("sin do-software-factory-build se ha leído el tablero o cogido un issue: %d llamadas", n)
		}
	})
}

// Un error antes de elegir issue no culpa a ningún issue: Run lo apunta y espera con backoff, cada
// vez más. abandon no toca la vuelta anterior, que ya acabó.
func TestRunWaitsOnAnErrorBeforeThePick(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		n := e.issueIn(colPending)
		e.workingAgents(t)
		f := e.started(t, Options{})
		notFound := fmt.Errorf("leer las tarjetas: %w", &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"})
		e.gh.Errs["Cards"] = []fakes.Injected{{}, {Err: notFound}, {Err: notFound}}
		stop := runInBackground(t, f)
		defer stop()
		synctest.Wait()
		<-time.After(readDelay + time.Minute)
		synctest.Wait()
		logs := e.logs.String()
		if !strings.Contains(logs, "vuelta sin terminar") || !strings.Contains(logs, "leer el tablero: GitHub 404: Not Found") {
			t.Errorf("el log no dice por qué no ha terminado la vuelta:\n%s", logs)
		}
		if !strings.Contains(logs, "espera=1m0s") || !strings.Contains(logs, "espera=2m0s") {
			t.Errorf("no se ha esperado 1 min y después 2:\n%s", logs)
		}
		if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 bien normal"}; !slices.Equal(got, want) {
			t.Errorf("telemetría = %q, se esperaba %q", got, want)
		}
		if removes := e.ghCalls("RemoveLabel"); removes != 1 {
			t.Errorf("RemoveLabel %d veces, se esperaba una, la de la vuelta buena", removes)
		}
	})
}

// Una vuelta que acaba bien pone a 1 la espera de Run tras un error.
func TestRunBackoffStartsAgainAfterAGoodTurn(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{})
		notFound := fakes.Injected{Err: &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"}}
		e.gh.Errs["Cards"] = []fakes.Injected{notFound, {}, notFound}
		stop := runInBackground(t, f)
		defer stop()
		// 1 min de espera, la vuelta buena sin issues, espera_min y otra vez el error.
		<-time.After(time.Minute + e.cfg.Wait)
		synctest.Wait()
		requireSpent(t, e)
		if got, want := waitsOf(e.logs.String(), "vuelta sin terminar"), []string{"1m0s", "1m0s"}; !slices.Equal(got, want) {
			t.Errorf("esperas de Run = %q, se esperaban %q", got, want)
		}
	})
}

// Con --run-once, el error antes de elegir issue sale de Run sin esperar, y abandon deja el clon en
// la rama de desarrollo igual que origin.
func TestRunOnceReturnsAnErrorBeforeThePick(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{RunOnce: true})
		commit(t, e.clone, "feat(#3): squash sin subir", map[string]string{"c.txt": "c\n"})
		e.gh.Errs["Cards"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"}}}
		begin := time.Now()
		err := f.Run(t.Context())
		if fail, ok := errors.AsType[*infra.Failure](err); !ok || fail.Reason != "GitHub 404: Not Found" || time.Since(begin) != 0 {
			t.Fatalf("Run = %v tras %s; se esperaba el *infra.Failure de GitHub enseguida", err, time.Since(begin))
		}
		requireCleanOnDev(t, e.testEnv)
	})
}

// La vuelta escribe su línea iniciada, con su número y su tipo, antes de work o respond, y la final
// después; la etiqueta se pone y se quita.
func TestTurnStartsWithItsLine(t *testing.T) {
	for _, tc := range []struct {
		column, kind, status string
		work                 []string // las escrituras de work o respond
	}{
		{colPending, telemetry.KindNormal, "Todo", workWrites(1)},
		// Sin ronda, la respuesta no se recoge: la vuelta acaba bien igual.
		{colAnswered, telemetry.KindAnswer, "In progress", []string{"comment #1: ### Respuesta no recogida", "column #1 Humano", "status #1 In review"}},
	} {
		t.Run(tc.column, func(t *testing.T) {
			e := newStartEnv(t)
			n := e.issueIn(tc.column)
			e.workingAgents(t)
			if err := os.MkdirAll(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n)), 0o700); err != nil {
				t.Fatal(err)
			}
			now := time.Now()
			for _, l := range []telemetry.Line{
				telemetry.Started(n, 1, telemetry.KindNormal, now),
				telemetry.Ended(n, 1, telemetry.KindNormal, telemetry.ResultOK, "", now),
				telemetry.Started(n, 2, telemetry.KindNormal, now), // la cortó una caída
			} {
				if err := e.telemetryOf(n).Append(l); err != nil {
					t.Fatal(err)
				}
			}
			if err := e.started(t, Options{RunOnce: true}).Run(t.Context()); err != nil {
				t.Fatal(err)
			}
			want := []string{"1 iniciada normal", "1 bien normal", "2 iniciada normal", "3 iniciada " + tc.kind, "3 bien " + tc.kind}
			if got := e.turns(t, n); !slices.Equal(got, want) {
				t.Errorf("telemetría = %q, se esperaba %q", got, want)
			}
			writes := slices.Concat([]string{"status #1 " + tc.status, "label #1 +" + issues.WorkingLabel}, tc.work, []string{"label #1 -" + issues.WorkingLabel})
			if !slices.Equal(e.gh.Writes, writes) {
				t.Errorf("escrituras = %q, se esperaban %q", e.gh.Writes, writes)
			}
		})
	}
}

// Un error de GitHub que repetir no arregla con el issue elegido es un fallo de su vuelta, sin esperar.
func TestTurnFailsOnAPermanentErrorOfTheIssue(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		n := e.issueIn(colPending)
		f := e.started(t, Options{RunOnce: true})
		e.gh.Errs["AddLabel"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
		begin := time.Now()
		if err := f.Run(t.Context()); err != nil || time.Since(begin) != 0 {
			t.Fatalf("Run = %v tras %s; se esperaba nil enseguida", err, time.Since(begin))
		}
		lines, err := e.telemetryOf(n).Lines()
		if err != nil {
			t.Fatal(err)
		}
		if last := lines[len(lines)-1]; last.Result != telemetry.ResultFailed || last.Reason != "GitHub 422: Validation Failed" {
			t.Errorf("línea final = %s %q; se esperaba un fallo con el error de GitHub", last.Result, last.Reason)
		}
	})
}

// infra repite la misma operación (Cards), sin empezar otra vuelta, con esperas de 1, 2 y 5 min; la
// siguiente operación que falla vuelve a esperar 1.
func TestRunWaitsInTheSameOperation(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{})
		u := fakes.Injected{Err: unavailable("leer las tarjetas")}
		e.gh.Errs["Cards"] = []fakes.Injected{u, u, u, {}, u}
		stop := runInBackground(t, f)
		defer stop()
		<-time.After(8 * time.Minute)
		synctest.Wait()
		if turns, cards := e.sbxCalls("DaemonNeedsRestart"), e.ghCalls("Cards"); turns != 1 || cards != 4 {
			t.Errorf("%d vueltas y %d lecturas del tablero; se esperaba una vuelta con 4", turns, cards)
		}
		<-time.After(e.cfg.Wait)
		synctest.Wait()
		if got, want := infraWaits(e.logs.String()), []string{"1m0s", "2m0s", "5m0s", "1m0s"}; !slices.Equal(got, want) {
			t.Errorf("esperas = %q, se esperaban %q", got, want)
		}
	})
}

// daemonLockOf es el cerrojo del daemon de sbx de las pruebas de e.
func (e *startEnv) daemonLockOf() string {
	return filepath.Join(e.locks, "software-factory-sbx-daemon.lock")
}

// Mientras infra espera, el cerrojo compartido del daemon está suelto, y lo vuelve a coger antes de
// repetir la operación.
func TestRunReleasesTheDaemonLockWhileWaiting(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{})
		e.gh.Errs["Cards"] = []fakes.Injected{{Err: unavailable("leer las tarjetas")}}
		stop := runInBackground(t, f)
		defer stop()
		synctest.Wait()
		other, err := lock.TryExclusive(e.daemonLockOf())
		if err != nil {
			t.Fatalf("el cerrojo del daemon no está suelto mientras infra espera: %v", err)
		}
		<-time.After(time.Minute)
		synctest.Wait()
		if n := e.ghCalls("Cards"); n != 1 {
			t.Errorf("Cards repetida sin el cerrojo del daemon (%d llamadas)", n)
		}
		if err := other.Release(); err != nil {
			t.Fatal(err)
		}
		<-time.After(2 * time.Second)
		synctest.Wait()
		if n := e.ghCalls("Cards"); n != 2 {
			t.Errorf("%d lecturas del tablero tras soltar el cerrojo, se esperaban 2", n)
		}
	})
}

// La vuelta tiene el cerrojo compartido del daemon mientras usa sbx: aquí, mientras espera el de la
// plantilla para construirla.
func TestTurnHoldsTheDaemonLock(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{RunOnce: true})
		e.sbx.Templates[templateTag(t)] = time.Now().Add(-8 * 24 * time.Hour)
		building, err := lock.TryExclusive(filepath.Join(e.locks, "software-factory-plantilla-java-angular.lock"))
		if err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- f.Run(t.Context()) }()
		synctest.Wait()
		if other, err := lock.TryExclusive(e.daemonLockOf()); !errors.Is(err, lock.ErrBusy) {
			t.Errorf("TryExclusive del daemon = %v; se esperaba ErrBusy, la vuelta lo tiene", err)
			if other != nil {
				_ = other.Release()
			}
		}
		if err := building.Release(); err != nil {
			t.Fatal(err)
		}
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	})
}

// El daemon se reinicia con el cerrojo exclusivo: mientras otra factoría tiene el compartido, se
// espera, y con él se vuelve a mirar antes de reiniciar.
func TestTurnRestartsTheDaemonWithTheLock(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{RunOnce: true})
		e.sbx.Daemon = []bool{true, true}
		other, err := lock.Shared(t.Context(), e.daemonLockOf())
		if err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- f.Run(t.Context()) }()
		synctest.Wait()
		if looks, restarts := e.sbxCalls("DaemonNeedsRestart"), e.sbxCalls("RestartDaemon"); looks != 1 || restarts != 0 {
			t.Errorf("con el cerrojo de otra: %d miradas y %d reinicios; se esperaban 1 y 0", looks, restarts)
		}
		if err := other.Release(); err != nil {
			t.Fatal(err)
		}
		if err := <-done; err != nil {
			t.Fatal(err)
		}
		if looks, restarts := countCalls(e.sbx.Calls, "DaemonNeedsRestart"), countCalls(e.sbx.Calls, "RestartDaemon"); looks != 2 || restarts != 1 {
			t.Errorf("%d miradas y %d reinicios; se esperaban 2 y 1", looks, restarts)
		}
	})
}

func TestRunRemakesTheBoard(t *testing.T) {
	t.Run("borrado con el Engine en marcha", func(t *testing.T) {
		e := newStartEnv(t)
		e.issueIn(colPending)
		f := e.started(t, Options{RunOnce: true})
		e.gh.BoardGone = true
		if err := f.Run(t.Context()); err != nil {
			t.Fatal(err)
		}
		var board []string
		for _, c := range e.gh.Calls {
			if method, _, _ := strings.Cut(c, " "); method == "Cards" || method == "EnsureBoard" {
				board = append(board, method)
			}
		}
		if want := []string{"Cards", "EnsureBoard", "Cards"}; !slices.Equal(board, want) || f.issues.Board().Number != 2 {
			t.Errorf("llamadas al tablero = %q con el tablero %d; se esperaban %q con el nuevo", board, f.issues.Board().Number, want)
		}
		// En el tablero nuevo no hay tarjetas: el issue vuelve a Backlog y no se coge.
		if want := []string{"card #1", "column #1 Backlog", "status #1 Backlog"}; !slices.Equal(e.gh.Writes, want) {
			t.Errorf("escrituras = %q, se esperaban %q", e.gh.Writes, want)
		}
	})
	t.Run("sigue sin estar tras rehacerlo", func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{RunOnce: true})
		gone := fakes.Injected{Err: &github.BoardGoneError{Msg: "Could not resolve to a ProjectV2 with the number 1."}}
		e.gh.Errs["Cards"] = []fakes.Injected{gone, gone}
		err := f.Run(t.Context())
		if !errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "el tablero ya no existe: Could not resolve") {
			t.Fatalf("Run = %v; se esperaba infra.ErrWouldWait con lo que falta", err)
		}
		if n := countCalls(e.gh.Calls, "EnsureBoard"); n != 1 {
			t.Errorf("EnsureBoard %d veces, se esperaba una", n)
		}
	})
}

// Si el tablero sigue sin estar tras rehacerlo, sin --run-once se espera como un fallo de infraestructura.
func TestRunWaitsWhenTheBoardIsStillGone(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		f := e.started(t, Options{})
		gone := fakes.Injected{Err: &github.BoardGoneError{Msg: "Could not resolve to a ProjectV2 with the number 1."}}
		e.gh.Errs["Cards"] = []fakes.Injected{gone, gone}
		stop := runInBackground(t, f)
		defer stop()
		synctest.Wait()
		if got := infraWaits(e.logs.String()); !slices.Equal(got, []string{"1m0s"}) ||
			!strings.Contains(e.logs.String(), "el tablero ya no existe: Could not resolve") {
			t.Errorf("esperas de infra = %q; se esperaba una de 1 min con lo que falta:\n%s", got, e.logs)
		}
		requireSpent(t, e)
	})
}

// factoryComment es un comentario de la fábrica con el título title.
func factoryComment(title string) string {
	return comment.Mark + "\n" + title + "\n\nlo que diga"
}

func TestTurnClosesTheCutClosings(t *testing.T) {
	e := newStartEnv(t)
	for _, comments := range [][]struct{ author, title string }{
		{{"fabrica", "### Fase: Planeando"}, {"fabrica", "### Cerrado"}},
		{{"fabrica", "### Cerrado sin fusionar"}},
		{{"fabrica", "### Cerrado"}, {"fabrica", "### Fase: Planeando"}}, // la ha movido la persona
		{{"fabrica", "### Fase: Planeando"}, {"persona", "### Cerrado"}},
	} {
		n := e.issueIn(colDone)
		for _, c := range comments {
			e.gh.AddComment(n, c.author, factoryComment(c.title))
		}
	}
	if err := e.started(t, Options{RunOnce: true}).Run(t.Context()); err != nil {
		t.Fatal(err)
	}
	if want := []string{"close #1 completed", "close #2 not_planned"}; !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q, se esperaban %q", e.gh.Writes, want)
	}
}

// Un error que repetir no arregla al leer los comentarios o al cerrar un issue cuyo cierre se cortó
// salta ese issue: se apunta y la vuelta sigue con los demás hasta elegir issue.
func TestTurnSkipsACutClosingThatCannotBeDone(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		for range 3 {
			e.gh.AddComment(e.issueIn(colDone), "fabrica", factoryComment("### Cerrado"))
		}
		picked := e.issueIn(colPending)
		e.workingAgents(t)
		f := e.started(t, Options{RunOnce: true})
		e.gh.Errs["Comments"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"}}}
		e.gh.Errs["Close"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
		begin := time.Now()
		if err := f.Run(t.Context()); err != nil || time.Since(begin) != 0 {
			t.Fatalf("Run = %v tras %s; se esperaba nil enseguida", err, time.Since(begin))
		}
		requireSpent(t, e)
		want := slices.Concat([]string{"status #4 Todo", "close #3 completed", "label #4 +" + issues.WorkingLabel}, workWrites(4), []string{"label #4 -" + issues.WorkingLabel})
		if !slices.Equal(e.gh.Writes, want) {
			t.Errorf("escrituras = %q, se esperaban %q", e.gh.Writes, want)
		}
		logs := e.logs.String()
		for _, want := range []string{
			`level=WARN msg="se salta el issue en Hecho: no se puede comprobar ni terminar su cierre cortado" issue=1 operación="leer los comentarios del issue 1" err="GitHub 404: Not Found"`,
			`level=WARN msg="se salta el issue en Hecho: no se puede comprobar ni terminar su cierre cortado" issue=2 operación="cerrar el issue 2" err="GitHub 422: Validation Failed"`,
		} {
			if !strings.Contains(logs, want) {
				t.Errorf("el log no tiene %s:\n%s", want, logs)
			}
		}
		if got, want := e.turns(t, picked), []string{"1 iniciada normal", "1 bien normal"}; !slices.Equal(got, want) {
			t.Errorf("telemetría del issue elegido = %q, se esperaba %q", got, want)
		}
		for n := 1; n <= 2; n++ {
			if got := e.turns(t, n); len(got) != 0 {
				t.Errorf("telemetría del issue %d = %q, se esperaba ninguna", n, got)
			}
		}
	})
}

// Un fallo de infraestructura al terminar un cierre cortado no salta el issue: espera, y con
// --run-once sale con infra.ErrWouldWait sin elegir issue.
func TestTurnWaitsOnACutClosingWithInfraErrors(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		e.gh.AddComment(e.issueIn(colDone), "fabrica", factoryComment("### Cerrado"))
		e.issueIn(colPending)
		f := e.started(t, Options{RunOnce: true})
		e.gh.Errs["Comments"] = []fakes.Injected{{Err: unavailable("leer los comentarios")}}
		err := f.Run(t.Context())
		if !errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "leer los comentarios del issue 1") {
			t.Fatalf("Run = %v; se esperaba infra.ErrWouldWait al leer los comentarios del issue 1", err)
		}
		requireSpent(t, e)
		if n := e.ghCalls("AddLabel"); n != 0 {
			t.Errorf("se ha elegido un issue: %q", e.gh.Calls)
		}
	})
}

func TestTurnGoesOnWhenSyncingTheBoardFails(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		e.gh.AddIssue(github.Issue{Author: "persona", Title: "sin tarjeta"})
		n := e.issueIn(colPending)
		e.workingAgents(t)
		f := e.started(t, Options{RunOnce: true})
		e.gh.Errs["AddCard"] = []fakes.Injected{{Err: unavailable("añadir la tarjeta")}}
		begin := time.Now()
		if err := f.Run(t.Context()); err != nil || time.Since(begin) != 0 {
			t.Fatalf("Run = %v tras %s; se esperaba nil enseguida", err, time.Since(begin))
		}
		if logs := e.logs.String(); !strings.Contains(logs, "no se ha podido añadir la tarjeta") {
			t.Errorf("el log no apunta el fallo de SyncBoard:\n%s", logs)
		}
		if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 bien normal"}; !slices.Equal(got, want) {
			t.Errorf("telemetría = %q, se esperaba %q", got, want)
		}
	})
}

func TestTurnAsksForEachPermissionOnce(t *testing.T) {
	e := newStartEnv(t)
	e.issueIn(colPending)
	e.issueIn(colPending)
	e.workingAgents(t)
	other := e.gh.AddIssue(github.Issue{Author: "otra", Title: "sin permiso"})
	e.gh.PutCard(other, colPending)
	f := e.started(t, Options{RunOnce: true})
	for turn := 1; turn <= 2; turn++ {
		if err := f.Run(t.Context()); err != nil {
			t.Fatal(err)
		}
		if persona, otra := countCalls(e.gh.Calls, "Permission persona"), countCalls(e.gh.Calls, "Permission otra"); persona != turn || otra != turn {
			t.Errorf("tras %d vueltas, Permission persona %d veces y otra %d; se esperaba una por vuelta", turn, persona, otra)
		}
	}
}
