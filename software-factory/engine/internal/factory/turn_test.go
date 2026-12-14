package factory

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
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
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// humanDecision es la salida de decidir-fase que pasa el issue a Humano con dos dudas.
const humanDecision = `{"version":1,"fase":"Humano","motivo":"faltan dos respuestas","dudas":[` +
	`{"id":"D-01","pregunta":"¿Se sirve desde Spring Boot?","contexto":"","opciones":[{"texto":"Sí","recomendada":true},{"texto":"No"}],` +
	`"respuesta_recomendada":"Sí","descartado":"","abierto":""},` +
	`{"id":"D-02","pregunta":"¿Qué texto lleva el botón?","contexto":"","opciones":[{"texto":"Guardar"},{"texto":"Aceptar"}],` +
	`"respuesta_recomendada":"Guardar","descartado":"","abierto":""}]}`

// byKind es el «agente» de una prueba que, en cada sesión, hace el de su tipo en agents: lo lee de
// la entrada que runAgent le da. Una sesión de otro tipo es un error de la prueba.
func byKind(t *testing.T, agents map[agent.Kind]fakes.AgentFunc) fakes.AgentFunc {
	return func(ctx context.Context, spec sandboxes.RunSpec) sandboxes.RunResult {
		kind := inputOf(t, spec).Kind
		run, ok := agents[kind]
		if !ok {
			t.Errorf("sesión de %s, que la prueba no espera", kind)
			return fakes.Failed(1)
		}
		return run(ctx, spec)
	}
}

// inputOf es la entrada que runAgent ha dado al agente de spec.
func inputOf(t *testing.T, spec sandboxes.RunSpec) agent.Input {
	var in agent.Input
	if err := json.Unmarshal(mustRead(t, filepath.Join(spec.Mounts[0], sessionEntry)), &in); err != nil {
		t.Error(err)
	}
	return in
}

// phaseAgents son los agentes de una vuelta normal: decidir-fase elige Implementando y el agente de
// fase acaba bien; cada uno hace antes su work, si no es nil.
func phaseAgents(t *testing.T, decide, phase func(ctx context.Context, t *testing.T, dir string)) fakes.AgentFunc {
	return byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), decide),
		agent.Phase:       agentDoing(t, fakes.ClaudeOutput(phaseReport), phase),
	})
}

// workingAgents pone en e los agentes de una vuelta normal que va bien: decidir-fase elige
// Implementando y el agente de fase acaba sin commits.
func (e *startEnv) workingAgents(t *testing.T) {
	e.agents.Agent = phaseAgents(t, nil, nil)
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

// pushesInWrites es el proc.Runner de la factoría que apunta en las escrituras de gh lo que cada
// orden de git-manager cambia en las ramas de origin, como «push <rama>», o «delete <rama>» si la
// borra: así una prueba ve en qué orden van los push y los comentarios.
type pushesInWrites struct {
	proc.Runner
	gh     *fakes.GitHub
	origin string
}

func (r pushesInWrites) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if !isGitManager(c) {
		return r.Runner.Run(ctx, c)
	}
	before, errBefore := branchesOf(ctx, r.origin)
	res, err := r.Runner.Run(ctx, c)
	after, errAfter := branchesOf(ctx, r.origin)
	if e := errors.Join(errBefore, errAfter); e != nil {
		return res, errors.Join(err, e)
	}
	var writes []string
	for _, branch := range slices.Sorted(maps.Keys(after)) {
		if after[branch] != before[branch] {
			writes = append(writes, "push "+branch)
		}
	}
	for _, branch := range slices.Sorted(maps.Keys(before)) {
		if _, ok := after[branch]; !ok {
			writes = append(writes, "delete "+branch)
		}
	}
	r.gh.Mu.Lock()
	r.gh.Writes = append(r.gh.Writes, writes...)
	r.gh.Mu.Unlock()
	return res, err
}

// isGitManager dice si c lanza git-manager.sh.
func isGitManager(c proc.Cmd) bool {
	return filepath.Base(c.Name) == gitmanager.Command
}

