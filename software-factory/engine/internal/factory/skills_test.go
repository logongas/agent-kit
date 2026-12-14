//go:build skills

package factory

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"os"
	"path"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	softwarefactory "github.com/logongas/agent-kit/software-factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// El banco de pruebas de los skills del Brain lanza cada caso de testdata/skills/<caso>/ en una VM
// de agent-sandbox, sobre el worktree de un issue de prueba-bucle-ralph, con git-manager.sh y
// agent-sandbox.sh de verdad:
//
//	SF_SKILLS=1 go test -tags skills -timeout 3h -run Skills ./engine/internal/factory/...
//
// Con -timeout: go test corta a los 10 minutos sin limpiar, y una sesión de agente puede durar su
// timeout_s de brain.json.
// El repositorio se clona en t.TempDir() desde GitHub o desde SF_SKILLS_REPO (una ruta o una URL de
// una copia de prueba-bucle-ralph) y no se escribe en él: cada caso tiene su bare, que hace de
// GitHub, y su carpeta de trabajo. Las VM las crea y las borra agent-sandbox.sh, y la máquina tiene
// que estar lista para él (agent-sandbox.sh setup).
//
// Un caso es una carpeta con caso.json (skillCase). Con orden, se lanza sin Claude; sin ella, es una
// sesión de agente con la entrada.json de la carpeta, que se lanza con runAgent y gasta cuota.

var skillsRepo = github.Repo{Owner: "logongas", Name: "prueba-bucle-ralph"}

const (
	skillsSource = "https://github.com/logongas/prueba-bucle-ralph.git"
	// skillsDev es la rama de desarrollo de prueba-bucle-ralph.
	skillsDev = "developer"
	// skillsAccount es la cuenta del token: la de los comentarios de la fábrica de la entrada.
	skillsAccount = "fabrica"
	// benchIssue es el issue de los casos sin Claude, que no usan ninguno.
	benchIssue = 1
	// commandLimit es el límite de la orden de un caso sin Claude dentro de la VM.
	commandLimit = 30 * time.Minute
	// benchSkills es la carpeta del worktree en la que un caso sin Claude deja los skills del Brain:
	// agent-sandbox exec no admite --skills.
	benchSkills = ".banco-skills"
	// withSkills es el guion que copia los skills de benchSkills al home de la VM, donde los ve un
	// agente, y lanza la orden $1.
	withSkills = `mkdir -p "$HOME/.claude/skills" && cp -R ` + benchSkills + `/. "$HOME/.claude/skills/" && sh -c "$1"`
)

// skillLoaded es como Claude Code apunta en la transcripción la carpeta de cada skill que carga.
var skillLoaded = regexp.MustCompile(`Base directory for this skill: ([^"\\]*)`)

// skillCase es el caso.json de un caso del banco.
type skillCase struct {
	// Base es la rama o el commit del repositorio de prueba del que sale la rama del issue. Si no
	// lleva .claude/skills/do-software-factory-build/, el banco le pone encima, en un commit, el
	// do-software-factory-build de ejemplo del Brain, salvo con NoDoProyecto.
	Base string `json:"base"`
	// NoDoProyecto sube base tal cual, sin el commit del do-software-factory-build de ejemplo, para
	// los agentes que no compilan: decidir-fase lo leería como un commit de la persona posterior al
	// último informe, cuando en producción do-software-factory-build llega con la rama de
	// desarrollo.
	NoDoProyecto bool `json:"sin_do_proyecto"`
	// Command, si está, se lanza sin Claude con sh -c en la raíz del worktree, dentro de una VM con
	// los skills del Brain en el home, y tiene que salir con 0. Output, si está, es exactamente lo
	// que escribe (stdout y stderr juntos).
	Command string  `json:"orden"`
	Output  *string `json:"salida"`
	// Result es lo que tiene que llevar la salida estructurada del agente: cada campo con su valor y,
	// en un objeto, solo los campos que lleva Result.
	Result json.RawMessage `json:"resultado"`
	// Commits es el prefijo de los commits que deja el agente: al menos uno, y todos con él. Vacío,
	// ninguno. En fusionar va vacío: el agente solo edita ficheros.
	Commits string `json:"commits"`
}

