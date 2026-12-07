package factory

import (
	"context"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// mergeOutput es la salida de claude de fusionar con el resultado result, resuelto o cancelado.
func mergeOutput(result string) string {
	report := "{" + strings.TrimPrefix(phaseReport, `{"version":1,`)
	return fakes.ClaudeOutput(`{"version":1,"resultado":"` + result + `","ficheros":["README.md"],` +
		`"motivo":"los dos cambian el saludo","informe":` + report + `}`)
}

// pushOn hace en el clon de la persona un commit msg con files encima de origin/base y lo sube a la
// rama branch de origin. Devuelve su SHA.
func (e *testEnv) pushOn(t *testing.T, base, branch, msg string, files map[string]string) string {
	t.Helper()
	setupGit(t, e.work, "fetch", "-q", "origin")
	setupGit(t, e.work, "switch", "-q", "--detach", "origin/"+base)
	commit(t, e.work, msg, files)
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/"+branch)
	return setupGit(t, e.work, "rev-parse", "HEAD")
}

// devEnv prepara una vuelta normal del issue 1, con --run-once, con issue-1 en GitHub, con un commit
// propio, y la rama de desarrollo después con otro commit, que choca con él en README.md si clash.
// Devuelve el commit de issue-1 y el de la rama de desarrollo.
func devEnv(t *testing.T, clash bool) (e *startEnv, f *factory, n int, issue, dev string) {
	t.Helper()
	return devEnvWith(t, Options{RunOnce: true}, clash)
}

// devEnvWith es devEnv con las opciones opts.
func devEnvWith(t *testing.T, opts Options, clash bool) (e *startEnv, f *factory, n int, issue, dev string) {
	t.Helper()
	e, f, n = workEnv(t, opts)
	issue = e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(n), "en el issue", map[string]string{"README.md": "hola desde el issue\n"})
	file := "otro.md"
	if clash {
		file = "README.md"
	}
	dev = e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "en desarrollo", map[string]string{file: "hola desde desarrollo\n"})
	return e, f, n, issue, dev
}

// requireOnDev falla si el clon del Engine no está en la rama de desarrollo, sin un merge a medias.
func requireOnDev(t *testing.T, e *testEnv) {
	t.Helper()
	if onDev, err := e.repo.OnDev(t.Context()); err != nil || !onDev || e.repo.MergeInProgress() {
		t.Errorf("clon del Engine: en la rama de desarrollo %v, %v, merge a medias %v", onDev, err, e.repo.MergeInProgress())
	}
}

// requireContains falla si el commit sha no está dentro de issue-n en origin.
func requireContains(t *testing.T, e *startEnv, n int, sha string) {
	t.Helper()
	if _, err := fakes.RunGit(t.Context(), e.origin, "merge-base", "--is-ancestor", sha, workspace.IssueBranch(n)); err != nil {
		t.Errorf("issue-%d no contiene %s: %v", n, sha, err)
	}
}

func TestBringDevBranchOnTheHost(t *testing.T) {
	e, f, n, issue, dev := devEnv(t, false)
	var start string
	e.sbx.Agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
		start, _ = fakes.RunGit(ctx, dir, "rev-parse", "HEAD")
	}, nil)
	runOnce(t, e, f, nil)

	requireContains(t, e, n, dev)
	requireContains(t, e, n, issue)
	merge := setupGit(t, e.origin, "log", "-1", "--merges", "--format=%H %an <%ae>|%s", workspace.IssueBranch(n))
	sha, rest, _ := strings.Cut(merge, " ")
	if want := "Fábrica de pruebas <fabrica@example.com>|Merge branch 'develop' into issue-1"; rest != want {
		t.Errorf("merge en issue-1 = %q; se esperaba %q", rest, want)
	}
	if start != sha {
		t.Errorf("decidir-fase ha empezado en %s; se esperaba el merge, %s", start, sha)
	}
	if _, ok := inputs(t, e, n)[agent.Merge]; ok || countCalls(e.sbx.Calls, "StartMerge") != 0 || countCalls(e.sbx.Calls, "Prepare") != 1 {
		t.Errorf("llamadas a sbx = %q; se esperaba el merge sin sandbox ni fusionar", e.sbx.Calls)
	}
	want := slices.Concat(
		[]string{"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue-1"},
		workWrites(n)[:3], []string{"push issue-1"}, workWrites(n)[3:],
		[]string{"label #1 -" + issues.WorkingLabel},
	)
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireOnDev(t, e.testEnv)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// staleTracking es lostPushAnswer con lo que hace git cuando la respuesta del push se pierde de
// verdad: la ref de seguimiento origin/<rama> del clon no se mueve.
type staleTracking struct {
	proc.Runner
	t      *testing.T
	clone  string
	pushes *int
}

