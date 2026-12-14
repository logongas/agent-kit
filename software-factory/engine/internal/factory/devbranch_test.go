package factory

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// mergeOutput es cómo acaba una sesión de fusionar que va bien con el resultado result, resuelto o
// cancelado.
func mergeOutput(result string) sandboxes.RunResult {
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

// devEnv prepara una vuelta normal del issue 1, con --run-once, con issue_1_un_issue en GitHub, con un commit
// propio, y la rama de desarrollo después con otro commit, que choca con él en README.md si clash.
// Devuelve el commit de issue_1_un_issue y el de la rama de desarrollo.
func devEnv(t *testing.T, clash bool) (e *startEnv, f *factory, n int, issue, dev string) {
	t.Helper()
	return devEnvWith(t, Options{RunOnce: true}, clash)
}

// devEnvWith es devEnv con las opciones opts.
func devEnvWith(t *testing.T, opts Options, clash bool) (e *startEnv, f *factory, n int, issue, dev string) {
	t.Helper()
	e, f, n = workEnv(t, opts)
	issue = e.pushOn(t, e.cfg.DevBranch, issueBranch(n), "en el issue", map[string]string{"README.md": "hola desde el issue\n"})
	file := "otro.md"
	if clash {
		file = "README.md"
	}
	dev = e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "en desarrollo", map[string]string{file: "hola desde desarrollo\n"})
	return e, f, n, issue, dev
}

// requireNoMerge falla si el worktree del issue n se ha quedado con un merge a medias, y
// requireCleanOnDev si el clon no está como debe.
func requireNoMerge(t *testing.T, e *startEnv, n int) {
	t.Helper()
	requireCleanOnDev(t, e.testEnv)
	if _, err := fakes.RunGit(t.Context(), e.worktree(n), "rev-parse", "-q", "--verify", "MERGE_HEAD"); err == nil {
		t.Error("queda un merge a medias en el worktree del issue")
	}
}

// hostMerge es el mensaje del merge de la rama de desarrollo en la del issue 1.
const hostMerge = "Merge remote-tracking branch 'origin/develop' into issue_1_un_issue"

// requireContains falla si el commit sha no está dentro de issue_n_* en origin.
func requireContains(t *testing.T, e *startEnv, n int, sha string) {
	t.Helper()
	if _, err := fakes.RunGit(t.Context(), e.origin, "merge-base", "--is-ancestor", sha, issueBranch(n)); err != nil {
		t.Errorf("issue_%d_* no contiene %s: %v", n, sha, err)
	}
}

func TestBringDevBranchOnTheHost(t *testing.T) {
	e, f, n, issue, dev := devEnv(t, false)
	var start string
	e.agents.Agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
		start, _ = fakes.RunGit(ctx, dir, "rev-parse", "HEAD")
	}, nil)
	runOnce(t, e, f, nil)

	requireContains(t, e, n, dev)
	requireContains(t, e, n, issue)
	merge := setupGit(t, e.origin, "log", "-1", "--merges", "--format=%H %an <%ae>|%s", issueBranch(n))
	sha, rest, _ := strings.Cut(merge, " ")
	if want := "Fábrica de pruebas <fabrica@example.com>|" + hostMerge; rest != want {
		t.Errorf("merge en la rama del issue = %q; se esperaba %q", rest, want)
	}
	if start != sha {
		t.Errorf("decidir-fase ha empezado en %s; se esperaba el merge, %s", start, sha)
	}
	if _, ok := inputs(t, e, n)[agent.Merge]; ok || countCalls(e.agents.Calls, "Run") != 2 {
		t.Errorf("llamadas al doble = %q; se esperaba el merge sin fusionar", e.agents.Calls)
	}
	want := slices.Concat(
		[]string{"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue_1_un_issue"},
		workWrites(n)[:3], []string{"push issue_1_un_issue"}, workWrites(n)[3:],
		[]string{"label #1 -" + issues.WorkingLabel},
	)
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireNoMerge(t, e, n)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// staleTracking pierde la respuesta del primer update de git-manager, que sube el merge, y deja la
// ref de seguimiento origin/<rama> del clon sin mover, como cuando la respuesta se pierde de verdad.
type staleTracking struct {
	proc.Runner
	t      *testing.T
	clone  string
	branch string
	pushes *int
}