// gitManagerDoes dice si c lanza la orden order de git-manager.sh.
func gitManagerDoes(c proc.Cmd, order string) bool {
	return isGitManager(c) && len(c.Args) > 0 && c.Args[0] == order
}

// lostAnswer es lo que da una orden de git-manager que ha hecho lo suyo y cuya respuesta se ha
// perdido: el fallo de red.
func lostAnswer(c proc.Cmd) (proc.Result, error) {
	return proc.Result{ExitCode: 4}, &proc.ExitError{Cmd: c.Name, Code: 4}
}

// branchesOf son las ramas del repositorio dir, con el commit de cada una. Vale también con ctx
// cancelado.
func branchesOf(ctx context.Context, dir string) (map[string]string, error) {
	out, err := fakes.RunGit(context.WithoutCancel(ctx), dir, "for-each-ref", "--format=%(refname:strip=2) %(objectname)", "refs/heads/")
	if err != nil {
		return nil, err
	}
	branches := map[string]string{}
	for line := range strings.Lines(out) {
		branch, sha, _ := strings.Cut(strings.TrimSpace(line), " ")
		branches[branch] = sha
	}
	return branches, nil
}

// workEnv prepara una vuelta normal: un issue de persona en Pendiente, sin rama, y la factoría
// arrancada con opts y con los push de su clon en las escrituras de GitHub.
func workEnv(t *testing.T, opts Options) (*startEnv, *factory, int) {
	t.Helper()
	e := newStartEnv(t)
	n := e.issueIn(colPending)
	f := e.started(t, opts)
	e.run.hook(func(r proc.Runner) proc.Runner { return pushesInWrites{Runner: r, gh: e.gh, origin: e.origin} })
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
	files, err := filepath.Glob(filepath.Join(e.cfg.Dir, "issues", fmt.Sprint(n), "sesiones", "*", sessionInput, sessionEntry))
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

// issueSubjects son los asuntos de los commits de issue_n_* en origin que no están en la rama de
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
	comments := e.gh.Issues[n-1].Comments
	return comments[len(comments)-1].Body
}

// written dice si alguna escritura de e lleva text.
func written(e *startEnv, text string) bool {
	return slices.ContainsFunc(e.gh.Writes, func(w string) bool { return strings.Contains(w, text) })
}

func TestWorkRunsThePhase(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.gh.Issues[n-1].Body = "lo que pide el issue"
	dev := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
	var sha string
	e.agents.Agent = phaseAgents(t,
		func(ctx context.Context, t *testing.T, dir string) {
			// El worktree está en issue_1_un_issue, recién creada desde la rama de desarrollo.
			if head, err := fakes.RunGit(ctx, dir, "rev-parse", "HEAD"); err != nil || head != dev {
				t.Errorf("HEAD del worktree = %s, %v; se esperaba %s", head, err, dev)
			}
		},
		func(ctx context.Context, t *testing.T, dir string) {
			sha = fakes.AgentCommit(ctx, t, dir, "[Implementando] TAREA-01", "uno.md")
		})
	runOnce(t, e, f, nil)

	label := "label #1 "
	want := slices.Concat(
		[]string{"status #1 Todo", label + "+" + issues.WorkingLabel, "push issue_1_un_issue"},
		workWrites(n)[:3], []string{"push issue_1_un_issue"}, workWrites(n)[3:],
		[]string{label + "-" + issues.WorkingLabel},
	)
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if phase := e.gh.Issues[n-1].Comments[0].Body; !strings.Contains(phase, "- **Antes**: Pendiente\n- **Motivo**: toca implementar") {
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
	// OpenIssues no trae el cuerpo: se lee el del issue elegido.
	if decide.Issue.Body != "lo que pide el issue" || phase.Issue.Body != "lo que pide el issue" {
		t.Errorf("cuerpo del issue en las entradas = %q y %q", decide.Issue.Body, phase.Issue.Body)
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
			e.agents.Agent = phaseAgents(t, tc.decide, tc.phase)
			runOnce(t, e, f, nil)
			if got := issueSubjects(t, e, n); !slices.Equal(got, tc.subjects) {
				t.Errorf("commits de issue_1_un_issue = %q, se esperaban %q", got, tc.subjects)
			}
			diff := setupGit(t, e.origin, "diff", "--name-only", e.cfg.DevBranch, issueBranch(n))
			if got := strings.Fields(diff); !slices.Equal(got, tc.diff) {
				t.Errorf("issue_1_un_issue cambia %q, se esperaba %q", got, tc.diff)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		})
	}
}