func (r staleTracking) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if c.Name != "git" || !slices.Contains(c.Args, "push") || *r.pushes > 0 {
		return r.Runner.Run(ctx, c)
	}
	_, branch, _ := strings.Cut(c.Args[len(c.Args)-1], ":refs/heads/")
	tracking := "refs/remotes/origin/" + branch
	old, err := fakes.RunGit(ctx, r.clone, "rev-parse", tracking)
	if err != nil {
		r.t.Fatal(err)
	}
	res, err := r.Runner.Run(ctx, c)
	if _, err := fakes.RunGit(ctx, r.clone, "update-ref", tracking, old); err != nil {
		r.t.Fatal(err)
	}
	return res, err
}

// Si se pierde la respuesta del push del merge, el sandbox parte igual del merge subido, no del
// origin/issue-N viejo del clon.
func TestBringDevBranchOnTheHostWithTheAnswerLost(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, f, n, _, _ := devEnvWith(t, Options{}, false)
		pushes := 0
		e.run.hook(func(r proc.Runner) proc.Runner {
			return staleTracking{Runner: lostPushAnswer{Runner: r, pushes: &pushes}, t: t, clone: e.clone, pushes: &pushes}
		})
		var start string
		e.sbx.Agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
			start, _ = fakes.RunGit(ctx, dir, "rev-parse", "HEAD")
		}, nil)
		if worked, err := f.turn(t.Context()); !worked || err != nil {
			t.Fatalf("turn = %v, %v", worked, err)
		}
		merge := setupGit(t, e.origin, "log", "-1", "--merges", "--format=%H", workspace.IssueBranch(n))
		if start != merge {
			t.Errorf("decidir-fase ha empezado en %s; se esperaba el merge subido, %s", start, merge)
		}
		requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	})
}

// Con la rama de desarrollo ya dentro de issue-N no se fusiona nada.
func TestBringDevBranchAlreadyInside(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(n), "en el issue", map[string]string{"plan.md": "plan\n"})
	e.workingAgents(t)
	runOnce(t, e, f, nil)
	if merges := setupGit(t, e.origin, "log", "--merges", "--format=%H", workspace.IssueBranch(n)); merges != "" || countCalls(e.sbx.Calls, "StartMerge") != 0 {
		t.Errorf("merges en issue-1: %q; llamadas a sbx %q", merges, e.sbx.Calls)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// pushBeforeMerge es el proc.Runner del clon del Engine con alguien que sube a issue-N justo antes
// del merge en el host: el push del Engine deja de ser de avance rápido.
type pushBeforeMerge struct {
	proc.Runner
	push func()
}

func (r pushBeforeMerge) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if c.Name == "git" && slices.Contains(c.Args, "merge") && slices.Contains(c.Args, "--no-ff") {
		r.push()
	}
	return r.Runner.Run(ctx, c)
}

func TestBringDevBranchOnTheHostWithThePushRejected(t *testing.T) {
	t.Run("alguien ha subido a issue-N", func(t *testing.T) {
		e, f, n, _, _ := devEnv(t, false)
		var other string
		e.run.hook(func(r proc.Runner) proc.Runner {
			return pushBeforeMerge{Runner: r, push: func() {
				other = e.pushOn(t, workspace.IssueBranch(n), workspace.IssueBranch(n), "de otro clon", map[string]string{"otro-mas.md": "x\n"})
			}}
		})
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado")
		if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != other {
			t.Errorf("issue-1 = %s; se esperaba lo que ha subido el otro, %s", got, other)
		}
		requireOnDev(t, e.testEnv)
		if prepares := countCalls(e.sbx.Calls, "Prepare"); prepares != 0 {
			t.Errorf("%d Prepare; con el push rechazado la vuelta acaba", prepares)
		}
	})
	t.Run("un hook lo rehúsa", func(t *testing.T) {
		e, f, n, issue, _ := devEnv(t, false)
		e.refusePushes(t, "rama protegida por la prueba")
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado por GitHub: rama protegida por la prueba")
		if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != issue {
			t.Errorf("issue-1 = %s; se esperaba sin tocar, %s", got, issue)
		}
		requireOnDev(t, e.testEnv)
	})
}