func (r staleTracking) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if !gitManagerDoes(c, "update") || *r.pushes > 0 {
		return r.Runner.Run(ctx, c)
	}
	*r.pushes++
	tracking := "refs/remotes/origin/" + r.branch
	old, err := fakes.RunGit(ctx, r.clone, "rev-parse", tracking)
	if err != nil {
		r.t.Fatal(err)
	}
	if _, err := r.Runner.Run(ctx, c); err != nil {
		r.t.Fatal(err)
	}
	if _, err := fakes.RunGit(ctx, r.clone, "update-ref", tracking, old); err != nil {
		r.t.Fatal(err)
	}
	return lostAnswer(c)
}

// Si se pierde la respuesta del push del merge, decidir-fase parte igual del merge subido, no del
// origin/<rama> viejo del clon.
func TestBringDevBranchOnTheHostWithTheAnswerLost(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, f, n, _, _ := devEnvWith(t, Options{}, false)
		pushes := 0
		e.run.hook(func(r proc.Runner) proc.Runner {
			return staleTracking{Runner: r, t: t, clone: e.clone, branch: issueBranch(n), pushes: &pushes}
		})
		var start string
		e.agents.Agent = phaseAgents(t, func(ctx context.Context, t *testing.T, dir string) {
			start, _ = fakes.RunGit(ctx, dir, "rev-parse", "HEAD")
		}, nil)
		if worked, err := f.turn(t.Context()); !worked || err != nil {
			t.Fatalf("turn = %v, %v", worked, err)
		}
		merge := setupGit(t, e.origin, "log", "-1", "--merges", "--format=%H", issueBranch(n))
		if start != merge {
			t.Errorf("decidir-fase ha empezado en %s; se esperaba el merge subido, %s", start, merge)
		}
		requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	})
}

