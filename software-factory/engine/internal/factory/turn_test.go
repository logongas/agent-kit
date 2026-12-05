package factory

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// humanDecision es la salida de decidir-fase que pasa el issue a Humano con dos dudas.
const humanDecision = `{"version":1,"fase":"Humano","motivo":"faltan dos respuestas","dudas":[` +
	`{"id":"D-01","pregunta":"¿Se sirve desde Spring Boot?","contexto":"","opciones":[{"texto":"Sí","recomendada":true},{"texto":"No"}],` +
	`"respuesta_recomendada":"Sí","descartado":"","abierto":""},` +
	`{"id":"D-02","pregunta":"¿Qué texto lleva el botón?","contexto":"","opciones":[{"texto":"Guardar"},{"texto":"Aceptar"}],` +
	`"respuesta_recomendada":"Guardar","descartado":"","abierto":""}]}`

// byKind es el «agente» de una prueba que, en cada sesión, hace el de su tipo en agents: lo lee de
// la entrada que runAgent ha copiado al home del sandbox. Una sesión de otro tipo es un error de la
// prueba.
func byKind(t *testing.T, agents map[agent.Kind]agentFunc) agentFunc {
	return func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sandbox.Exit {
		kind := inputOf(t, home).Kind
		run, ok := agents[kind]
		if !ok {
			t.Errorf("sesión de %s, que la prueba no espera", kind)
			return sandbox.Exit{Code: 1}
		}
		return run(ctx, name, dir, home, out, errw, args)
	}
}

// inputOf es la entrada que runAgent ha copiado al home del sandbox.
func inputOf(t *testing.T, home string) agent.Input {
	var in agent.Input
	if err := json.Unmarshal(mustRead(t, filepath.Join(home, inputPath)), &in); err != nil {
		t.Error(err)
	}
	return in
}

// phaseAgents son los agentes de una vuelta normal: decidir-fase elige Implementando y el agente de
// fase acaba bien; cada uno hace antes su work, si no es nil.
func phaseAgents(t *testing.T, decide, phase func(ctx context.Context, t *testing.T, dir string)) agentFunc {
	return byKind(t, map[agent.Kind]agentFunc{
		agent.DecidePhase: agentDoing(t, claudeOutput(decision), sandbox.Exit{}, decide),
		agent.Phase:       agentDoing(t, claudeOutput(phaseReport), sandbox.Exit{}, phase),
	})
}

// workingAgents pone en e los agentes de una vuelta normal que va bien: decidir-fase elige
// Implementando y el agente de fase acaba sin commits.
func (e *startEnv) workingAgents(t *testing.T) {
	e.sbx.agent = phaseAgents(t, nil, nil)
}

// workWrites son las escrituras de la vuelta de workingAgents en el issue n, que estaba en
// Pendiente, sin las de la etiqueta.
func workWrites(n int) []string {
	return []string{
		fmt.Sprintf("comment #%d: ### Fase: Implementando", n),
		fmt.Sprintf("column #%d Implementando", n),
		fmt.Sprintf("status #%d In progress", n),
		fmt.Sprintf("comment #%d: ### Informe de vuelta · Implementando", n),
	}
}

// pushesInWrites es el proc.Runner del clon del Engine que apunta cada git push que sale bien en las
// escrituras de gh, como «push <rama>», o «delete <rama>» si borra la rama: así una prueba ve en qué
// orden van los push y los comentarios.
type pushesInWrites struct {
	proc.Runner
	gh *fakeGitHub
}

func (r pushesInWrites) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	res, err := r.Runner.Run(ctx, c)
	if err == nil && c.Name == "git" && slices.Contains(c.Args, "push") {
		ref := c.Args[len(c.Args)-1]
		write := "delete " + strings.TrimPrefix(ref, "refs/heads/")
		if !slices.Contains(c.Args, "--delete") {
			_, branch, _ := strings.Cut(ref, ":refs/heads/")
			write = "push " + branch
		}
		r.gh.mu.Lock()
		r.gh.writes = append(r.gh.writes, write)
		r.gh.mu.Unlock()
	}
	return res, err
}