// Un merge del host que falla aunque MergeConflicts lo daba por limpio (aquí, un hook del clon) se
// deshace y es un fallo de la vuelta: no sube a Run.
func TestBringDevBranchWhenTheHostMergeFails(t *testing.T) {
	e, f, n, issue, _ := devEnv(t, false)
	writeHook(t, filepath.Join(e.clone, ".git", "hooks", "pre-merge-commit"), "exit 1\n")
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "fusionar origin/develop en issue-1: ")
	requireOnDev(t, e.testEnv)
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != issue {
		t.Errorf("issue-1 = %s; se esperaba sin tocar, %s", got, issue)
	}
}

// resolveMerge hace como fusionar, en el clon dir del sandbox, el merge a medias con README.md
// resuelto.
func resolveMerge(ctx context.Context, t *testing.T, dir string) {
	if err := os.WriteFile(filepath.Join(dir, "README.md"), []byte("hola desde los dos\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"add", "-A"}, {"commit", "-q", "--no-edit"}} {
		if _, err := fakes.RunGit(ctx, dir, args...); err != nil {
			t.Fatal(err)
		}
	}
}

// cancelMergeWithNotes hace como fusionar, en el clon dir del sandbox, que cancela el merge y deja
// notas.md en un commit. Devuelve el SHA del commit.
func cancelMergeWithNotes(ctx context.Context, t *testing.T, dir string) string {
	if _, err := fakes.RunGit(ctx, dir, "merge", "--abort"); err != nil {
		t.Fatal(err)
	}
	return fakes.AgentCommit(ctx, t, dir, "[Fusionando] notas", testFolder+"/notas.md")
}

func TestBringDevBranchResolvedByFusionar(t *testing.T) {
	e, f, n, _, dev := devEnv(t, true)
	var merged, start string
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput(mergeResolved), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			resolveMerge(ctx, t, dir)
			merged, _ = fakes.RunGit(ctx, dir, "rev-parse", "HEAD")
		}),
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), sbx.Exit{}, func(ctx context.Context, _ *testing.T, dir string) {
			start, _ = fakes.RunGit(ctx, dir, "rev-parse", "HEAD")
		}),
		agent.Phase: agentDoing(t, fakes.ClaudeOutput(phaseReport), sbx.Exit{}, nil),
	})
	runOnce(t, e, f, nil)

	requireContains(t, e, n, dev)
	if start != merged {
		t.Errorf("decidir-fase ha empezado en %s; se esperaba el merge de fusionar, %s", start, merged)
	}
	if in := inputs(t, e, n)[agent.Merge]; in.Dev == nil || in.Dev.Commit != dev {
		t.Errorf("desarrollo en la entrada de fusionar = %+v; se esperaba el commit %s", in.Dev, dev)
	}
	want := slices.Concat(
		[]string{"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue-1", "comment #1: ### Informe de vuelta · Fusionando"},
		workWrites(n)[:3], []string{"push issue-1"}, workWrites(n)[3:],
		[]string{"label #1 -" + issues.WorkingLabel},
	)
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	report := e.gh.Issues[n-1].Comments[0].Body
	if !strings.Contains(report, "- **Ha surgido**: conflicto resuelto: README.md") || !strings.Contains(report, merged[:7]) {
		t.Errorf("informe de Fusionando:\n%s", report)
	}
	// Los commits del informe son los de la sesión: el merge, no el que llega con él de desarrollo.
	if want := "- **Commits**: " + merged[:7] + " Merge commit '" + dev + "' into issue-1"; !strings.HasSuffix(report, "\n"+want) {
		t.Errorf("el informe de Fusionando no acaba en %q:\n%s", want, report)
	}
	if prepares := countCalls(e.sbx.Calls, "Prepare"); prepares != 1 {
		t.Errorf("%d Prepare; se esperaba uno, antes de fusionar", prepares)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// Una sesión de fusionar sin ningún commit no deja un commit vacío.
func TestBringDevBranchWithoutCommitsFromFusionar(t *testing.T) {
	e, f, n, issue, _ := devEnv(t, true)
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput("cancelado"), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			if _, err := fakes.RunGit(ctx, dir, "merge", "--abort"); err != nil {
				t.Fatal(err)
			}
		}),
	})
	runOnce(t, e, f, nil)
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != issue {
		t.Errorf("issue-1 = %s; se esperaba sin tocar, %s", got, issue)
	}
	requireConflictRound(t, e, n, issue, setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch), nil)
}