// Con la rama de desarrollo ya dentro de issue_N_* no se fusiona nada.
func TestBringDevBranchAlreadyInside(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.pushOn(t, e.cfg.DevBranch, issueBranch(n), "en el issue", map[string]string{"plan.md": "plan\n"})
	e.workingAgents(t)
	runOnce(t, e, f, nil)
	if merges := setupGit(t, e.origin, "log", "--merges", "--format=%H", issueBranch(n)); merges != "" || countCalls(e.agents.Calls, "Run") != 2 {
		t.Errorf("merges en la rama del issue: %q; llamadas al doble %q", merges, e.agents.Calls)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

func TestBringDevBranchOnTheHostWithThePushRejected(t *testing.T) {
	t.Run("alguien ha subido a la rama del issue", func(t *testing.T) {
		e, f, n, issue, _ := devEnv(t, false)
		other := e.pushOn(t, issueBranch(n), "otro-clon", "de otro clon", map[string]string{"otro-mas.md": "x\n"})
		// Justo entre que git mira origin y sube, otro clon sube a la rama del issue.
		writeHook(t, filepath.Join(e.clone, ".git", "hooks", "pre-push"),
			"git --git-dir='"+e.origin+"' update-ref refs/heads/"+issueBranch(n)+" "+other+" "+issue+"\n")
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado")
		if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != other {
			t.Errorf("la rama del issue = %s; se esperaba lo que ha subido el otro, %s", got, other)
		}
		requireNoMerge(t, e, n)
		if runs := countCalls(e.agents.Calls, "Run"); runs != 0 {
			t.Errorf("%d Run; con el push rechazado la vuelta acaba", runs)
		}
	})
	t.Run("un hook lo rehúsa", func(t *testing.T) {
		e, f, n, issue, _ := devEnv(t, false)
		e.refusePushes(t, "rama protegida por la prueba")
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado por GitHub: remote: rama protegida por la prueba")
		if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != issue {
			t.Errorf("la rama del issue = %s; se esperaba sin tocar, %s", got, issue)
		}
		requireNoMerge(t, e, n)
	})
}

// Un merge de la rama de desarrollo que falla sin conflictos (aquí, un hook del clon) es un fallo de
// la vuelta: no sube a Run, no sube nada y no deja el merge a medias.
func TestBringDevBranchWhenTheHostMergeFails(t *testing.T) {
	e, f, n, issue, _ := devEnv(t, false)
	writeHook(t, filepath.Join(e.clone, ".git", "hooks", "pre-merge-commit"), "exit 1\n")
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "git-manager update 1: ")
	requireNoMerge(t, e, n)
	if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != issue {
		t.Errorf("la rama del issue = %s; se esperaba sin tocar, %s", got, issue)
	}
}

// resolveMerge hace como fusionar, en el worktree dir, que resuelve README.md, sin hacer el commit.
func resolveMerge(_ context.Context, t *testing.T, dir string) {
	if err := os.WriteFile(filepath.Join(dir, "README.md"), []byte("hola desde los dos\n"), 0o600); err != nil {
		t.Fatal(err)
	}
}

// writeNotes hace como fusionar, en el worktree dir, que no resuelve el conflicto y deja notas.md.
func writeNotes(_ context.Context, t *testing.T, dir string) {
	name := filepath.Join(dir, testFolder, "notas.md")
	if err := os.MkdirAll(filepath.Dir(name), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(name, []byte("no me sale\n"), 0o600); err != nil {
		t.Fatal(err)
	}
}

// requireNotesCommit falla si encima de issue, en la rama del issue n en origin, no hay un solo
// commit, el de las notas de fusionar. Devuelve su SHA.
func requireNotesCommit(t *testing.T, e *startEnv, n int, issue string) string {
	t.Helper()
	got := setupGit(t, e.origin, "log", "-1", "--format=%P|%s", issueBranch(n))
	if want := issue + "|[Fusionando] conflicto sin resolver: README.md"; got != want {
		t.Errorf("último commit de la rama del issue = %q; se esperaba el de las notas, %q", got, want)
	}
	if files := setupGit(t, e.origin, "diff", "--name-only", issue, issueBranch(n)); files != testFolder+"/notas.md" {
		t.Errorf("el commit de las notas lleva %q", files)
	}
	return setupGit(t, e.origin, "rev-parse", issueBranch(n))
}

func TestBringDevBranchResolvedByFusionar(t *testing.T) {
	e, f, n, _, dev := devEnv(t, true)
	var start string
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput(mergeResolved), resolveMerge),
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), func(ctx context.Context, _ *testing.T, dir string) {
			start, _ = fakes.RunGit(ctx, dir, "rev-parse", "HEAD")
		}),
		agent.Phase: agentDoing(t, fakes.ClaudeOutput(phaseReport), nil),
	})
	runOnce(t, e, f, nil)

	requireContains(t, e, n, dev)
	merged := setupGit(t, e.origin, "log", "-1", "--merges", "--format=%H", issueBranch(n))
	if start != merged {
		t.Errorf("decidir-fase ha empezado en %s; se esperaba el merge de fusionar, %s", start, merged)
	}
	if in := inputs(t, e, n)[agent.Merge]; in.Dev == nil || in.Dev.Commit != dev {
		t.Errorf("desarrollo en la entrada de fusionar = %+v; se esperaba el commit %s", in.Dev, dev)
	}
	want := slices.Concat(
		[]string{"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue_1_un_issue", "comment #1: ### Informe de vuelta · Fusionando"},
		workWrites(n)[:3], []string{"push issue_1_un_issue"}, workWrites(n)[3:],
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
	if want := "- **Commits**: " + merged[:7] + " " + hostMerge; !strings.HasSuffix(report, "\n"+want) {
		t.Errorf("el informe de Fusionando no acaba en %q:\n%s", want, report)
	}
	requireNoMerge(t, e, n)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// fusionar solo puede editar ficheros: si hace commits o cancela el merge, la sesión se descarta
// entera, sin informe ni ronda, y es un fallo «historia reescrita».
func TestBringDevBranchWithFusionarMovingTheHistory(t *testing.T) {
	abort := func(ctx context.Context, t *testing.T, dir string) {
		if _, err := fakes.RunGit(ctx, dir, "merge", "--abort"); err != nil {
			t.Fatal(err)
		}
	}
	for _, tc := range []struct {
		name string
		work func(ctx context.Context, t *testing.T, dir string)
	}{
		{"cancela el merge", abort},
		{"cancela el merge y hace un commit", func(ctx context.Context, t *testing.T, dir string) {
			abort(ctx, t, dir)
			fakes.AgentCommit(ctx, t, dir, "[Fusionando] notas", testFolder+"/notas.md")
		}},
		{"cierra el merge con un commit", func(ctx context.Context, t *testing.T, dir string) {
			resolveMerge(ctx, t, dir)
			for _, args := range [][]string{{"add", "-A"}, {"commit", "-q", "--no-edit"}} {
				if _, err := fakes.RunGit(ctx, dir, args...); err != nil {
					t.Fatal(err)
				}
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, issue, _ := devEnv(t, true)
			e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.Merge: agentDoing(t, mergeOutput("cancelado"), tc.work)})
			runOnce(t, e, f, nil)
			requireTurnEnd(t, e, n, telemetry.ResultFailed, "historia reescrita")
			if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != issue {
				t.Errorf("la rama del issue = %s; se esperaba sin tocar, %s", got, issue)
			}
			requireWorktreeAt(t, e, n, issue)
			if written(e, "### ") {
				t.Errorf("escrituras = %q; no se esperaba ningún comentario", e.gh.Writes)
			}
		})
	}
}

