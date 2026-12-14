//go:build e2e

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

const (
	// engineGrace es lo que se deja al Engine entre el SIGTERM y el SIGKILL: más que lo que puede
	// tardar en parar una sesión (runGrace de sandbox, 1 min) y en deshacer la vuelta a medias
	// (abandonLimit de factory, 2 min).
	engineGrace = 4 * time.Minute
	// cleanupLimit es el plazo de la limpieza del issue de la prueba.
	cleanupLimit = 3 * time.Minute
)

// TestE2E lleva una vuelta del Engine compilado de verdad, con GitHub, sbx y Claude reales, sobre
// la factoría del fichero SF_E2E_CONFIG. Crea un issue de usar y tirar, [e2e:engine] <RUN> …, con
// una lista de planes que aún no existen, lo pone en Pendiente y lanza
// software-factory --config F --run-once -i N: la vuelta va siempre a Planeando y lanza dos
// sesiones de Claude (decidir-fase y la de Planeando).
//
// Lo que haría la persona lo hace con github-issue.sh y github-kanban.sh y el token de la
// configuración (GH_TOKEN); los commits los lee con git en el clon de la carpeta de trabajo. Al
// acabar, también si falla a medias, deja la tarjeta en Backlog, cierra el issue como not planned y
// borra con git-manager.sh su worktree y su rama issue_N_*, en local y en GitHub. Si se corta sin
// llegar a la limpieza (kill), hay que cerrar a mano como not planned el issue [e2e:engine] que
// quede abierto y borrar su rama con git-manager.sh --repo <carpeta_trabajo>/clon --base <rama>
// remove N. El Engine, al arrancar, solo borra los worktrees de issues cerrados: la rama no.
//
// La carpeta de trabajo, carpeta_trabajo de la configuración, no se borra: quedan para mirarlos
// issues/N/sesiones/, brain/skills y logs/.
//
// Antes de lanzarla: las órdenes del kit en el PATH y agent-sandbox.sh setup hecho, el tablero ya
// existe (el Engine lo ha creado o adoptado), ningún Engine en marcha sobre el repositorio y el
// workflow Auto-add del tablero apagado.
func TestE2E(t *testing.T) {
	path := os.Getenv("SF_E2E_CONFIG")
	if path == "" {
		t.Skip("sin SF_E2E_CONFIG")
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	// Como main: sin las variables heredadas de git, que integraciones/git no admite.
	if _, err := git.ClearInheritedRepo(); err != nil {
		t.Fatal(err)
	}
	ctx := e2eContext(t)
	run := proc.New()
	bin := buildEngine(ctx, t, run)
	k := newKitCLI(run, cfg)

	board := k.board(ctx, t)
	stamp := time.Now().Format("20060102-150405")
	n := k.newIssue(ctx, t, board, "[e2e:engine] "+stamp+" Subtítulo en la página principal",
		"### Descripción\n\nAñade debajo del título de la página principal el subtítulo «Prueba "+stamp+
			"» en gris.\n\n### Planes\n\n- [x] tareas.md")
	t.Logf("carpeta de trabajo, que no se borra: %s", cfg.Dir)
	k.toPending(ctx, t, board, n)

	runEngine(ctx, t, run, bin, path, n)

	shas := checkComments(ctx, t, k, n)
	checkCommits(ctx, t, k, cfg.DevBranch, n, shas)
	checkTelemetry(t, filepath.Join(cfg.Dir, "issues", strconv.Itoa(n), "telemetria.jsonl"))
}

// e2eContext es el contexto del Engine: se cancela con Ctrl-C o SIGTERM, para que el Engine, que
// proc lanza en su propio grupo y no recibe la señal de la terminal, pare limpio; y vence antes que
// el -timeout de go test, que corta sin pasar por t.Cleanup, con margen para la parada del Engine y
// las limpiezas.
func e2eContext(t *testing.T) context.Context {
	t.Helper()
	ctx, stop := signal.NotifyContext(t.Context(), os.Interrupt, syscall.SIGTERM)
	t.Cleanup(stop)
	if deadline, ok := t.Deadline(); ok {
		end := deadline.Add(-engineGrace - cleanupLimit)
		if time.Until(end) <= 0 {
			t.Fatalf("-timeout demasiado corto: hace falta bastante más de %v", engineGrace+cleanupLimit)
		}
		var cancel context.CancelFunc
		ctx, cancel = context.WithDeadline(ctx, end)
		t.Cleanup(cancel)
	}
	return ctx
}

// buildEngine compila el binario del Engine en una carpeta temporal y devuelve su ruta.
func buildEngine(ctx context.Context, t *testing.T, run proc.Runner) string {
	t.Helper()
	goBin, err := run.LookPath("go")
	if err != nil {
		t.Fatal(err)
	}
	bin := filepath.Join(t.TempDir(), "software-factory")
	if _, err := run.Run(ctx, proc.Cmd{Name: goBin, Args: []string{"build", "-o", bin, "."}, Limit: 5 * time.Minute}); err != nil {
		t.Fatalf("compilar el Engine: %v", err)
	}
	return bin
}

// runEngine lanza una vuelta del Engine sobre el issue n y comprueba que sale con 0. Su salida va a
// la de la prueba mientras corre.
func runEngine(ctx context.Context, t *testing.T, run proc.Runner, bin, cfgPath string, n int) {
	t.Helper()
	// El mismo writer en las dos: os/exec lo escribe desde una sola goroutine.
	out := t.Output()
	res, err := run.Run(ctx, proc.Cmd{
		Name:   bin,
		Args:   []string{"--config", cfgPath, "--run-once", "-i", strconv.Itoa(n)},
		Stdout: out,
		Stderr: out,
		Grace:  engineGrace,
	})
	t.Logf("el Engine ha tardado %v", res.Elapsed.Round(time.Second))
	if _, ok := errors.AsType[*proc.ExitError](err); err != nil && !ok {
		t.Fatalf("lanzar el Engine: %v", err)
	}
	if res.ExitCode != 0 {
		t.Fatalf("el Engine sale con %d, quiere 0", res.ExitCode)
	}
}

// checkComments espera a ver los comentarios de la fábrica en el issue n: «### Fase: Planeando» y
// después el informe de vuelta de Planeando. Devuelve los SHA cortos de la línea Commits del
// informe.
func checkComments(ctx context.Context, t *testing.T, k kitCLI, n int) []string {
	t.Helper()
	var me struct{ Login string }
	if err := k.issue(ctx, &me, "whoami"); err != nil {
		t.Fatal(err)
	}
	var phase, report bool
	var shas []string
	eventually(t, "el comentario de fase y el informe de vuelta", func() bool {
		comments, err := k.comments(ctx, n)
		if err != nil {
			t.Fatal(err)
		}
		phase, report, shas = false, false, nil
		for _, c := range comments {
			if !comment.IsFactory(c.Body, c.Author, me.Login) {
				continue
			}
			if p, _, ok := comment.PhaseChangeOf(c.Body); ok && p == "Planeando" {
				phase = true
			}
			if body := comment.Strip(c.Body); phase && strings.HasPrefix(body, "### Informe de vuelta · Planeando\n") {
				report, shas = true, reportSHAs(body)
			}
		}
		return phase && report
	})
	if !phase {
		t.Error("no hay comentario «### Fase: Planeando» de la fábrica")
	}
	if !report {
		t.Error("no hay «### Informe de vuelta · Planeando» de la fábrica después del de fase")
	}
	return shas
}

// shortSHA es un SHA abreviado tal cual, sin comillas invertidas: GitHub solo enlaza así.
var shortSHA = regexp.MustCompile(`^[0-9a-f]{7,40}$`)

// reportSHAs devuelve lo primero de cada línea de la lista «- **Commits**:» del informe body, que
// tiene que ser un SHA: un commit por línea, las siguientes sangradas con dos espacios. Sin
// commits, la lista es «ninguno» y no da nada.
func reportSHAs(body string) []string {
	var shas []string
	in := false
	for l := range strings.Lines(body) {
		rest, ok := strings.CutPrefix(l, "- **Commits**: ")
		switch {
		case ok:
			in = true
		case in && strings.HasPrefix(l, "  "):
			rest = l
		default:
			in = false
			continue
		}
		if f := strings.Fields(rest); len(f) > 0 && f[0] != "ninguno" {
			shas = append(shas, f[0])
		}
	}
	return shas
}

// checkCommits comprueba que la rama issue_N_* de GitHub tiene commits por encima de la rama de
// desarrollo dev y que cada SHA del informe es uno de ellos. Los lee con git en el clon.
func checkCommits(ctx context.Context, t *testing.T, k kitCLI, dev string, n int, shas []string) {
	t.Helper()
	if err := k.clone.Fetch(ctx); err != nil {
		t.Fatal(err)
	}
	branch, err := k.clone.RemoteIssueBranch(ctx, n)
	if err != nil {
		t.Fatal(err)
	}
	if branch == "" {
		t.Fatalf("no hay ninguna rama issue_%d_* en GitHub", n)
	}
	log, err := k.clone.Log(ctx, "refs/remotes/origin/"+dev+"..refs/remotes/origin/"+branch)
	if err != nil {
		t.Fatal(err)
	}
	commits := make([]string, 0, len(log))
	for _, c := range log {
		commits = append(commits, c.SHA)
	}
	t.Logf("commits de %s..%s: %v", dev, branch, commits)
	if len(commits) == 0 {
		t.Errorf("%s no tiene commits por encima de %s", branch, dev)
	}
	if len(shas) == 0 {
		t.Error("el informe de vuelta no lista commits")
	}
	for _, s := range shas {
		if !shortSHA.MatchString(s) {
			t.Errorf("el informe cita %q, quiere un SHA sin comillas invertidas", s)
			continue
		}
		if !slices.ContainsFunc(commits, func(c string) bool { return strings.HasPrefix(c, s) }) {
			t.Errorf("el SHA %s del informe no está en %s", s, branch)
		}
	}
}

// checkTelemetry comprueba el telemetria.jsonl de la vuelta: una línea por sesión, la de
// decidir-fase y la de Planeando, con lo que sale del result.json de agent-sandbox, y las dos de la
// vuelta, iniciada y la final bien, de tipo normal.
func checkTelemetry(t *testing.T, path string) {
	t.Helper()
	lines, err := telemetry.Open(path).Lines()
	if err != nil {
		t.Fatal(err)
	}
	sessions := map[string]int{}
	var turn []string
	for _, l := range lines {
		if l.Session != telemetry.SessionTurn {
			sessions[l.Session]++
			checkSessionLine(t, l)
			continue
		}
		if l.TurnKind != telemetry.KindNormal {
			t.Errorf("línea de vuelta de tipo %q, quiere %s", l.TurnKind, telemetry.KindNormal)
		}
		turn = append(turn, l.Result)
	}
	want := map[string]int{"decidir-fase": 1, "do-factory-fase-planeando": 1}
	if !maps.Equal(sessions, want) {
		t.Errorf("sesiones en la telemetría %v, quiere %v", sessions, want)
	}
	if wantTurn := []string{telemetry.ResultStarted, telemetry.ResultOK}; !slices.Equal(turn, wantTurn) {
		t.Errorf("líneas de vuelta %v, quiere %v", turn, wantTurn)
	}
}

// checkSessionLine comprueba que la línea l de una sesión de agente ha ido bien y trae lo que
// agent-sandbox dice de Claude en su result.json.
func checkSessionLine(t *testing.T, l telemetry.Line) {
	t.Helper()
	if l.Where != telemetry.WhereSandbox || l.RC == nil || *l.RC != 0 || l.Error == nil || *l.Error {
		t.Errorf("la sesión %s no ha ido bien: donde %q, resultado %q", l.Session, l.Where, l.Result)
	}
	var modelOutput int64
	for _, m := range l.Models {
		modelOutput += m.Tokens.Output
	}
	found := map[string]bool{
		"session_id":         l.SessionID != nil,
		"duracion_ms":        l.DurationMs > 0,
		"duracion_claude_ms": l.ClaudeMs != nil,
		"duracion_api_ms":    l.APIMs != nil,
		"turnos":             l.Turns != nil,
		"coste_usd":          l.CostUSD != nil,
		"tokens":             l.Tokens != nil && l.Tokens.Output > 0,
		"modelos":            modelOutput > 0,
	}
	for _, field := range slices.Sorted(maps.Keys(found)) {
		if !found[field] {
			t.Errorf("la línea de telemetría de %s no trae %s", l.Session, field)
		}
	}
}

// eventually repite check cada 2 s, durante 30 s como mucho, hasta que da true: GitHub tarda unos
// segundos en enseñar en sus lecturas lo que se acaba de escribir (ADR-16 de agents_wiki/software-factory/integraciones/github/ADR.md).
func eventually(t *testing.T, what string, check func() bool) {
	t.Helper()
	start := time.Now()
	for !check() {
		if time.Since(start) > 30*time.Second {
			t.Logf("%s: no se ve tras %v", what, time.Since(start).Round(time.Second))
			return
		}
		<-time.After(2 * time.Second)
	}
	t.Logf("%s: se ve tras %v", what, time.Since(start).Round(time.Second))
}

// kitCLI hace en GitHub y en el clon de la factoría lo que haría la persona, con las órdenes del
// kit y el token.
type kitCLI struct {
	run   proc.Runner
	repo  github.Repo
	token secret.Secret
	clone *git.Local // el clon del Engine, en la carpeta de trabajo
	gm    gitmanager.Client
}

func newKitCLI(run proc.Runner, cfg config.Config) kitCLI {
	dir := filepath.Join(cfg.Dir, "clon")
	return kitCLI{
		run:   run,
		repo:  cfg.Repo,
		token: cfg.Token,
		clone: git.NewLocal(run, dir, cfg.Token, git.Author{}),
		gm:    gitmanager.New(run, gitmanager.Config{Repo: dir, Base: cfg.DevBranch, Token: cfg.Token}),
	}
}

// issue lanza github-issue.sh con args y decodifica en out su JSON (nil: no se lee).
func (k kitCLI) issue(ctx context.Context, out any, args ...string) error {
	return k.call(ctx, github.IssueCommand, out, args...)
}

// kanban es issue para github-kanban.sh, con la cuenta dueña del repositorio.
func (k kitCLI) kanban(ctx context.Context, out any, args ...string) error {
	return k.call(ctx, github.KanbanCommand, out, append(args, "--owner", k.repo.Owner)...)
}

// call lanza la orden name sobre el repositorio y con --json. El token va en el entorno: no sale en
// el error.
func (k kitCLI) call(ctx context.Context, name string, out any, args ...string) error {
	res, err := k.run.Run(ctx, proc.Cmd{
		Name: name,
		Args: append(args, "--repo", k.repo.String(), "--json"),
		// Las otras dos se vacían para que lo heredado no cambie el token ni el repositorio.
		Env:   []string{"GH_TOKEN=" + k.token.Reveal(), "GITHUB_TOKEN=", "GH_REPO="},
		Limit: 2 * time.Minute,
	})
	if err != nil {
		return fmt.Errorf("%s %s: %w", name, args[0], err)
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(res.Stdout, out); err != nil {
		return fmt.Errorf("%s %s: entender su JSON: %w", name, args[0], err)
	}
	return nil
}

// board busca el número del tablero: el proyecto abierto de la cuenta dueña que se llama como el
// repositorio. Tiene que haber uno solo.
func (k kitCLI) board(ctx context.Context, t *testing.T) int {
	t.Helper()
	var projects []struct {
		Number int
		Title  string
	}
	if err := k.kanban(ctx, &projects, "list"); err != nil {
		t.Fatal(err)
	}
	var numbers []int
	for _, p := range projects {
		if strings.EqualFold(p.Title, k.repo.Name) {
			numbers = append(numbers, p.Number)
		}
	}
	if len(numbers) != 1 {
		t.Fatalf("hay %d proyectos de %s que se llaman %s, quiere uno: arranca antes el Engine para que lo cree",
			len(numbers), k.repo.Owner, k.repo.Name)
	}
	return numbers[0]
}

// newIssue crea el issue title con el cuerpo body y deja preparada su limpieza: la tarjeta en
// Backlog, el issue cerrado como not planned y su worktree y su rama issue_N_* borrados. Si nada más
// crearlo ya tiene tarjeta, la ha puesto un Engine en marcha o el workflow Auto-add, y la prueba
// para.
func (k kitCLI) newIssue(ctx context.Context, t *testing.T, board int, title, body string) int {
	t.Helper()
	var created struct{ Number int }
	if err := k.issue(ctx, &created, "create", "--title", title, "--body", body); err != nil {
		t.Fatal(err)
	}
	n := created.Number
	if n <= 0 {
		t.Fatal("github-issue.sh create no da el número del issue")
	}
	t.Logf("creado el issue %d: %s", n, title)
	t.Cleanup(func() {
		// ctx ya está cancelado cuando corre la limpieza.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), cleanupLimit)
		defer cancel()
		if err := k.move(ctx, board, n, "Backlog"); err != nil {
			t.Errorf("dejar en Backlog la tarjeta del issue %d: %v", n, err)
		}
		if err := k.issue(ctx, nil, "close", strconv.Itoa(n), "--reason", "not_planned"); err != nil {
			t.Errorf("cerrar el issue %d: %v", n, err)
		}
		k.removeBranch(ctx, t, n)
	})
	if cols := k.columns(ctx, t, board, n); len(cols) > 0 {
		t.Fatalf("el issue %d ya tiene tarjeta (%v): hay un Engine en marcha o el workflow Auto-add del tablero está activo", n, cols)
	}
	return n
}

// removeBranch borra con git-manager.sh el worktree y la rama del issue n, en local y en GitHub. Con
// la prueba a medias puede no haber clon, worktree ni rama, y un worktree con cambios o con un merge
// a medias se limpia antes.
func (k kitCLI) removeBranch(ctx context.Context, t *testing.T, n int) {
	t.Helper()
	if _, err := os.Stat(filepath.Join(k.clone.Dir(), ".git")); errors.Is(err, fs.ErrNotExist) {
		t.Logf("no hay clon en %s: no hay worktree ni rama que borrar", k.clone.Dir())
		return
	}
	worktree, err := k.worktree(ctx, n)
	if err != nil {
		t.Errorf("leer los worktrees: %v", err)
	}
	if worktree.Dir != "" {
		t.Logf("worktree del issue %d: %s", n, worktree.Dir)
	}
	removed, err := k.gm.Remove(ctx, n, false)
	if _, dirty := errors.AsType[*gitmanager.DirtyError](err); dirty && worktree.Dir != "" {
		t.Logf("se descarta lo que hay sin commitear en el worktree: %v", err)
		local := git.NewLocal(k.run, worktree.Dir, k.token, git.Author{})
		if err := local.Switch(ctx, worktree.Branch); err != nil {
			t.Errorf("limpiar el worktree %s: %v", worktree.Dir, err)
		}
		removed, err = k.gm.Remove(ctx, n, false)
	}
	switch {
	case errors.Is(err, gitmanager.ErrNotFound):
		t.Logf("sin worktree ni rama que borrar: %v", err)
	case err != nil:
		t.Errorf("borrar la rama del issue %d: %v", n, err)
	default:
		t.Logf("borrada la rama %s, que estaba en %s", removed.Rama, removed.SHA)
	}
	// Lo que quede en GitHub hay que borrarlo a mano.
	if err := k.clone.Fetch(ctx); err != nil {
		t.Errorf("comprobar que no queda la rama del issue %d: %v", n, err)
		return
	}
	if branch, err := k.clone.RemoteIssueBranch(ctx, n); branch != "" || err != nil {
		t.Errorf("queda en GitHub la rama del issue %d, hay que borrarla a mano: %s %v", n, branch, err)
	}
}

// worktree es el worktree del issue n, clon-wt-issue_N_slug, o el vacío si no tiene.
func (k kitCLI) worktree(ctx context.Context, n int) (git.Worktree, error) {
	all, err := k.clone.Worktrees(ctx)
	if err != nil {
		return git.Worktree{}, err
	}
	prefix := filepath.Base(k.clone.Dir()) + "-wt-issue_" + strconv.Itoa(n) + "_"
	for _, w := range all {
		if strings.HasPrefix(filepath.Base(w.Dir), prefix) {
			return w, nil
		}
	}
	return git.Worktree{}, nil
}

// toPending pone la tarjeta del issue n en Pendiente y espera a que GitHub la enseñe allí, para que
// el Engine no la lea aún sin columna.
func (k kitCLI) toPending(ctx context.Context, t *testing.T, board, n int) {
	t.Helper()
	if err := k.move(ctx, board, n, "Pendiente"); err != nil {
		t.Fatal(err)
	}
	var cols []string
	eventually(t, "la tarjeta en Pendiente", func() bool {
		cols = k.columns(ctx, t, board, n)
		return slices.Equal(cols, []string{"Pendiente"})
	})
	if !slices.Equal(cols, []string{"Pendiente"}) {
		t.Fatalf("la tarjeta del issue %d está en %v, quiere Pendiente", n, cols)
	}
}

// move pone la tarjeta del issue n en la columna column del tablero board, añadiéndola si no está.
func (k kitCLI) move(ctx context.Context, board, n int, column string) error {
	return k.kanban(ctx, nil, "move", strconv.Itoa(n), "--column", column, "--project", strconv.Itoa(board))
}

// columns da la columna de la tarjeta del issue n en el tablero board ("" si no tiene columna), o
// nada si no tiene tarjeta.
func (k kitCLI) columns(ctx context.Context, t *testing.T, board, n int) []string {
	t.Helper()
	var cards []struct {
		Number int
		Column string
	}
	if err := k.kanban(ctx, &cards, "items", "--project", strconv.Itoa(board)); err != nil {
		t.Fatal(err)
	}
	var cols []string
	for _, c := range cards {
		if c.Number == n {
			cols = append(cols, c.Column)
		}
	}
	return cols
}

// kitComment es un comentario de un issue, con su autor.
type kitComment struct{ Author, Body string }

// comments da todos los comentarios del issue n.
func (k kitCLI) comments(ctx context.Context, n int) ([]kitComment, error) {
	var out struct{ Comments []kitComment }
	if err := k.issue(ctx, &out, "view", strconv.Itoa(n), "--comments"); err != nil {
		return nil, err
	}
	return out.Comments, nil
}