func TestWorkAsksTheDoubts(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	var sha string
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(humanDecision), func(ctx context.Context, t *testing.T, dir string) {
			sha = fakes.AgentCommit(ctx, t, dir, "[Humano] dos dudas", testFolder+"/dudas.md")
		}),
	})
	runOnce(t, e, f, nil)

	want := []string{
		"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue_1_un_issue", "push issue_1_un_issue",
		"comment #1: ### Fase: Humano", "comment #1: ### Dudas: falta tu respuesta", "column #1 Humano", "status #1 In review",
		"label #1 -" + issues.WorkingLabel,
	}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundDoubts, Issue: n, SHA: sha}) {
		t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de dudas con el commit subido %s", m, valid, sha)
	}
	if !strings.Contains(round, "D-01 · ¿Se sirve desde Spring Boot?") || !strings.Contains(round, "D-02 · ¿Qué texto lleva el botón?") {
		t.Errorf("la ronda no lleva las dos dudas:\n%s", round)
	}
	if setupGit(t, e.origin, "rev-parse", issueBranch(n)) != sha {
		t.Errorf("issue_1_un_issue no está en el commit de las dudas")
	}
	requireWorktreeAt(t, e, n, sha)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// Con issue_N_* ya en GitHub no se crea, y la carpeta del issue es la que tiene.
func TestWorkUsesTheIssueBranchThatExists(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	commit(t, e.work, "plan", map[string]string{"agents_plans/1-el-de-antes/plan.md": "plan\n"})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/issue_1_un_issue")
	e.workingAgents(t)
	runOnce(t, e, f, nil)
	if pushes := countCalls(e.gh.Writes, "push issue_1_un_issue"); pushes != 1 {
		t.Errorf("%d push a issue_1_un_issue; se esperaba solo el del agente de fase, porque ya existía: %q", pushes, e.gh.Writes)
	}
	in := inputs(t, e, n)[agent.DecidePhase]
	if in.Folder != "agents_plans/1-el-de-antes" {
		t.Errorf("carpeta_issue = %q; se esperaba la de issue_1_un_issue", in.Folder)
	}
	if got, want := issueSubjects(t, e, n), []string{"[Implementando] sin commits", "plan"}; !slices.Equal(got, want) {
		t.Errorf("commits de issue_1_un_issue = %q, se esperaban %q", got, want)
	}
}

func TestWorkWithTwoPlanFolders(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	commit(t, e.work, "dos planes", map[string]string{"agents_plans/1-a/plan.md": "a\n", "agents_plans/1-b/plan.md": "b\n"})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/issue_1_un_issue")
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "varias carpetas de planes")
	if runs := countCalls(e.agents.Calls, "Run"); runs != 0 {
		t.Errorf("con dos carpetas: %d Run; no se esperaba ninguno", runs)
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
	e.run.hook(func(r proc.Runner) proc.Runner { return failingDirs{Runner: r} })
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "leer las carpetas de planes de refs/remotes/origin/issue_1_un_issue: ")
}