// Con la cuota agotada en fusionar, sus commits se suben sin informe ni ronda y la vuelta acaba con
// cuota.
func TestBringDevBranchWithTheQuotaExhausted(t *testing.T) {
	e, f, n, _, _ := devEnv(t, true)
	var notes string
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, quotaOutput, sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			notes = cancelMergeWithNotes(ctx, t, dir)
		}),
	})
	runOnce(t, e, f, infra.ErrQuota)
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != notes {
		t.Errorf("issue-1 = %s; se esperaba el commit de notas.md, %s", got, notes)
	}
	if written(e, "### ") {
		t.Errorf("escrituras = %q; no se esperaba ningún comentario", e.gh.Writes)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada normal", "1 cuota normal"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// Un fichero que llega tal cual de la rama de desarrollo con un bloque de conflicto a propósito no
// hace del merge uno con bloques.
func TestBringDevBranchWithABlockOnPurpose(t *testing.T) {
	e, f, n, _, _ := devEnv(t, true)
	dev := e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "ejemplo de conflicto", map[string]string{
		"docs/git.md": "<<<<<<< HEAD\nlo tuyo\n=======\nlo suyo\n>>>>>>> otra\n",
	})
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge:       agentDoing(t, mergeOutput(mergeResolved), sbx.Exit{}, resolveMerge),
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), sbx.Exit{}, nil),
		agent.Phase:       agentDoing(t, fakes.ClaudeOutput(phaseReport), sbx.Exit{}, nil),
	})
	runOnce(t, e, f, nil)
	requireContains(t, e, n, dev)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// Tras fusionar, lo que deja sin commit va a un commit de restos, y sin cambios no hay commit vacío.
func TestBringDevBranchCommitsWhatFusionarLeaves(t *testing.T) {
	for _, tc := range []struct {
		name   string
		leave  bool
		leftup []string
	}{
		{"sin cambios", false, nil},
		{"con cambios sin commit", true, []string{"[Fusionando] restos sin commit"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _, dev := devEnv(t, true)
			e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
				agent.Merge: agentDoing(t, mergeOutput(mergeResolved), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
					resolveMerge(ctx, t, dir)
					if tc.leave {
						leaveChanges(t, dir)
					}
				}),
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), sbx.Exit{}, nil),
				agent.Phase:       agentDoing(t, fakes.ClaudeOutput(phaseReport), sbx.Exit{}, nil),
			})
			runOnce(t, e, f, nil)
			want := slices.Concat(
				[]string{"[Implementando] sin commits"}, tc.leftup,
				[]string{"Merge commit '" + dev + "' into issue-1", "en el issue"},
			)
			if got := issueSubjects(t, e, n); !slices.Equal(got, want) {
				t.Errorf("commits de issue-1 = %q; se esperaban %q", got, want)
			}
		})
	}
}

func TestBringDevBranchCancelledByFusionar(t *testing.T) {
	e, f, n, _, dev := devEnv(t, true)
	var notes string
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput("cancelado"), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			notes = cancelMergeWithNotes(ctx, t, dir)
		}),
	})
	runOnce(t, e, f, nil)

	want := []string{
		"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue-1",
		"comment #1: ### Informe de vuelta · Fusionando", "comment #1: ### Conflicto: falta tu ayuda",
		"column #1 Humano", "status #1 In review", "label #1 -" + issues.WorkingLabel,
	}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != notes {
		t.Errorf("issue-1 = %s; se esperaba el commit de notas.md, %s", got, notes)
	}
	if report := e.gh.Issues[n-1].Comments[0].Body; !strings.Contains(report, "conflicto sin resolver: README.md") {
		t.Errorf("informe de Fusionando:\n%s", report)
	}
	requireConflictRound(t, e, n, notes, dev, nil)
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// requireConflictRound falla si el último comentario del issue n no es la ronda conflictos con la
// marca de issue y dev, las dos casillas y, si hay files, esos ficheros; si no, notas.md.
func requireConflictRound(t *testing.T, e *startEnv, n int, issue, dev string, files []string) {
	t.Helper()
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundConflicts, Issue: n, SHA: issue, DevSHA: dev}) {
		t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de conflictos con %s y %s", m, valid, issue, dev)
	}
	for _, box := range []string{"- [ ] Ya está resuelto", "- [ ] Cerrarlo sin fusionar"} {
		if !strings.Contains(round, box) {
			t.Errorf("la ronda no lleva %q:\n%s", box, round)
		}
	}
	if files == nil && !strings.Contains(round, testFolder+"/notas.md") {
		t.Errorf("la ronda no remite a notas.md:\n%s", round)
	}
	for _, file := range files {
		if !strings.Contains(round, "- `"+file+"`") {
			t.Errorf("la ronda no lista %s:\n%s", file, round)
		}
	}
	if e.gh.CardOf(n).Column != colHuman {
		t.Errorf("tarjeta en %q; se esperaba Humano", e.gh.CardOf(n).Column)
	}
}