// workEnv prepara una vuelta normal: un issue de persona en Pendiente, sin rama, y la factoría
// arrancada con opts y con los push de su clon en las escrituras de GitHub.
func workEnv(t *testing.T, opts Options) (*startEnv, *factory, int) {
	t.Helper()
	e := newStartEnv(t)
	n := e.issueIn(colPending)
	f := e.started(t, opts)
	f.repo = git.Open(pushesInWrites{Runner: f.run, gh: e.gh}, e.clone, e.cfg.DevBranch, e.cfg.Token, *e.cfg.GitAuthor)
	return e, f, n
}

// runOnce lanza una vuelta de e con --run-once y falla si Run no acaba con want o si infra ha
// esperado.
func runOnce(t *testing.T, e *startEnv, f *factory, want error) {
	t.Helper()
	if err := f.Run(t.Context()); !errors.Is(err, want) || (err == nil) != (want == nil) {
		t.Fatalf("Run = %v; se esperaba %v", err, want)
	}
	if waits := infraWaits(e.logs.String()); len(waits) != 0 {
		t.Errorf("infra ha esperado %q", waits)
	}
}

// inputs son las entradas de las sesiones del issue n, por tipo de agente.
func inputs(t *testing.T, e *startEnv, n int) map[agent.Kind]agent.Input {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(e.cfg.Dir, "issues", fmt.Sprint(n), "sesiones", "*.entrada.json"))
	if err != nil {
		t.Fatal(err)
	}
	out := map[agent.Kind]agent.Input{}
	for _, file := range files {
		var in agent.Input
		if err := json.Unmarshal(mustRead(t, file), &in); err != nil {
			t.Fatal(err)
		}
		out[in.Kind] = in
	}
	return out
}

// requireTurnEnd falla si la línea final de la última vuelta del issue n no tiene el resultado result
// con un motivo que empieza por reason.
func requireTurnEnd(t *testing.T, e *startEnv, n int, result, reason string) {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	last := lines[len(lines)-1]
	if last.Session != telemetry.SessionTurn || last.Result != result || !strings.HasPrefix(last.Reason, reason) {
		t.Errorf("línea final = %s %s %q; se esperaba %s %q", last.Session, last.Result, last.Reason, result, reason)
	}
}

// issueSubjects son los asuntos de los commits de issue-n en origin que no están en la rama de
// desarrollo, del más nuevo al más viejo.
func issueSubjects(t *testing.T, e *startEnv, n int) []string {
	t.Helper()
	out := setupGit(t, e.origin, "log", "--format=%s", e.cfg.DevBranch+".."+issueBranch(n))
	if out == "" {
		return nil
	}
	return strings.Split(out, "\n")
}

// lastComment es el último comentario del issue n.
func lastComment(e *startEnv, n int) string {
	comments := e.gh.issues[n-1].comments
	return comments[len(comments)-1].Body
}

// written dice si alguna escritura de e lleva text.
func written(e *startEnv, text string) bool {
	return slices.ContainsFunc(e.gh.writes, func(w string) bool { return strings.Contains(w, text) })
}