// Con la cuota agotada en fusionar, el merge se cancela y notas.md se sube, sin informe ni ronda: la
// vuelta acaba con cuota.
func TestBringDevBranchWithTheQuotaExhausted(t *testing.T) {
	e, f, n, issue, _ := devEnv(t, true)
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.Merge: agentDoing(t, fakes.Quota(), writeNotes)})
	runOnce(t, e, f, infra.ErrQuota)
	requireNotesCommit(t, e, n, issue)
	requireNoMerge(t, e, n)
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
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge:       agentDoing(t, mergeOutput(mergeResolved), resolveMerge),
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
		agent.Phase:       agentDoing(t, fakes.ClaudeOutput(phaseReport), nil),
	})
	runOnce(t, e, f, nil)
	requireContains(t, e, n, dev)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// Lo que fusionar deja sin commit entra en el commit del merge: no hay commits de restos ni vacíos.
func TestBringDevBranchCommitsWhatFusionarLeaves(t *testing.T) {
	for _, tc := range []struct {
		name  string
		leave bool
		files string // lo que cambia el merge respecto de la rama de desarrollo
	}{
		{"sin más cambios", false, "README.md"},
		{"con otros cambios sin commit", true, "README.md\nsuelto.txt"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _, dev := devEnv(t, true)
			e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
				agent.Merge: agentDoing(t, mergeOutput(mergeResolved), func(ctx context.Context, t *testing.T, dir string) {
					if tc.leave {
						leaveChanges(t, dir)
					}
					resolveMerge(ctx, t, dir)
				}),
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
				agent.Phase:       agentDoing(t, fakes.ClaudeOutput(phaseReport), nil),
			})
			runOnce(t, e, f, nil)
			want := []string{"[Implementando] sin commits", hostMerge, "en el issue"}
			if got := issueSubjects(t, e, n); !slices.Equal(got, want) {
				t.Errorf("commits de la rama del issue = %q; se esperaban %q", got, want)
			}
			if got := setupGit(t, e.origin, "diff", "--name-only", dev, issueBranch(n)); got != tc.files {
				t.Errorf("la rama del issue cambia %q; se esperaba %q", got, tc.files)
			}
			requireNoMerge(t, e, n)
		})
	}
}

func TestBringDevBranchCancelledByFusionar(t *testing.T) {
	e, f, n, issue, dev := devEnv(t, true)
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.Merge: agentDoing(t, mergeOutput("cancelado"), writeNotes)})
	runOnce(t, e, f, nil)

	want := []string{
		"status #1 Todo", "label #1 +" + issues.WorkingLabel, "push issue_1_un_issue",
		"comment #1: ### Informe de vuelta · Fusionando", "comment #1: ### Conflicto: falta tu ayuda",
		"column #1 Humano", "status #1 In review", "label #1 -" + issues.WorkingLabel,
	}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	notes := requireNotesCommit(t, e, n, issue)
	if report := e.gh.Issues[n-1].Comments[0].Body; !strings.Contains(report, "conflicto sin resolver: README.md") {
		t.Errorf("informe de Fusionando:\n%s", report)
	}
	requireConflictRound(t, e, n, notes, dev, nil)
	requireNoMerge(t, e, n)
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

// requireNotPushed falla si la vuelta ha subido algo a la rama del issue n, que estaba en sha.
func requireNotPushed(t *testing.T, e *startEnv, n int, sha string) {
	t.Helper()
	if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != sha {
		t.Errorf("la rama del issue = %s; se esperaba sin tocar, %s", got, sha)
	}
	if written(e, "push issue_1_un_issue") {
		t.Errorf("escrituras = %q; no se esperaba ningún push", e.gh.Writes)
	}
}