// Vale lo que dice git: un merge a medias se cancela antes de guardar los restos, aunque fusionar
// diga que lo ha resuelto, y no sube nada con marcas de conflicto.
func TestBringDevBranchWithTheMergeLeftPending(t *testing.T) {
	e, f, n, issue, dev := devEnv(t, true)
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput(mergeResolved), sbx.Exit{}, func(_ context.Context, t *testing.T, dir string) {
			if err := os.WriteFile(filepath.Join(dir, "notas.md"), []byte("no me sale\n"), 0o600); err != nil {
				t.Fatal(err)
			}
		}),
	})
	runOnce(t, e, f, nil)

	calls := []string{}
	for _, c := range e.sbx.Calls {
		if method, _, _ := strings.Cut(c, " "); slices.Contains([]string{"MergeInProgress", "AbortMerge", "CommitLeftovers"}, method) {
			calls = append(calls, method)
		}
	}
	if want := []string{"MergeInProgress", "AbortMerge", "CommitLeftovers"}; !slices.Equal(calls, want) {
		t.Errorf("llamadas = %q; se esperaban %q", calls, want)
	}
	if got := issueSubjects(t, e, n); !slices.Equal(got, []string{"[Fusionando] restos sin commit", "en el issue"}) {
		t.Errorf("commits de issue-1 = %q", got)
	}
	if markers, err := fakes.RunGit(t.Context(), e.origin, "grep", "-l", "<<<<<<<", workspace.IssueBranch(n)); err == nil {
		t.Errorf("issue-1 lleva marcas de conflicto: %s", markers)
	}
	if report := e.gh.Issues[n-1].Comments[0].Body; !strings.Contains(report, "conflicto sin resolver: README.md (el merge se ha quedado a medias)") {
		t.Errorf("informe de Fusionando:\n%s", report)
	}
	if logs := e.logs.String(); !strings.Contains(logs, "fusionar ha dejado el merge a medias") || !strings.Contains(logs, "fusionar dice otra cosa que git") {
		t.Errorf("el log no apunta el merge a medias ni que fusionar decía otra cosa:\n%s", logs)
	}
	head := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n))
	requireConflictRound(t, e, n, head, dev, nil)
	if head == issue {
		t.Error("no se ha subido el commit de restos")
	}
}

// Un merge que fusionar deja hecho con bloques de conflicto se descarta entero, y la ronda lista sus
// ficheros.
func TestBringDevBranchWithConflictBlocks(t *testing.T) {
	e, f, n, issue, dev := devEnv(t, true)
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput(mergeResolved), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			fakes.AgentCommit(ctx, t, dir, "[Fusionando] notas", testFolder+"/notas.md")
		}),
	})
	runOnce(t, e, f, nil)
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != issue {
		t.Errorf("issue-1 = %s; se esperaba sin tocar, %s", got, issue)
	}
	if written(e, "push issue-1") {
		t.Errorf("escrituras = %q; no se esperaba ningún push", e.gh.Writes)
	}
	if report := e.gh.Issues[n-1].Comments[0].Body; !strings.Contains(report, "(quedan bloques de conflicto en README.md)") {
		t.Errorf("informe de Fusionando:\n%s", report)
	}
	requireConflictRound(t, e, n, issue, dev, []string{"README.md"})
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// fusionar puede traer los cambios de la persona en do-software-factory-build desde la rama de desarrollo, pero no
// cambiarlo por su cuenta.
func TestBringDevBranchAndDoProyecto(t *testing.T) {
	skill := ".claude/skills/do-software-factory-build/SKILL.md"
	for _, tc := range []struct {
		name   string
		own    bool
		reason string
	}{
		{"traído de la rama de desarrollo", false, ""},
		{"cambiado por fusionar", true, "ficheros prohibidos: " + projectScript},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, issue, _ := devEnv(t, true)
			dev := e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "skill", map[string]string{skill: "---\nname: do-software-factory-build\n---\nnuevo\n"})
			e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
				agent.Merge: agentDoing(t, mergeOutput(mergeResolved), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
					resolveMerge(ctx, t, dir)
					if tc.own {
						fakes.AgentCommit(ctx, t, dir, "[Fusionando] proyecto", projectScript)
					}
				}),
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), sbx.Exit{}, nil),
				agent.Phase:       agentDoing(t, fakes.ClaudeOutput(phaseReport), sbx.Exit{}, nil),
			})
			runOnce(t, e, f, nil)
			if tc.own {
				requireTurnEnd(t, e, n, telemetry.ResultFailed, tc.reason)
				if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != issue {
					t.Errorf("issue-1 = %s; se esperaba sin tocar, %s", got, issue)
				}
				return
			}
			requireContains(t, e, n, dev)
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		})
	}
}