func TestWorkRunsThePhase(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	dev := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
	var sha string
	e.sbx.agent = phaseAgents(t,
		func(ctx context.Context, t *testing.T, dir string) {
			// El sandbox parte de issue-1, recién creada desde la rama de desarrollo.
			if head, err := runGit(ctx, dir, "rev-parse", "HEAD"); err != nil || head != dev {
				t.Errorf("HEAD del sandbox = %s, %v; se esperaba %s", head, err, dev)
			}
		},
		func(ctx context.Context, t *testing.T, dir string) {
			sha = agentCommit(ctx, t, dir, "[Implementando] TAREA-01", "uno.md")
		})
	runOnce(t, e, f, nil)

	label := "label #1 "
	want := slices.Concat(
		[]string{"status #1 Todo", label + "+" + workingLabel, "push issue-1"},
		workWrites(n)[:3], []string{"push issue-1"}, workWrites(n)[3:],
		[]string{label + "-" + workingLabel},
	)
	if !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	if phase := e.gh.issues[n-1].comments[0].Body; !strings.Contains(phase, "- **Antes**: Pendiente\n- **Motivo**: toca implementar") {
		t.Errorf("comentario de fase:\n%s", phase)
	}
	if report := lastComment(e, n); !strings.Contains(report, "- **Commits**: "+sha[:7]+" [Implementando] TAREA-01") {
		t.Errorf("el informe no lleva el commit subido con su SHA corto sin comillas:\n%s", report)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 bien normal"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
	in := inputs(t, e, n)
	decide, phase := in[agent.DecidePhase], in[agent.Phase]
	if decide.State != colPending || !slices.Equal(decide.Phases, javaAngular(t).Phases()) || decide.Folder != testFolder {
		t.Errorf("entrada de decidir-fase = %+v", decide)
	}
	if phase.Phase != "Implementando" || phase.Reason != "toca implementar" || phase.Folder != testFolder {
		t.Errorf("entrada del agente de fase = %+v", phase)
	}
}

// Tras el agente de fase, lo que deja sin commit va a un commit de restos y, si no ha hecho ninguno,
// se sube uno vacío. Lo que deja sin commit decidir-fase no se sube.
func TestWorkCommitsWhatThePhaseLeaves(t *testing.T) {
	for _, tc := range []struct {
		name           string
		decide, phase  func(ctx context.Context, t *testing.T, dir string)
		subjects, diff []string
	}{
		{"sin commits", nil, nil, []string{"[Implementando] sin commits"}, nil},
		{
			"con cambios sin commit", nil, func(_ context.Context, t *testing.T, dir string) { leaveChanges(t, dir) },
			[]string{"[Implementando] restos sin commit"},
			[]string{"README.md", "suelto.txt"},
		},
		{
			"decidir-fase con cambios sin commit", func(_ context.Context, t *testing.T, dir string) { leaveChanges(t, dir) }, nil,
			[]string{"[Implementando] sin commits"},
			nil,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			e.sbx.agent = phaseAgents(t, tc.decide, tc.phase)
			runOnce(t, e, f, nil)
			if got := issueSubjects(t, e, n); !slices.Equal(got, tc.subjects) {
				t.Errorf("commits de issue-1 = %q, se esperaban %q", got, tc.subjects)
			}
			diff := setupGit(t, e.origin, "diff", "--name-only", e.cfg.DevBranch, issueBranch(n))
			if got := strings.Fields(diff); !slices.Equal(got, tc.diff) {
				t.Errorf("issue-1 cambia %q, se esperaba %q", got, tc.diff)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		})
	}
}

func TestWorkAsksTheDoubts(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	var sha string
	e.sbx.agent = byKind(t, map[agent.Kind]agentFunc{
		agent.DecidePhase: agentDoing(t, claudeOutput(humanDecision), sandbox.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			sha = agentCommit(ctx, t, dir, "[Humano] dos dudas", testFolder+"/dudas.md")
		}),
	})
	runOnce(t, e, f, nil)

	want := []string{
		"status #1 Todo", "label #1 +" + workingLabel, "push issue-1", "push issue-1",
		"comment #1: ### Fase: Humano", "comment #1: ### Dudas: falta tu respuesta", "column #1 Humano", "status #1 In review",
		"label #1 -" + workingLabel,
	}
	if !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundDoubts, Issue: n, SHA: sha}) {
		t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de dudas con el commit subido %s", m, valid, sha)
	}
	if !strings.Contains(round, "D-01 · ¿Se sirve desde Spring Boot?") || !strings.Contains(round, "D-02 · ¿Qué texto lleva el botón?") {
		t.Errorf("la ronda no lleva las dos dudas:\n%s", round)
	}
	if setupGit(t, e.origin, "rev-parse", issueBranch(n)) != sha {
		t.Errorf("issue-1 no está en el commit de las dudas")
	}
	if len(e.sbx.boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.boxes)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// Con issue-N ya en GitHub no se crea, y la carpeta del issue es la que tiene.