func TestSkills(t *testing.T) {
	if os.Getenv("SF_SKILLS") != "1" {
		t.Skip("sin SF_SKILLS=1")
	}
	cases, err := os.ReadDir(filepath.Join("testdata", "skills"))
	if err != nil {
		t.Fatal(err)
	}
	bench := newSkillsBench(t)
	for _, c := range cases {
		t.Run(c.Name(), func(t *testing.T) {
			bench.run(t, filepath.Join("testdata", "skills", c.Name()))
		})
	}
}

// skillsBench es lo que comparten los casos.
type skillsBench struct {
	brain brain.Brain
	texts comment.Texts // con ellos compone checkAnswerOutput el comentario de respuestas-*, como la vuelta
	// source es la copia bare del repositorio de prueba de la que sale el GitHub de cada caso.
	source     string
	gitManager string
	agents     sandboxes.Agents
}

// newSkillsBench comprueba que agent-sandbox puede lanzar agentes en la máquina y clona el
// repositorio de prueba.
func newSkillsBench(t *testing.T) *skillsBench {
	t.Helper()
	s := &skillsBench{
		brain:      javaAngular(t),
		source:     filepath.Join(t.TempDir(), "prueba.git"),
		gitManager: fakes.GitManagerPath(t),
		agents:     agentsandbox.New(proc.New(), agentsandbox.Config{}),
	}
	if err := s.agents.CheckSetup(t.Context()); err != nil {
		t.Fatal(err)
	}
	setupGit(t, ".", "clone", "-q", "--bare", "--no-hardlinks", cmp.Or(os.Getenv("SF_SKILLS_REPO"), skillsSource), s.source)
	var err error
	if s.texts, err = comment.New(); err != nil {
		t.Fatal(err)
	}
	return s
}

// prepare monta un caso: un bare que hace de GitHub con la rama del issue n, de título title, desde
// la base de c, y una factoría con su clon, los skills del Brain y el worktree del issue. De in toma
// la wiki, los planes, los comentarios de la fábrica y, en fusionar, el commit en el que está la rama
// de desarrollo.
func (s *skillsBench) prepare(t *testing.T, c skillCase, n int, title string, in agent.Input) (*factory, *workspace.Local) {
	t.Helper()
	ctx := t.Context()
	root := t.TempDir()
	origin := filepath.Join(root, "origin.git")
	setupGit(t, root, "clone", "-q", "--bare", "--no-hardlinks", s.source, origin)
	pushIssueBranch(t, c, origin, filepath.Join(root, "work"), workspace.BranchName(n, title))
	if in.Dev != nil {
		setupGit(t, origin, "update-ref", "refs/heads/"+skillsDev, in.Dev.Commit)
	}
	f := s.factory(t, filepath.Join(root, "factoria"), origin, in)
	if _, err := f.ws.Start(ctx, n, title); err != nil {
		t.Fatal(err)
	}
	wt, err := f.ws.Worktree(ctx, n)
	if err != nil {
		t.Fatal(err)
	}
	return f, wt
}

// pushIssueBranch sube a origin, desde un clon suyo en work, la rama branch desde la base de c, con
// el do-software-factory-build de ejemplo del Brain encima si la base no lo tiene y c no lleva
// sin_do_proyecto.
func pushIssueBranch(t *testing.T, c skillCase, origin, work, branch string) {
	t.Helper()
	setupGit(t, ".", "clone", "-q", origin, work)
	rev := c.Base
	if _, err := fakes.RunGit(t.Context(), work, "rev-parse", "-q", "--verify", "refs/remotes/origin/"+c.Base); err == nil {
		rev = "origin/" + c.Base
	}
	setupGit(t, work, "switch", "-q", "--detach", rev)
	if _, err := os.Stat(filepath.Join(work, doProyecto)); !c.NoDoProyecto && errors.Is(err, fs.ErrNotExist) {
		example, err := fs.Sub(softwarefactory.Brains, "brain/java-angular/proyecto/do-software-factory-build")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.CopyFS(filepath.Join(work, doProyecto), example); err != nil {
			t.Fatal(err)
		}
		commit(t, work, "do-software-factory-build de ejemplo del Brain", nil)
	}
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+branch)
}

