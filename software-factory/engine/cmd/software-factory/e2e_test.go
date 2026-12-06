//go:build e2e

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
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

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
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
// Lo que haría la persona lo hace con gh y la cuenta del token (GH_TOKEN). Al acabar, también si
// falla a medias, deja la tarjeta en Backlog, cierra el issue como not planned y borra su rama
// issue-N. El sandbox del issue lo borra la limpieza del Engine la próxima vez que arranque. Si se
// corta sin llegar a la limpieza (kill), hay que cerrar a mano como not planned el issue
// [e2e:engine] que quede abierto y borrar su rama issue-N.
//
// Antes de lanzarla: el tablero ya existe (el Engine lo ha creado o adoptado), ningún Engine en
// marcha sobre el repositorio y el workflow Auto-add del tablero apagado.
func TestE2E(t *testing.T) {
	path := os.Getenv("SF_E2E_CONFIG")
	if path == "" {
		t.Skip("sin SF_E2E_CONFIG")
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	ctx := e2eContext(t)
	run := proc.New()
	bin := buildEngine(ctx, t, run)
	g := ghCLI{run: run, repo: cfg.Repo, token: cfg.Token}

	b := g.board(ctx, t)
	stamp := time.Now().Format("20060102-150405")
	n := g.newIssue(ctx, t, b, "[e2e:engine] "+stamp+" Subtítulo en la página principal",
		"### Descripción\n\nAñade debajo del título de la página principal el subtítulo «Prueba "+stamp+
			"» en gris.\n\n### Planes\n\n- [x] tareas.md")
	g.toPending(ctx, t, b, n)

	runEngine(ctx, t, run, bin, path, n)

	shas := checkComments(ctx, t, g, n)
	checkCommits(ctx, t, g, cfg.DevBranch, n, shas)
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
func checkComments(ctx context.Context, t *testing.T, g ghCLI, n int) []string {
	t.Helper()
	out, err := g.gh(ctx, "api", "user", "--jq", ".login")
	if err != nil {
		t.Fatal(err)
	}
	account := strings.TrimSpace(string(out))
	var phase, report bool
	var shas []string
	eventually(t, "el comentario de fase y el informe de vuelta", func() bool {
		comments, err := g.comments(ctx, n)
		if err != nil {
			t.Fatal(err)
		}
		phase, report, shas = false, false, nil
		for _, c := range comments {
			if !comment.IsFactory(c.Body, c.User, account) {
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

// checkCommits comprueba que issue-N tiene commits por encima de la rama de desarrollo dev y que
// cada SHA del informe es uno de ellos.
func checkCommits(ctx context.Context, t *testing.T, g ghCLI, dev string, n int, shas []string) {
	t.Helper()
	out, err := g.gh(ctx, "api", fmt.Sprintf("repos/%s/compare/%s...issue-%d", g.repo, dev, n),
		"--jq", "[.commits[].sha]")
	if err != nil {
		t.Fatal(err)
	}
	var commits []string
	if err := json.Unmarshal(out, &commits); err != nil {
		t.Fatal(err)
	}
	t.Logf("commits de %s..issue-%d: %v", dev, n, commits)
	if len(commits) == 0 {
		t.Errorf("issue-%d no tiene commits por encima de %s", n, dev)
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
			t.Errorf("el SHA %s del informe no está en issue-%d", s, n)
		}
	}
}

// checkTelemetry comprueba el telemetria.jsonl de la vuelta: una línea por sesión, la de
// decidir-fase y la de Planeando, y las dos de la vuelta, iniciada y la final bien, de tipo normal.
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

// ghCLI hace en GitHub lo que haría la persona, con gh y la cuenta del token.
type ghCLI struct {
	run   proc.Runner
	repo  github.Repo
	token secret.Secret
}

// gh lanza gh con args y devuelve su salida. El token va en el entorno: no sale en el error.
func (g ghCLI) gh(ctx context.Context, args ...string) ([]byte, error) {
	res, err := g.run.Run(ctx, proc.Cmd{
		Name:  "gh",
		Args:  args,
		Env:   []string{"GH_TOKEN=" + g.token.Reveal()},
		Limit: 2 * time.Minute,
	})
	if err != nil {
		return nil, fmt.Errorf("gh %s: %w", strings.Join(args[:min(2, len(args))], " "), err)
	}
	return res.Stdout, nil
}

// ghBoard es el tablero de la factoría: el número, el id del proyecto, el del campo Status y el de
// la opción de cada columna.
type ghBoard struct {
	number          int
	id, statusField string
	options         map[string]string
}

// board busca el tablero como el Engine: el proyecto de la cuenta dueña que se llama como el
// repositorio. Tiene que haber uno solo.
func (g ghCLI) board(ctx context.Context, t *testing.T) ghBoard {
	t.Helper()
	out, err := g.gh(ctx, "project", "list", "--owner", g.repo.Owner, "--limit", "1000", "--format", "json")
	if err != nil {
		t.Fatal(err)
	}
	var list struct {
		Projects []struct {
			Number    int
			ID, Title string
		}
	}
	if err := json.Unmarshal(out, &list); err != nil {
		t.Fatal(err)
	}
	var b ghBoard
	found := 0
	for _, p := range list.Projects {
		if p.Title == g.repo.Name {
			b.number, b.id = p.Number, p.ID
			found++
		}
	}
	if found != 1 {
		t.Fatalf("hay %d proyectos de %s que se llaman %s, quiere uno: arranca antes el Engine para que lo cree", found, g.repo.Owner, g.repo.Name)
	}
	out, err = g.gh(ctx, "project", "field-list", strconv.Itoa(b.number), "--owner", g.repo.Owner, "--format", "json")
	if err != nil {
		t.Fatal(err)
	}
	var fields struct {
		Fields []struct {
			ID, Name string
			Options  []struct{ ID, Name string }
		}
	}
	if err := json.Unmarshal(out, &fields); err != nil {
		t.Fatal(err)
	}
	for _, f := range fields.Fields {
		if f.Name == "Status" {
			b.statusField, b.options = f.ID, map[string]string{}
			for _, o := range f.Options {
				b.options[o.Name] = o.ID
			}
		}
	}
	return b
}

// newIssue crea el issue title con el cuerpo body y deja preparada su limpieza: la tarjeta en
// Backlog, el issue cerrado como not planned y su rama issue-N borrada. Si nada más crearlo ya
// tiene tarjeta, la ha puesto un Engine en marcha o el workflow Auto-add, y la prueba para.
func (g ghCLI) newIssue(ctx context.Context, t *testing.T, b ghBoard, title, body string) int {
	t.Helper()
	out, err := g.gh(ctx, "issue", "create", "-R", g.repo.String(), "--title", title, "--body", body)
	if err != nil {
		t.Fatal(err)
	}
	url := strings.TrimSpace(string(out))
	n, err := strconv.Atoi(url[strings.LastIndex(url, "/")+1:])
	if err != nil {
		t.Fatalf("número del issue en %q: %v", url, err)
	}
	t.Logf("creado el issue %d: %s", n, title)
	t.Cleanup(func() {
		// ctx ya está cancelado cuando corre la limpieza.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), cleanupLimit)
		defer cancel()
		if err := g.move(ctx, b, n, "Backlog"); err != nil {
			t.Errorf("dejar en Backlog la tarjeta del issue %d: %v", n, err)
		}
		if _, err := g.gh(ctx, "issue", "close", strconv.Itoa(n), "-R", g.repo.String(), "--reason", "not planned"); err != nil {
			t.Errorf("cerrar el issue %d: %v", n, err)
		}
		g.deleteBranch(ctx, t, n)
	})
	if cols := g.columns(ctx, t, n); len(cols) > 0 {
		t.Fatalf("el issue %d ya tiene tarjeta (%v): hay un Engine en marcha o el workflow Auto-add del tablero está activo", n, cols)
	}
	return n
}

// deleteBranch borra la rama issue-N del issue n, si existe.
func (g ghCLI) deleteBranch(ctx context.Context, t *testing.T, n int) {
	t.Helper()
	branch := fmt.Sprintf("issue-%d", n)
	out, err := g.gh(ctx, "api", fmt.Sprintf("repos/%s/branches", g.repo), "--paginate", "--jq", ".[].name")
	if err != nil {
		t.Errorf("leer las ramas: %v", err)
		return
	}
	if !slices.Contains(strings.Fields(string(out)), branch) {
		return
	}
	if _, err := g.gh(ctx, "api", "-X", "DELETE", fmt.Sprintf("repos/%s/git/refs/heads/%s", g.repo, branch)); err != nil {
		t.Errorf("borrar la rama %s: %v", branch, err)
	}
}

// toPending pone la tarjeta del issue n en Pendiente y espera a que GitHub la enseñe allí, para que
// el Engine no la lea aún sin columna.
func (g ghCLI) toPending(ctx context.Context, t *testing.T, b ghBoard, n int) {
	t.Helper()
	if err := g.move(ctx, b, n, "Pendiente"); err != nil {
		t.Fatal(err)
	}
	var cols []string
	eventually(t, "la tarjeta en Pendiente", func() bool {
		cols = g.columns(ctx, t, n)
		return slices.Equal(cols, []string{"Pendiente"})
	})
	if !slices.Equal(cols, []string{"Pendiente"}) {
		t.Fatalf("la tarjeta del issue %d está en %v, quiere Pendiente", n, cols)
	}
}

// move pone la tarjeta del issue n en la columna column del tablero b. Añadirla otra vez da la
// tarjeta que ya tenía.
func (g ghCLI) move(ctx context.Context, b ghBoard, n int, column string) error {
	option, ok := b.options[column]
	if !ok {
		return fmt.Errorf("el tablero no tiene la columna %s", column)
	}
	out, err := g.gh(ctx, "project", "item-add", strconv.Itoa(b.number), "--owner", g.repo.Owner,
		"--url", fmt.Sprintf("https://github.com/%s/issues/%d", g.repo, n), "--format", "json", "--jq", ".id")
	if err != nil {
		return err
	}
	_, err = g.gh(ctx, "project", "item-edit", "--id", strings.TrimSpace(string(out)), "--project-id", b.id,
		"--field-id", b.statusField, "--single-select-option-id", option)
	return err
}

// columns da las columnas de las tarjetas del issue n en los tableros de la cuenta.
func (g ghCLI) columns(ctx context.Context, t *testing.T, n int) []string {
	t.Helper()
	out, err := g.gh(ctx, "issue", "view", strconv.Itoa(n), "-R", g.repo.String(), "--json", "projectItems",
		"--jq", "[.projectItems[].status.name]")
	if err != nil {
		t.Fatal(err)
	}
	var cols []string
	if err := json.Unmarshal(out, &cols); err != nil {
		t.Fatal(err)
	}
	return cols
}

// ghComment es un comentario de un issue, con su autor.
type ghComment struct{ User, Body string }

// comments da todos los comentarios del issue n.
func (g ghCLI) comments(ctx context.Context, n int) ([]ghComment, error) {
	out, err := g.gh(ctx, "api", "--paginate", fmt.Sprintf("repos/%s/issues/%d/comments", g.repo, n),
		"--jq", ".[]|{user:.user.login,body}")
	if err != nil {
		return nil, err
	}
	var comments []ghComment
	for d := json.NewDecoder(bytes.NewReader(out)); d.More(); {
		var c ghComment
		if err := d.Decode(&c); err != nil {
			return nil, err
		}
		comments = append(comments, c)
	}
	return comments, nil
}