// La vuelta deja el worktree de una vuelta anterior en origin/issue_N_*, sea cual sea su estado.
func TestWorkRestoresADirtyWorktree(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colPending)
	f := e.started(t, Options{RunOnce: true})
	ctx := t.Context()
	commit(t, e.work, "plan", map[string]string{"plan.md": "plan\n"})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/issue_1_un_issue")
	if err := f.ws.Fetch(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := f.ws.Start(ctx, n, "un issue"); err != nil {
		t.Fatal(err)
	}
	dir := e.worktree(n)
	setupGit(t, dir, "switch", "-q", "-c", "otra")
	fakes.AgentCommit(ctx, t, dir, "en otra rama", "otra.md")
	if _, err := fakes.RunGit(ctx, dir, "rebase", "--exec", "false", "HEAD~1"); err == nil {
		t.Fatal("el rebase con un exec que falla ha acabado")
	}
	leaveChanges(t, dir)
	// La persona rehace issue_1_un_issue.
	setupGit(t, e.work, "commit", "-q", "--amend", "-m", "plan rehecho")
	setupGit(t, e.work, "push", "-q", "-f", "origin", "HEAD:refs/heads/issue_1_un_issue")
	remade := setupGit(t, e.work, "rev-parse", "HEAD")

	seen := false
	e.agents.Agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
		seen = true
		requireDirAt(ctx, t, dir, issueBranch(n), remade)
	}, nil)
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	if !seen {
		t.Error("no se ha lanzado decidir-fase")
	}
}

// Las sesiones que fallan acaban la vuelta con su fallo: los commits de decidir-fase se descartan y
// los del agente de fase se suben sin informe.
func TestWorkWithAFailedSession(t *testing.T) {
	oneCommit := func(ctx context.Context, t *testing.T, dir string) {
		fakes.AgentCommit(ctx, t, dir, "[Implementando] uno", testFolder+"/dudas.md")
	}
	for _, tc := range []struct {
		name         string
		agents       map[agent.Kind]fakes.AgentFunc
		reason       string
		subjects     []string
		phaseComment bool
	}{
		{
			name:   "decidir-fase que falla tras un commit",
			agents: map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, fakes.Failed(1), oneCommit)},
			reason: "rc 1",
		},
		{
			name: "agente de fase que pasa del límite tras un commit",
			agents: map[agent.Kind]fakes.AgentFunc{
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
				agent.Phase:       agentDoing(t, fakes.TimedOut(), oneCommit),
			},
			reason: resultTimeout, subjects: []string{"[Implementando] uno"}, phaseComment: true,
		},
		{
			name: "decidir-fase que da Error",
			agents: map[agent.Kind]fakes.AgentFunc{
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(`{"version":1,"fase":"Error","motivo":"el plan no cuadra","dudas":[]}`), nil),
			},
			reason: "Error: el plan no cuadra",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			e.agents.Agent = byKind(t, tc.agents)
			runOnce(t, e, f, nil)
			requireTurnEnd(t, e, n, telemetry.ResultFailed, tc.reason)
			if got := issueSubjects(t, e, n); !slices.Equal(got, tc.subjects) {
				t.Errorf("commits de issue_1_un_issue = %q, se esperaban %q", got, tc.subjects)
			}
			if written(e, "### Fase") != tc.phaseComment || written(e, "### Informe") {
				t.Errorf("escrituras = %q; comentario de fase: %v, sin informe", e.gh.Writes, tc.phaseComment)
			}
		})
	}
}