// Vale lo que dice git: con bloques de conflicto el merge se cancela, aunque fusionar diga que lo ha
// resuelto, y no sube nada con marcas. Lo que deja fuera de la carpeta del issue se tira, y lo de
// dentro (notas.md) se sube. La ronda lista los ficheros que chocan.
func TestBringDevBranchWithConflictBlocks(t *testing.T) {
	outside := func(_ context.Context, t *testing.T, dir string) {
		if err := os.WriteFile(filepath.Join(dir, "notas.md"), []byte("no me sale\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for _, tc := range []struct {
		name  string
		work  func(ctx context.Context, t *testing.T, dir string)
		notes bool
	}{
		{"sin notas en la carpeta del issue", outside, false},
		{"con notas.md", writeNotes, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, issue, dev := devEnv(t, true)
			e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.Merge: agentDoing(t, mergeOutput(mergeResolved), tc.work)})
			runOnce(t, e, f, nil)

			head := issue
			if tc.notes {
				head = requireNotesCommit(t, e, n, issue)
			} else {
				requireNotPushed(t, e, n, issue)
			}
			if markers, err := fakes.RunGit(t.Context(), e.origin, "grep", "-l", "<<<<<<<", issueBranch(n)); err == nil {
				t.Errorf("la rama del issue lleva marcas de conflicto: %s", markers)
			}
			if report := e.gh.Issues[n-1].Comments[0].Body; !strings.Contains(report, "(quedan bloques de conflicto en README.md)") {
				t.Errorf("informe de Fusionando:\n%s", report)
			}
			if logs := e.logs.String(); !strings.Contains(logs, "fusionar dice que lo ha resuelto y el merge no se puede cerrar") {
				t.Errorf("el log no apunta que fusionar decía otra cosa:\n%s", logs)
			}
			requireConflictRound(t, e, n, head, dev, []string{"README.md"})
			requireWorktreeAt(t, e, n, head)
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		})
	}
}

// fusionar puede traer los cambios de la persona en do-software-factory-build desde la rama de
// desarrollo, pero no cambiarlo por su cuenta: si lo hace, se tira todo y la ronda lista los ficheros
// en conflicto.
func TestBringDevBranchAndDoProyecto(t *testing.T) {
	skill := ".claude/skills/do-software-factory-build/SKILL.md"
	for _, tc := range []struct {
		name string
		own  bool
	}{
		{"traído de la rama de desarrollo", false},
		{"cambiado por fusionar", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, issue, _ := devEnv(t, true)
			dev := e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "skill", map[string]string{skill: "---\nname: do-software-factory-build\n---\nnuevo\n"})
			e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
				agent.Merge: agentDoing(t, mergeOutput(mergeResolved), func(ctx context.Context, t *testing.T, dir string) {
					resolveMerge(ctx, t, dir)
					writeNotes(ctx, t, dir)
					if tc.own {
						if err := os.WriteFile(filepath.Join(dir, projectScript), []byte("#!/bin/sh\nexit 0\n"), 0o600); err != nil {
							t.Fatal(err)
						}
					}
				}),
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), nil),
				agent.Phase:       agentDoing(t, fakes.ClaudeOutput(phaseReport), nil),
			})
			runOnce(t, e, f, nil)
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			if !tc.own {
				requireContains(t, e, n, dev)
				return
			}
			if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != issue {
				t.Errorf("la rama del issue = %s; se esperaba sin tocar, %s", got, issue)
			}
			if report := e.gh.Issues[n-1].Comments[0].Body; !strings.Contains(report, "ficheros prohibidos: "+projectScript) {
				t.Errorf("informe de Fusionando:\n%s", report)
			}
			requireConflictRound(t, e, n, issue, dev, []string{"README.md"})
			requireWorktreeAt(t, e, n, issue)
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
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.Merge: agentDoing(t, mergeOutput("cancelado"), writeNotes),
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

// Si fusionar pasa del límite, el merge a medias se cancela y notas.md se sube sin informe ni ronda:
// la vuelta acaba con el fallo.
func TestBringDevBranchWhenFusionarTimesOut(t *testing.T) {
	e, f, n, issue, _ := devEnv(t, true)
	e.agents.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.Merge: agentDoing(t, fakes.TimedOut(), writeNotes)})
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, resultTimeout)
	requireNotesCommit(t, e, n, issue)
	requireNoMerge(t, e, n)
	if written(e, "### ") {
		t.Errorf("escrituras %q; no se esperaba nada comentado", e.gh.Writes)
	}
}