func TestWorkUsesTheIssueBranchThatExists(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	commit(t, e.work, "plan", map[string]string{"agents_plans/1-el-de-antes/plan.md": "plan\n"})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/issue-1")
	e.workingAgents(t)
	runOnce(t, e, f, nil)
	if pushes := countCalls(e.gh.writes, "push issue-1"); pushes != 1 {
		t.Errorf("%d push a issue-1; se esperaba solo el del agente de fase, porque ya existía: %q", pushes, e.gh.writes)
	}
	in := inputOf(t, e.sbx.boxes[sandbox.IssueName(sandbox.Prefix(e.cfg.Repo), n)].home)
	if in.Folder != "agents_plans/1-el-de-antes" {
		t.Errorf("carpeta_issue = %q; se esperaba la de issue-1", in.Folder)
	}
	if got, want := issueSubjects(t, e, n), []string{"[Implementando] sin commits", "plan"}; !slices.Equal(got, want) {
		t.Errorf("commits de issue-1 = %q, se esperaban %q", got, want)
	}
}

func TestIssueFolder(t *testing.T) {
	for _, tc := range []struct {
		name, plans string
		existing    []string
		want, fail  string
	}{
		{"ninguna", "agents_plans", []string{"agents_plans/12-otro", "agents_plans/2-otro"}, "agents_plans/1-anadir-el-boton-guardar", ""},
		{"la planes con barra", "agents_plans/", nil, "agents_plans/1-anadir-el-boton-guardar", ""},
		{"una", "agents_plans", []string{"agents_plans/1-de-antes", "agents_plans/12-otro"}, "agents_plans/1-de-antes", ""},
		{"dos", "agents_plans", []string{"agents_plans/1-a", "agents_plans/1-b"}, "", "varias carpetas de planes"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := issueFolder(tc.plans, 1, "Añadir el botón «Guardar»", tc.existing)
			requireFailure(t, err, tc.fail)
			if got != tc.want {
				t.Errorf("issueFolder = %q; se esperaba %q", got, tc.want)
			}
		})
	}
}

func TestWorkWithTwoPlanFolders(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	commit(t, e.work, "dos planes", map[string]string{"agents_plans/1-a/plan.md": "a\n", "agents_plans/1-b/plan.md": "b\n"})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/issue-1")
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "varias carpetas de planes")
	if prepares, runs := countCalls(e.sbx.calls, "Prepare"), countCalls(e.sbx.calls, "Run"); prepares+runs != 0 {
		t.Errorf("con dos carpetas: %d Prepare y %d Run; no se esperaba ninguno", prepares, runs)
	}
}

// failingDirs es el proc.Runner del clon del Engine con el disco roto para git ls-tree -d, que da
// las carpetas de los planes.
type failingDirs struct{ proc.Runner }

func (r failingDirs) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if c.Name == "git" && slices.Contains(c.Args, "ls-tree") {
		return proc.Result{ExitCode: 128}, &proc.ExitError{Cmd: c.Name, Code: 128, Stderr: "fatal: error de lectura"}
	}
	return r.Runner.Run(ctx, c)
}

// Un error sin clase con el issue elegido es un fallo de su vuelta: no sube a Run.
func TestWorkWithAnUnclassifiedError(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	f.repo = git.Open(failingDirs{Runner: f.run}, e.clone, e.cfg.DevBranch, e.cfg.Token, *e.cfg.GitAuthor)
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "leer las carpetas de planes de origin/issue-1: ")
}