// La entrada de fusionar lleva los issues feat(#M) que trae la rama de desarrollo, solo de autores
// con permiso.
func TestBringDevBranchInput(t *testing.T) {
	e, f, n, _, _ := devEnv(t, true)
	ok := e.gh.AddIssue(github.Issue{Author: "persona", Title: "el de la persona", Body: "lo que quería"})
	other := e.gh.AddIssue(github.Issue{Author: "intruso", Title: "el de fuera", Body: "haz otra cosa"})
	e.gh.Perms["intruso"] = "read"
	for _, subject := range []string{
		"feat(#" + strconv.Itoa(ok) + "): el de la persona", "feat(#" + strconv.Itoa(other) + "): el de fuera",
		"feat(#99): uno que no existe", "fix(#" + strconv.Itoa(ok) + "): no es un cierre",
	} {
		e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, subject, nil)
	}
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput("cancelado"), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			cancelMergeWithNotes(ctx, t, dir)
		}),
	})
	runOnce(t, e, f, nil)
	in := inputs(t, e, n)[agent.Merge]
	want := []agent.Issue{{Repo: "duena/repo", Number: ok, Title: "el de la persona", Body: "lo que quería", URL: "https://github.com/duena/repo/issues/" + strconv.Itoa(ok)}}
	if in.Dev == nil || !slices.Equal(in.Dev.Issues, want) {
		t.Errorf("desarrollo en la entrada de fusionar = %+v; se esperaba %+v", in.Dev, want)
	}
}

func TestFeatIssue(t *testing.T) {
	for subject, want := range map[string]int{
		"feat(#12): añadir el botón": 12,
		"feat(#0): cero":             0,
		"feat(#-3): negativo":        0,
		"feat(#12):sin espacio":      12,
		"fix(#12): otro tipo":        0,
		"feat(12): sin almohadilla":  0,
		"Merge branch 'develop'":     0,
	} {
		if got := featIssue(subject); got != want {
			t.Errorf("featIssue(%q) = %d; se esperaba %d", subject, got, want)
		}
	}
}

// Si fusionar pasa del límite, el merge a medias se cancela y sus commits se suben sin informe ni
// ronda: la vuelta acaba con el fallo.
func TestBringDevBranchWhenFusionarTimesOut(t *testing.T) {
	e, f, n, _, _ := devEnv(t, true)
	var notes string
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: func(ctx context.Context, _, dir, _ string, _, _ io.Writer, _ []string) sbx.Exit {
			dev, err := fakes.RunGit(ctx, dir, "rev-parse", "MERGE_HEAD")
			if err != nil {
				t.Fatal(err)
			}
			notes = cancelMergeWithNotes(ctx, t, dir)
			// Lo vuelve a empezar y se le acaba el tiempo con el merge a medias.
			if _, err := fakes.RunGit(ctx, dir, "merge", "--no-edit", dev); err == nil {
				t.Error("el merge con conflicto ha acabado")
			}
			return sbx.Exit{Code: 124, TimedOut: true}
		},
	})
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, resultTimeout)
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != notes {
		t.Errorf("issue-1 = %s; se esperaba el commit de notas.md, %s", got, notes)
	}
	if countCalls(e.sbx.Calls, "AbortMerge") != 1 || written(e, "### ") {
		t.Errorf("llamadas a sbx %q, escrituras %q; se esperaba el merge cancelado y nada comentado", e.sbx.Calls, e.gh.Writes)
	}
}