// factory devuelve una factoría con la carpeta de trabajo dir que clona de origin, ya arrancada lo
// justo para lanzar un agente: con el clon hecho y los skills del Brain escritos. Con --run-once, un
// fallo de infraestructura acaba la sesión en vez de esperar.
func (s *skillsBench) factory(t *testing.T, dir, origin string, in agent.Input) *factory {
	t.Helper()
	author := workspace.Author{Name: "factory", Email: "factory@localhost"}
	gh := &skillsGitHub{}
	for _, c := range in.Comments {
		gh.comments = append(gh.comments, github.Comment{Author: skillsAccount, Body: comment.Mark + "\n" + c.Body, Created: c.Date})
	}
	f := wiring{
		cfg: config.Config{
			Repo: skillsRepo, DevBranch: skillsDev, Dir: dir, GitAuthor: &author,
			Wiki: cmp.Or(in.Wiki, "agents_wiki"), Plans: cmp.Or(in.Plans, "agents_plans"),
		},
		brain:      s.brain,
		texts:      s.texts,
		run:        proc.New(),
		gh:         gh,
		agents:     s.agents,
		gitManager: s.gitManager,
		url:        origin,
		log:        slog.New(slog.NewTextHandler(t.Output(), nil)),
		opts:       Options{RunOnce: true},
	}.factory()
	f.issues.SetAccount(github.Account{Login: skillsAccount})
	if err := f.dirs.create(); err != nil {
		t.Fatal(err)
	}
	noCheck := func(context.Context) error { return nil }
	if err := f.ws.Prepare(t.Context(), author, noCheck); err != nil {
		t.Fatal(err)
	}
	if err := f.extractSkills(t.Context()); err != nil {
		t.Fatal(err)
	}
	return f
}

// skillsGitHub es el GitHub de las sesiones del banco: runAgent solo lee los comentarios del issue.
type skillsGitHub struct {
	github.Client
	comments []github.Comment
}

func (g *skillsGitHub) Comments(context.Context, int) ([]github.Comment, error) {
	return g.comments, nil
}

// run lanza el caso de la carpeta dir.
func (s *skillsBench) run(t *testing.T, dir string) {
	var c skillCase
	readJSON(t, filepath.Join(dir, "caso.json"), &c)
	if c.Command != "" {
		s.runCommand(t, c)
		return
	}
	var in agent.Input
	readJSON(t, filepath.Join(dir, "entrada.json"), &in)
	s.runSession(t, c, in)
}

// readJSON lee el fichero name en v, sin campos que v no conozca.
func readJSON(t *testing.T, name string, v any) {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(name))
	if err != nil {
		t.Fatal(err)
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		t.Fatalf("%s: %v", name, err)
	}
}