// Prepare deja el sandbox de una vuelta anterior en origin/issue-N, sea cual sea su estado.
func TestWorkPreparesADirtySandbox(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colPending)
	f := e.started(t, Options{RunOnce: true})
	ctx := t.Context()
	commit(t, e.work, "plan", map[string]string{"plan.md": "plan\n"})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/issue-1")
	if err := f.repo.Fetch(ctx, "origin"); err != nil {
		t.Fatal(err)
	}
	box := sandbox.IssueName(sandbox.Prefix(e.cfg.Repo), n)
	if err := e.sbx.Prepare(ctx, box, "issue-1", "refs/remotes/origin/issue-1"); err != nil {
		t.Fatal(err)
	}
	dir := e.sbx.boxes[box].dir
	setupGit(t, dir, "switch", "-q", "-c", "otra")
	agentCommit(ctx, t, dir, "en otra rama", "otra.md")
	if _, err := runGit(ctx, dir, "rebase", "--exec", "false", "HEAD~1"); err == nil {
		t.Fatal("el rebase con un exec que falla ha acabado")
	}
	leaveChanges(t, dir)
	// La persona rehace issue-1.
	setupGit(t, e.work, "commit", "-q", "--amend", "-m", "plan rehecho")
	setupGit(t, e.work, "push", "-q", "-f", "origin", "HEAD:refs/heads/issue-1")
	remade := setupGit(t, e.work, "rev-parse", "HEAD")

	e.sbx.agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
		state, err := e.sbx.GitState(ctx, box)
		head, _ := runGit(ctx, dir, "rev-parse", "HEAD")
		status, _ := runGit(ctx, dir, "status", "--porcelain", "--ignored")
		if err != nil || state != (sandbox.GitState{Branch: "issue-1"}) || head != remade || status != "" {
			t.Errorf("sandbox al empezar: %+v, %v, HEAD %s, cambios %q; se esperaba limpio en %s", state, err, head, status, remade)
		}
	}, nil)
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// Las sesiones que fallan acaban la vuelta con su fallo: los commits de decidir-fase se descartan y
// los del agente de fase se suben sin informe.
func TestWorkWithAFailedSession(t *testing.T) {
	oneCommit := func(ctx context.Context, t *testing.T, dir string) {
		agentCommit(ctx, t, dir, "[Implementando] uno", testFolder+"/dudas.md")
	}
	for _, tc := range []struct {
		name         string
		agents       map[agent.Kind]agentFunc
		reason       string
		subjects     []string
		phaseComment bool
	}{
		{
			name:   "decidir-fase que falla tras un commit",
			agents: map[agent.Kind]agentFunc{agent.DecidePhase: agentDoing(t, "", sandbox.Exit{Code: 1}, oneCommit)},
			reason: "rc 1",
		},
		{
			name: "agente de fase que pasa del límite tras un commit",
			agents: map[agent.Kind]agentFunc{
				agent.DecidePhase: agentDoing(t, claudeOutput(decision), sandbox.Exit{}, nil),
				agent.Phase:       agentDoing(t, "", sandbox.Exit{Code: 124, TimedOut: true}, oneCommit),
			},
			reason: resultTimeout, subjects: []string{"[Implementando] uno"}, phaseComment: true,
		},
		{
			name: "decidir-fase que da Error",
			agents: map[agent.Kind]agentFunc{
				agent.DecidePhase: agentDoing(t, claudeOutput(`{"version":1,"fase":"Error","motivo":"el plan no cuadra","dudas":[]}`), sandbox.Exit{}, nil),
			},
			reason: "Error: el plan no cuadra",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			e.sbx.agent = byKind(t, tc.agents)
			runOnce(t, e, f, nil)
			requireTurnEnd(t, e, n, telemetry.ResultFailed, tc.reason)
			if got := issueSubjects(t, e, n); !slices.Equal(got, tc.subjects) {
				t.Errorf("commits de issue-1 = %q, se esperaban %q", got, tc.subjects)
			}
			if written(e, "### Fase") != tc.phaseComment || written(e, "### Informe") {
				t.Errorf("escrituras = %q; comentario de fase: %v, sin informe", e.gh.writes, tc.phaseComment)
			}
		})
	}
}