// Con la cuota agotada en el agente de fase, sus commits se suben sin informe, la vuelta acaba con
// cuota (no cortada) y la etiqueta se quita; con --run-once, Run devuelve infra.ErrQuota sin esperar.
func TestWorkWithTheQuotaExhausted(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
		agent.Phase: agentDoing(t, fakes.Quota(), func(ctx context.Context, t *testing.T, dir string) {
			fakes.AgentCommit(ctx, t, dir, "[Implementando] uno", "uno.md")
		}),
	})
	runOnce(t, e, f, infra.ErrQuota)
	if got, want := issueSubjects(t, e, n), []string{"[Implementando] uno"}; !slices.Equal(got, want) {
		t.Errorf("commits de issue_1_un_issue = %q, se esperaban %q", got, want)
	}
	if written(e, "### Informe") || e.gh.Writes[len(e.gh.Writes)-1] != "label #1 -"+issues.WorkingLabel {
		t.Errorf("escrituras = %q; se esperaba sin informe y con la etiqueta quitada al final", e.gh.Writes)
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
		e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
			agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
			agent.Phase:       agentDoing(t, fakes.Quota(), nil),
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

func TestWorkWhenTheAgentCannotBeLaunched(t *testing.T) {
	t.Run("con un error que no es de infraestructura", func(t *testing.T) {
		e, f, n := workEnv(t, Options{RunOnce: true})
		e.workingAgents(t)
		e.agents.Errs["Run"] = []error{fmt.Errorf("%w: opción desconocida", sandboxes.ErrUsage)}
		runOnce(t, e, f, nil)
		requireSpent(t, e)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "agent-sandbox run: ")
		if runs := countCalls(e.agents.Calls, "Run"); runs != 1 || written(e, "### Fase") {
			t.Errorf("%d Run y escrituras = %q; no se repite ni se comenta nada", runs, e.gh.Writes)
		}
	})
	t.Run("con agent-sandbox caído", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			e, f, n := workEnv(t, Options{})
			e.workingAgents(t)
			e.agents.Errs["Run"] = []error{fmt.Errorf("%w: no queda sitio", sandboxes.ErrUnavailable)}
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
		errs  []fakes.Injected
		waits []string
	}{
		{"dos fallos", []fakes.Injected{{Err: u}, {Err: u}}, []string{"1m0s", "2m0s"}},
		{"la respuesta perdida", []fakes.Injected{{Err: u, Lost: true}}, []string{"1m0s"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				e, f, n := workEnv(t, Options{})
				e.workingAgents(t)
				e.gh.Errs["Comment"] = tc.errs
				if worked, err := f.turn(t.Context()); !worked || err != nil {
					t.Fatalf("turn = %v, %v", worked, err)
				}
				requireSpent(t, e)
				if got := infraWaits(e.logs.String()); !slices.Equal(got, tc.waits) {
					t.Errorf("esperas = %q, se esperaban %q", got, tc.waits)
				}
				if phases := countCalls(e.gh.Writes, "comment #1: ### Fase: Implementando"); phases != 1 || !written(e, "### Informe") {
					t.Errorf("escrituras = %q; se esperaba un comentario de fase y el informe", e.gh.Writes)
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
	e.gh.Errs["Comment"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422: Validation Failed")
}

// Si la persona borra el tablero durante la vuelta, mover la tarjeta lo rehace y la añade al nuevo.
func TestWorkMovesOnARemadeBoard(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.agents.Agent = phaseAgents(t, func(context.Context, *testing.T, string) {
		e.gh.Mu.Lock()
		defer e.gh.Mu.Unlock()
		e.gh.BoardGone = true
	}, nil)
	runOnce(t, e, f, nil)
	if !slices.Contains(e.gh.Writes, "card #1") || e.gh.CardOf(n).Column != "Implementando" || f.issues.Board().Number != 2 {
		t.Errorf("escrituras = %q con el tablero %d; se esperaba la tarjeta en Implementando en el nuevo", e.gh.Writes, f.issues.Board().Number)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// El tablero manda: si no se puede poner el issue status al mover, se apunta y se sigue.
func TestWorkGoesOnWithoutTheIssueStatus(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.workingAgents(t)
	// La primera es la de SyncBoard, que pone Todo.
	e.gh.Errs["SetIssueStatus"] = []fakes.Injected{{}, {Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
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
		result   sandboxes.RunResult
		subjects []string
		want     error
	}{
		{"bien", fakes.ClaudeOutput(phaseReport), []string{"[Implementando] sin commits"}, nil},
		{"con un fallo", fakes.Failed(1), nil, nil},
		{"con la cuota agotada", fakes.Quota(), nil, infra.ErrQuota},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
				agent.Phase:       agentDoing(t, tc.result, nil),
			})
			runOnce(t, e, f, tc.want)
			if got := issueSubjects(t, e, n); !slices.Equal(got, tc.subjects) {
				t.Errorf("commits de issue_1_un_issue = %q, se esperaban %q", got, tc.subjects)
			}
		})
	}
}