// runCommand lanza el caso c, sin Claude, en una VM sobre el worktree. Una orden no deja commits: el
// worktree sigue en la rama del issue, en su HEAD de antes y sin nada a medias.
func (s *skillsBench) runCommand(t *testing.T, c skillCase) {
	ctx := t.Context()
	f, wt := s.prepare(t, c, benchIssue, "un issue", agent.Input{})
	before := headOf(t, wt)
	skills := filepath.Join(wt.Dir(), benchSkills)
	if err := f.boxes.ExtractSkills(f.brain, skills); err != nil {
		t.Fatal(err)
	}
	result, err := f.boxes.Exec(ctx, sandboxes.ExecSpec{
		Project: wt.Dir(),
		Output:  filepath.Join(t.TempDir(), "salida"),
		Timeout: commandLimit,
		Cmd:     []string{"sh", "-c", withSkills, "sh", c.Command},
	})
	if err != nil || result.Status != sandboxes.StatusCompleted {
		t.Fatalf("%s: %+v, %v", c.Command, result, err)
	}
	t.Logf("%s: %d ms", c.Command, result.DurationMs)
	if c.Output != nil && result.Output != *c.Output {
		t.Errorf("%s da:\n%s\nquiere:\n%s", c.Command, result.Output, *c.Output)
	}
	if err := os.RemoveAll(skills); err != nil {
		t.Fatal(err)
	}
	branch, err := wt.HeadBranch(ctx)
	if err != nil {
		t.Fatal(err)
	}
	inProgress, err := wt.InProgress(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if head := headOf(t, wt); head != before || branch != issueBranch(benchIssue) || inProgress != "" {
		t.Errorf("tras la orden, el worktree está en %s de %q con %q a medias; quiere %s en %s, sin nada a medias",
			head, branch, inProgress, before, issueBranch(benchIssue))
	}
}

// headOf es el HEAD del worktree wt.
func headOf(t *testing.T, wt *workspace.Local) string {
	t.Helper()
	sha, err := wt.RevParse(t.Context(), "HEAD")
	if err != nil {
		t.Fatal(err)
	}
	return sha
}

// runSession lanza con runAgent la sesión del agente de in.Kind con la entrada in y comprueba lo que
// deja: la salida (que runAgent ya ha validado con agent.Decode) con lo que pide c, que el skill es
// el del Brain y, en el worktree, lo que mira la vuelta (checkWorktree o, en fusionar, checkMerged).
func (s *skillsBench) runSession(t *testing.T, c skillCase, in agent.Input) {
	n := in.Issue.Number
	f, wt := s.prepare(t, c, n, in.Issue.Title, in)
	tc := &turnCtx{
		issue:  github.Issue{Number: n, Title: in.Issue.Title, Body: in.Issue.Body, URL: in.Issue.URL},
		number: in.Turn,
		folder: in.Folder,
		log:    f.log,
	}
	var conflicts []string
	if in.Kind == agent.Merge {
		conflicts = startMerge(t, f, tc, in)
	}
	o := s.session(t, f, tc, c, in)
	if in.Kind == agent.Merge {
		s.checkMerged(t, f, tc, conflicts, o)
		return
	}
	checkWorktree(t, f, tc, c, in.Kind, o)
	if in.Kind == agent.Phase {
		requireClean(t, wt)
	}
}

// startMerge deja a medias el merge de la rama de desarrollo, como bringDevBranch, y devuelve los
// ficheros en conflicto.
func startMerge(t *testing.T, f *factory, tc *turnCtx, in agent.Input) []string {
	t.Helper()
	if in.Dev == nil {
		t.Fatal("la entrada de fusionar no lleva desarrollo")
	}
	tc.devSHA = in.Dev.Commit
	_, err := f.ws.Update(t.Context(), tc.issue.Number)
	conflict, ok := errors.AsType[*workspace.ConflictError](err)
	if !ok {
		t.Fatalf("traer %s no deja conflictos: %v", tc.devSHA, err)
	}
	return conflict.Files
}

// session lanza el agente y comprueba su salida y los skills que ha cargado.
func (s *skillsBench) session(t *testing.T, f *factory, tc *turnCtx, c skillCase, in agent.Input) sessionOutcome {
	t.Helper()
	o, err := f.runAgent(t.Context(), tc, in.Kind, in)
	if err != nil {
		t.Fatal(err)
	}
	if o.fail != nil || o.quota {
		t.Fatalf("la sesión ha fallado: %v (cuota agotada: %v)\n%s", o.fail, o.quota, o.run.FinalMessage)
	}
	var cost float64
	if o.run.CostUSD != nil {
		cost = *o.run.CostUSD
	}
	t.Logf("sesión de %d ms y %.4f USD; salida: %s", o.run.DurationMs, cost, o.result)
	if !containsJSON(t, o.result, c.Result) {
		t.Errorf("la salida es %s; quiere que lleve %s", o.result, c.Result)
	}
	checkSkills(t, f, tc.issue.Number, o.run.SessionID, s.brain.Agent(in.Kind, in.Phase).Skill)
	switch in.Kind {
	case agent.DecidePhase:
		s.checkOptions(t, o.result)
	case agent.Phase:
		s.checkCommands(t, o.result)
	case agent.AnswersDoubts, agent.AnswersClose:
		if in.Round == nil {
			t.Fatalf("la entrada de %s no lleva ronda", in.Kind)
		}
		checkAnswerOutput(t, f, &o, comment.RoundKind(in.Round.Kind))
	}
	return o
}

// checkWorktree comprueba, como land, lo que ha dejado en el worktree la sesión o de kind: sigue en
// la rama del issue sin nada a medias, no reescribe la historia, no toca ficheros que no puede y sus
// commits son los de c.
func checkWorktree(t *testing.T, f *factory, tc *turnCtx, c skillCase, kind agent.Kind, o sessionOutcome) {
	t.Helper()
	b, err := f.bring(t.Context(), tc, kind, o.before)
	if err != nil {
		t.Fatal(err)
	}
	switch {
	case b.check.badGitState:
		t.Fatal("el worktree no ha quedado en la rama del issue o tiene algo a medias")
	case b.check.rewritten:
		t.Fatal("la sesión ha reescrito la historia")
	}
	if len(b.forbidden) > 0 {
		t.Errorf("la sesión toca ficheros que no puede: %v", b.forbidden)
	}
	checkCommits(t, c.Commits, b.commits)
}

// checkMerged comprueba que la sesión o de fusionar ha dejado el merge de files a medias y sin
// commits y que la fábrica, como closeMerge, lo cierra si y solo si la salida dice que está resuelto,
// con el commit de la rama de desarrollo dentro.
func (s *skillsBench) checkMerged(t *testing.T, f *factory, tc *turnCtx, files []string, o sessionOutcome) {
	t.Helper()
	ctx := t.Context()
	check, err := f.checkMerge(ctx, tc, o.before)
	if err != nil {
		t.Fatal(err)
	}
	if fail := landFailure(check, nil); fail != nil {
		t.Fatalf("fusionar no ha dejado el merge a medias y sin commits: %v", fail)
	}
	r, err := agent.Decode[agent.MergeResult](agent.Merge, s.brain.Phases(), o.result)
	if err != nil {
		t.Fatal(err)
	}
	resolved, pushed, reason, err := f.concludeMerge(ctx, tc, o.before, files, r)
	if err != nil {
		t.Fatal(err)
	}
	if resolved != (r.Result == mergeResolved) {
		t.Errorf("fusionar dice %s y la fábrica cierra el merge: %v (%s)", r.Result, resolved, reason)
	}
	if !resolved {
		return
	}
	merged, err := f.ws.IsAncestor(ctx, tc.devSHA, pushed)
	if err != nil {
		t.Fatal(err)
	}
	if !merged {
		t.Errorf("el merge %s no lleva %s", pushed, tc.devSHA)
	}
}

// checkAnswerOutput comprueba la salida de una sesión de respuestas-* a una ronda kind como la
// comprueba la vuelta de respuesta antes de aplicarla, y que su comentario no lleva marcas.
func checkAnswerOutput(t *testing.T, f *factory, o *sessionOutcome, kind comment.RoundKind) {
	t.Helper()
	result := o.result
	a, act := f.checkAnswer(o, kind)
	if act == nextNoSchema {
		t.Errorf("la vuelta de respuesta no aplicaría la salida %s a una ronda %s", result, kind)
	}
	if strings.Contains(a.Comment, "<!--") {
		t.Errorf("el comentario lleva marcas: %q", a.Comment)
	}
}

// checkCommits comprueba que commits son al menos uno y todos con el prefijo prefix o, si prefix
// está vacío, que no hay ninguno.
func checkCommits(t *testing.T, prefix string, commits []workspace.Commit) {
	t.Helper()
	if prefix != "" && len(commits) == 0 {
		t.Errorf("la sesión no deja commits; quiere al menos uno %q", prefix)
	}
	for _, cm := range commits {
		if prefix == "" || !strings.HasPrefix(cm.Subject, prefix) {
			t.Errorf("commit %q; quiere %s", cm.Subject, cmp.Or(prefix, "ninguno"))
		}
	}
}

// checkOptions comprueba que las opciones de las dudas de la salida de decidir-fase no llevan «Otra»
// ni «(recomendada)» en el texto: los pone el Engine al componer la ronda, y saldrían dos veces.
func (s *skillsBench) checkOptions(t *testing.T, result json.RawMessage) {
	t.Helper()
	d, err := agent.Decode[agent.PhaseDecision](agent.DecidePhase, s.brain.Phases(), result)
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range d.Doubts {
		for _, o := range q.Options {
			if strings.HasPrefix(o.Text, "Otra:") || strings.Contains(o.Text, "(recomendada)") {
				t.Errorf("%s: la opción %q lleva lo que pone el Engine en la ronda", q.ID, o.Text)
			}
		}
	}
}

// checkCommands comprueba que lo que ha compilado o probado una fase lo ha lanzado con el proyecto.sh
// de do-software-factory-build (contrato.md, «Compilar y probar»).
func (s *skillsBench) checkCommands(t *testing.T, result json.RawMessage) {
	t.Helper()
	r, err := agent.Decode[agent.Report](agent.Phase, s.brain.Phases(), result)
	if err != nil {
		t.Fatal(err)
	}
	checks := []struct {
		name string
		agent.Check
	}{{"compila", r.Compiles}, {"tests", r.Tests}}
	for _, c := range checks {
		if c.State != "no_probado" && c.State != "no_ejecutados" && !strings.Contains(c.Command, doProyecto+"proyecto.sh") {
			t.Errorf("%s: la orden %q no es de %sproyecto.sh", c.name, c.Command, doProyecto)
		}
	}
}

// checkSkills comprueba, en la transcripción que agent-sandbox deja en la carpeta de resultados, que
// la sesión id del issue n ha cargado skill de los del Brain (el ~/.claude/skills de la VM) y que
// todos los do-factory-* que ha cargado son de ahí: prueba-bucle-ralph trae en su .claude/skills/
// los de la versión en bash con los mismos nombres, y tiene que ganar el del Brain. Los skills que
// cargan los subagentes van en otra transcripción y no se miran.
func checkSkills(t *testing.T, f *factory, n int, id, skill string) {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(f.dirs.issues, strconv.Itoa(n), "sesiones", "*", sessionOutput,
		"native", "claude-projects", "*", id+".jsonl"))
	if err != nil || len(files) != 1 {
		t.Fatalf("la transcripción de la sesión %q: %v, %v", id, files, err)
	}
	data, err := os.ReadFile(filepath.Clean(files[0]))
	if err != nil {
		t.Fatal(err)
	}
	var dirs []string
	for _, m := range skillLoaded.FindAllStringSubmatch(string(data), -1) {
		dirs = append(dirs, m[1])
	}
	// Claude Code apunta la carpeta más de una vez por skill.
	slices.Sort(dirs)
	dirs = slices.Compact(dirs)
	t.Logf("skills cargados: %v", dirs)
	// Los del proyecto están en el worktree, dentro de la carpeta de trabajo.
	i := slices.IndexFunc(dirs, func(d string) bool {
		return path.Base(d) == skill && !strings.HasPrefix(d, f.dirs.root) && strings.HasSuffix(path.Dir(d), "/.claude/skills")
	})
	if i < 0 {
		t.Fatalf("la sesión %s no ha cargado el %s del Brain; ha cargado %v", id, skill, dirs)
	}
	brainDir := path.Dir(dirs[i])
	for _, d := range dirs {
		if strings.HasPrefix(path.Base(d), "do-factory-") && path.Dir(d) != brainDir {
			t.Errorf("la sesión ha cargado %s, que no es el del Brain", d)
		}
	}
}

// requireClean comprueba que en el worktree no queda nada sin commit. Lo que deja así una fase lo
// sube el Engine en «restos sin commit», que el prefijo de los commits no distingue; en decidir-fase
// y respuestas-* se tira, y no se mira.
func requireClean(t *testing.T, wt *workspace.Local) {
	t.Helper()
	changes, err := wt.WorkingChanges(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(changes) > 0 {
		t.Errorf("la sesión deja cambios sin commit: %v", changes)
	}
}

// containsJSON dice si el JSON got lleva want (ver contains). Sin want, sí.
func containsJSON(t *testing.T, got, want json.RawMessage) bool {
	t.Helper()
	if want == nil {
		return true
	}
	var g, w any
	if err := json.Unmarshal(got, &g); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(want, &w); err != nil {
		t.Fatal(err)
	}
	return contains(g, w)
}

// contains dice si got lleva want: un objeto, con cada campo de want y lo que lleva; lo demás, igual.
func contains(got, want any) bool {
	w, ok := want.(map[string]any)
	if !ok {
		return reflect.DeepEqual(got, want)
	}
	g, ok := got.(map[string]any)
	if !ok {
		return false
	}
	for k, v := range w {
		if !contains(g[k], v) {
			return false
		}
	}
	return true
}