// Con la cuota agotada en el agente de fase, sus commits se suben sin informe, la vuelta acaba con
// cuota (no cortada) y la etiqueta se quita; con --run-once, Run devuelve errQuota sin esperar.
func TestWorkWithTheQuotaExhausted(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.sbx.agent = byKind(t, map[agent.Kind]agentFunc{
		agent.DecidePhase: agentDoing(t, claudeOutput(decision), sandbox.Exit{}, nil),
		agent.Phase: agentDoing(t, quotaOutput, sandbox.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			agentCommit(ctx, t, dir, "[Implementando] uno", "uno.md")
		}),
	})
	runOnce(t, e, f, errQuota)
	if got, want := issueSubjects(t, e, n), []string{"[Implementando] uno"}; !slices.Equal(got, want) {
		t.Errorf("commits de issue-1 = %q, se esperaban %q", got, want)
	}
	if written(e, "### Informe") || e.gh.writes[len(e.gh.writes)-1] != "label #1 -"+workingLabel {
		t.Errorf("escrituras = %q; se esperaba sin informe y con la etiqueta quitada al final", e.gh.writes)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 cuota normal"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// Sin --run-once, tras una vuelta con la cuota agotada Run espera con su backoff y hace otra.
func TestRunWaitsAfterTheQuota(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newStartEnv(t)
		n := e.issueIn(colPending)
		f := e.started(t, Options{})
		e.sbx.agent = byKind(t, map[agent.Kind]agentFunc{
			agent.DecidePhase: agentDoing(t, claudeOutput(decision), sandbox.Exit{}, nil),
			agent.Phase:       agentDoing(t, quotaOutput, sandbox.Exit{}, nil),
		})
		stop := runInBackground(t, f)
		defer stop()
		synctest.Wait()
		<-time.After(time.Minute)
		synctest.Wait()
		if got, want := waitsOf(e.logs.String(), "vuelta sin terminar"), []string{"1m0s", "2m0s"}; !slices.Equal(got, want) {
			t.Errorf("esperas de Run = %q, se esperaban %q", got, want)
		}
		want := []string{"1 iniciada normal", "1 cuota normal", "2 iniciada normal", "2 cuota normal"}
		if got := e.turns(t, n); !slices.Equal(got, want) {
			t.Errorf("telemetría = %q, se esperaba %q", got, want)
		}
	})
}

func TestWorkWhenPrepareFails(t *testing.T) {
	prepareErr := fmt.Errorf("sbx create: %w: no queda sitio", sandbox.ErrUnavailable)
	t.Run("con sbx respondiendo", func(t *testing.T) {
		e, f, n := workEnv(t, Options{RunOnce: true})
		e.sbx.errs["Prepare"] = []error{prepareErr}
		runOnce(t, e, f, nil)
		requireSpent(t, e)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "sandbox: sbx create: ")
		if runs := countCalls(e.sbx.calls, "Run"); runs != 0 {
			t.Errorf("%d sesiones sin sandbox", runs)
		}
	})
	t.Run("con sbx caído", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			e, f, n := workEnv(t, Options{})
			e.workingAgents(t)
			e.sbx.errs["Prepare"] = []error{prepareErr}
			e.sbx.errs["Exists"] = []error{fmt.Errorf("sbx ls: %w", sandbox.ErrUnavailable)}
			if worked, err := f.turn(t.Context()); !worked || err != nil {
				t.Fatalf("turn = %v, %v", worked, err)
			}
			requireSpent(t, e)
			if got := infraWaits(e.logs.String()); !slices.Equal(got, []string{"1m0s"}) {
				t.Errorf("esperas = %q; se esperaba una de 1 min", got)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		})
	})
}

func TestWorkPublishesAfterFailures(t *testing.T) {
	u := unavailable("comentar")
	for _, tc := range []struct {
		name  string
		errs  []injected
		waits []string
	}{
		{"dos fallos", []injected{{err: u}, {err: u}}, []string{"1m0s", "2m0s"}},
		{"la respuesta perdida", []injected{{err: u, lost: true}}, []string{"1m0s"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				e, f, n := workEnv(t, Options{})
				e.workingAgents(t)
				e.gh.errs["Comment"] = tc.errs
				if worked, err := f.turn(t.Context()); !worked || err != nil {
					t.Fatalf("turn = %v, %v", worked, err)
				}
				requireSpent(t, e)
				if got := infraWaits(e.logs.String()); !slices.Equal(got, tc.waits) {
					t.Errorf("esperas = %q, se esperaban %q", got, tc.waits)
				}
				if phases := countCalls(e.gh.writes, "comment #1: ### Fase: Implementando"); phases != 1 || !written(e, "### Informe") {
					t.Errorf("escrituras = %q; se esperaba un comentario de fase y el informe", e.gh.writes)
				}
				requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			})
		})
	}
}

// Un comentario que GitHub no acepta es un fallo de la vuelta, sin esperar.
func TestWorkWithACommentThatGitHubRejects(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.workingAgents(t)
	e.gh.errs["Comment"] = []injected{{err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422: Validation Failed")
}

// Si la persona borra el tablero durante la vuelta, mover la tarjeta lo rehace y la añade al nuevo.
func TestWorkMovesOnARemadeBoard(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.sbx.agent = phaseAgents(t, func(context.Context, *testing.T, string) {
		e.gh.mu.Lock()
		defer e.gh.mu.Unlock()
		e.gh.boardGone = true
	}, nil)
	runOnce(t, e, f, nil)
	if !slices.Contains(e.gh.writes, "card #1") || e.gh.cardOf(n).column != "Implementando" || f.board.Number != 2 {
		t.Errorf("escrituras = %q con el tablero %d; se esperaba la tarjeta en Implementando en el nuevo", e.gh.writes, f.board.Number)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// El tablero manda: si no se puede poner el issue status al mover, se apunta y se sigue.
func TestWorkGoesOnWithoutTheIssueStatus(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.workingAgents(t)
	// La primera es la de syncBoard, que pone Todo.
	e.gh.errs["SetIssueStatus"] = []injected{{}, {err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	if logs := e.logs.String(); !strings.Contains(logs, "no se ha podido poner el issue status") {
		t.Errorf("el log no apunta el fallo del issue status:\n%s", logs)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// El commit vacío solo va tras una sesión de fase que acaba bien sin commits: tras un fallo o la cuota
// la sesión ya queda en la telemetría.
func TestWorkEmptyCommitOnlyAfterAGoodSession(t *testing.T) {
	for _, tc := range []struct {
		name     string
		out      string
		exit     sandbox.Exit
		subjects []string
		want     error
	}{
		{"bien", claudeOutput(phaseReport), sandbox.Exit{}, []string{"[Implementando] sin commits"}, nil},
		{"con un fallo", "", sandbox.Exit{Code: 1}, nil, nil},
		{"con la cuota agotada", quotaOutput, sandbox.Exit{}, nil, errQuota},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			e.sbx.agent = byKind(t, map[agent.Kind]agentFunc{
				agent.DecidePhase: agentDoing(t, claudeOutput(decision), sandbox.Exit{}, nil),
				agent.Phase:       agentDoing(t, tc.out, tc.exit, nil),
			})
			runOnce(t, e, f, tc.want)
			if got := issueSubjects(t, e, n); !slices.Equal(got, tc.subjects) {
				t.Errorf("commits de issue-1 = %q, se esperaban %q", got, tc.subjects)
			}
		})
	}
}

// publish reconoce su comentario aunque GitHub lo devuelva con \r\n y sin el salto del final.
func TestPublishedComparesTheTextAsGitHubKeepsIt(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colPending)
	f := e.started(t, Options{})
	body := comment.Publish("### Fase: Implementando\n- **Antes**: Pendiente\n")
	since := time.Now().Add(-clockSkew)
	e.gh.addComment(n, "fabrica", strings.TrimSuffix(strings.ReplaceAll(body, "\n", "\r\n"), "\r\n"))
	for text, want := range map[string]bool{body: true, comment.Publish("### Fase: Depurando"): false} {
		if got, err := f.published(t.Context(), n, text, since); err != nil || got != want {
			t.Errorf("published(%q) = %v, %v; se esperaba %v", text, got, err, want)
		}
	}
}
