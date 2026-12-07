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
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"

	softwarefactory "github.com/logongas/agent-kit/software-factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// El banco de pruebas de los skills del Brain lanza cada caso de testdata/skills/<caso>/ en un
// sandbox de verdad, con la plantilla real del Brain, sobre un clon de prueba-bucle-ralph que hace de
// clon del Engine:
//
//	SF_IT_SBX=1 go test -tags skills -timeout 3h -run Skills ./engine/internal/factory/...
//
// Con -timeout: go test corta a los 10 minutos sin pasar por t.Cleanup, y el sandbox se quedaría
// hasta la vez siguiente; una sesión de agente puede durar su timeout_s de brain.json.
// El repositorio se clona en t.TempDir() desde GitHub o desde SF_SKILLS_REPO (una ruta o una URL de
// una copia de prueba-bucle-ralph) y no se escribe en él. El banco solo crea y borra su sandbox, con
// el prefijo de skillsRepo («sfit-skills-<hash>-»), y nunca construye la plantilla ni reinicia el
// daemon de sbx: la plantilla tiene que estar ya en sbx (la construye el Engine al arrancar).
//
// Un caso es una carpeta con caso.json (skillCase). Con orden, se lanza sin Claude; sin ella, es una
// sesión de agente con la entrada.json de la carpeta, que se lanza con runAgent y gasta cuota.

var skillsRepo = github.Repo{Owner: "sfit", Name: "skills"}

const (
	skillsSource = "https://github.com/logongas/prueba-bucle-ralph.git"
	// skillsDev es la rama de desarrollo de prueba-bucle-ralph: la única rama local del clon.
	skillsDev = "developer"
	// skillsAccount es la cuenta del token: la de los comentarios de la fábrica de la entrada.
	skillsAccount = "fabrica"
	// benchIssue da el nombre del único sandbox del banco, que se prepara para cada caso con la rama
	// issue-N de su issue, y el issue de los casos sin Claude, que no lo usan.
	benchIssue = 1
	// commandLimit es el límite de la orden de un caso sin Claude dentro del sandbox.
	commandLimit = 30 * time.Minute
	// sbxLimit es el de borrar el sandbox al acabar, que ya no tiene el contexto de la prueba.
	sbxLimit = 5 * time.Minute
)

// skillCase es el caso.json de un caso del banco.
type skillCase struct {
	// Base es la rama o el commit del repositorio de prueba del que sale issue-N. Si no lleva
	// .claude/skills/do-software-factory-build/, el banco le pone encima, en un commit, el do-software-factory-build de ejemplo
	// del Brain, salvo con NoDoProyecto.
	Base string `json:"base"`
	// NoDoProyecto sube base tal cual, sin el commit del do-software-factory-build de ejemplo, para los agentes que
	// no compilan: decidir-fase lo leería como un commit de la persona posterior al último informe,
	// cuando en producción do-software-factory-build llega con la rama de desarrollo.
	NoDoProyecto bool `json:"sin_do_proyecto"`
	// Command, si está, se lanza sin Claude con sh -c en la raíz del clon del sandbox, con el Brain
	// ya copiado en el home, y tiene que salir con 0. Output, si está, es su stdout exacto.
	Command string  `json:"orden"`
	Output  *string `json:"salida"`
	// Result es lo que tiene que llevar la salida estructurada del agente: cada campo con su valor y,
	// en un objeto, solo los campos que lleva Result.
	Result json.RawMessage `json:"resultado"`
	// Commits es el prefijo de los commits que deja el agente: al menos uno, y todos con él. Vacío,
	// ninguno.
	Commits string `json:"commits"`
}

func TestSkills(t *testing.T) {
	if os.Getenv("SF_IT_SBX") != "1" {
		t.Skip("sin SF_IT_SBX=1")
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

// skillsBench es lo que comparten los casos: el clon del Engine, el clon desde el que se suben las
// ramas de los casos al bare que hace de GitHub, y el sandbox, que se prepara para cada caso.
type skillsBench struct {
	brain brain.Brain
	texts comment.Texts // con ellos compone checkAnswerOutput el comentario de respuestas-*, como la vuelta
	boxes sandboxes.Sandboxes
	repo  git.Repo
	// origin es el bare de GitHub del banco.
	origin string
	dir    string // la carpeta de trabajo de la factoría
	work   string
	locks  string // los cerrojos de las factorías de los casos (ver holdDaemonLock)
	box    string
}

// noDaemonRestart son los sandboxes de verdad sin reiniciar el daemon de sbx: el reinicio pararía los
// sandboxes de toda la máquina.
type noDaemonRestart struct{ sandboxes.Sandboxes }

func (noDaemonRestart) RestartDaemon(context.Context) error {
	return errors.New("el banco de skills no reinicia el daemon de sbx")
}

// newSkillsBench clona el repositorio de prueba en un bare que hace de GitHub, hace el clon del
// Engine y deja listos los sandboxes con la plantilla real, borrando antes el sandbox del banco que
// haya dejado una prueba cortada y registrando su borrado al acabar.
func newSkillsBench(t *testing.T) *skillsBench {
	t.Helper()
	ctx := t.Context()
	root := t.TempDir()
	origin := filepath.Join(root, "origin.git")
	s := &skillsBench{
		brain:  javaAngular(t),
		origin: origin,
		dir:    filepath.Join(root, "factoria"),
		work:   filepath.Join(root, "work"),
		locks:  t.TempDir(),
		box:    sandboxes.IssueName(sandboxes.Prefix(config.Slug(skillsRepo)), benchIssue),
	}
	setupGit(t, root, "clone", "-q", "--bare", "--no-hardlinks", cmp.Or(os.Getenv("SF_SKILLS_REPO"), skillsSource), origin)
	setupGit(t, root, "clone", "-q", origin, s.work)
	clone := filepath.Join(s.dir, "clon")
	repo, err := git.Clone(ctx, proc.New(), origin, clone, skillsDev, "", git.Author{Name: "factory", Email: "factory@localhost"})
	if err != nil {
		t.Fatal(err)
	}
	s.repo = repo
	if s.texts, err = comment.New(); err != nil {
		t.Fatal(err)
	}
	s.boxes = noDaemonRestart{sandboxes.New(sbx.New(proc.New(), clone), sandboxes.Prefix(config.Slug(skillsRepo)), clone, []string{"**"})}
	s.holdDaemonLock(t)
	_, tag, err := sandboxes.Template(s.brain)
	if err != nil {
		t.Fatal(err)
	}
	if _, exists, err := s.boxes.TemplateAge(ctx, tag); err != nil || !exists {
		t.Fatalf("la plantilla %s no está en sbx (error %v): la construye el Engine al arrancar", tag, err)
	}
	s.boxes.SetTemplate(tag)
	if err := s.boxes.Remove(ctx, s.box); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		// t.Context() ya está cancelado al limpiar.
		ctx, cancel := context.WithTimeout(context.Background(), sbxLimit)
		defer cancel()
		if err := s.boxes.Remove(ctx, s.box); err != nil {
			t.Errorf("borrar %s al acabar: %v", s.box, err)
		}
	})
	return s
}

// holdDaemonLock coge, hasta que acaba la prueba, el cerrojo compartido del daemon de sbx de la
// máquina, como una vuelta mientras usa sandboxes: así ninguna factoría lo reinicia en mitad del
// banco. Se registra antes que el borrado del sandbox, así que se suelta después. Las factorías de
// cada caso tienen sus cerrojos en s.locks y no en lock.Dir: si infra fuera a reiniciar el daemon,
// su cerrojo exclusivo esperaría para siempre a este compartido.
func (s *skillsBench) holdDaemonLock(t *testing.T) {
	t.Helper()
	m := sandboxes.NewManager(nil, "", sandboxes.LockDir, nil, nil)
	if err := m.Take(t.Context()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := m.Release(); err != nil {
			t.Error(err)
		}
	})
}

// factory devuelve una factoría con lo del banco y, de in, la rama de desarrollo, la wiki, los planes
// y los comentarios de la fábrica. Con --run-once, un fallo de infraestructura acaba la sesión en vez
// de esperar.
func (s *skillsBench) factory(t *testing.T, in agent.Input) *factory {
	t.Helper()
	cfg := config.Config{Repo: skillsRepo, DevBranch: in.DevBranch, Wiki: in.Wiki, Plans: in.Plans, Dir: s.dir}
	gh := &skillsGitHub{}
	for _, c := range in.Comments {
		gh.comments = append(gh.comments, github.Comment{Author: skillsAccount, Body: comment.Mark + "\n" + c.Body, Created: c.Date})
	}
	log := slog.New(slog.NewTextHandler(t.Output(), nil))
	f := wiring{
		cfg:     cfg,
		brain:   s.brain,
		texts:   s.texts,
		run:     proc.New(),
		gh:      gh,
		boxes:   s.boxes,
		url:     s.origin,
		log:     log,
		opts:    Options{RunOnce: true},
		lockDir: s.locks,
		kvm:     sandboxes.KVM,
	}.factory()
	f.issues.SetAccount(github.Account{Login: skillsAccount})
	// El clon ya está hecho: Prepare lo abre y lo deja en la rama de desarrollo, como Start.
	noCheck := func(context.Context) error { return nil }
	if err := f.ws.Prepare(t.Context(), git.Author{Name: "factory", Email: "factory@localhost"}, noCheck); err != nil {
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

// prepare sube al bare que hace de GitHub issue-n desde la base de c, con el do-software-factory-build de ejemplo
// del Brain encima si la base no lo tiene y c no lleva sin_do_proyecto, lo trae al clon del Engine y
// deja el sandbox en él. Devuelve el HEAD del sandbox.
func (s *skillsBench) prepare(t *testing.T, c skillCase, n int) string {
	t.Helper()
	ctx := t.Context()
	branch := workspace.IssueBranch(n)
	setupGit(t, s.work, "fetch", "-q", "--prune", "origin")
	rev := c.Base
	if _, err := fakes.RunGit(ctx, s.work, "rev-parse", "-q", "--verify", "refs/remotes/origin/"+c.Base); err == nil {
		rev = "origin/" + c.Base
	}
	setupGit(t, s.work, "switch", "-q", "--detach", rev)
	if _, err := os.Stat(filepath.Join(s.work, doProyecto)); !c.NoDoProyecto && errors.Is(err, fs.ErrNotExist) {
		example, err := fs.Sub(softwarefactory.Brains, "brain/java-angular/proyecto/do-software-factory-build")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.CopyFS(filepath.Join(s.work, doProyecto), example); err != nil {
			t.Fatal(err)
		}
		commit(t, s.work, "do-software-factory-build de ejemplo del Brain", nil)
	}
	// Sin forzar: la rama de un caso anterior se borra y se sube la nueva.
	if _, err := fakes.RunGit(ctx, s.work, "rev-parse", "-q", "--verify", "refs/remotes/origin/"+branch); err == nil {
		setupGit(t, s.work, "push", "-q", "origin", "--delete", branch)
	}
	setupGit(t, s.work, "push", "-q", "origin", "HEAD:refs/heads/"+branch)
	if err := s.repo.Fetch(ctx, "origin"); err != nil {
		t.Fatal(err)
	}
	if err := s.boxes.Prepare(ctx, s.box, branch, "refs/remotes/origin/"+branch); err != nil {
		t.Fatal(err)
	}
	before, err := s.boxes.Head(ctx, s.box)
	if err != nil {
		t.Fatal(err)
	}
	return before
}

// runCommand lanza el caso c, sin Claude, con el Brain en el home del sandbox. Una orden no deja
// commits: el sandbox sigue en issue-N, en su HEAD de antes y sin nada a medias.
func (s *skillsBench) runCommand(t *testing.T, c skillCase) {
	ctx := t.Context()
	before := s.prepare(t, c, benchIssue)
	var home bytes.Buffer
	if err := s.brain.WriteHomeTar(&home, nil); err != nil {
		t.Fatal(err)
	}
	if err := s.boxes.Copy(ctx, s.box, &home, homeDirs); err != nil {
		t.Fatal(err)
	}
	var out, errw bytes.Buffer
	exit, err := s.boxes.Run(ctx, s.box, commandLimit, &out, &errw, "sh", "-c", c.Command)
	if err != nil || exit.Code != 0 || exit.TimedOut {
		t.Fatalf("%s: %+v, %v\nsalida:\n%s\nerror:\n%s", c.Command, exit, err, out.String(), errw.String())
	}
	t.Logf("%s: %v", c.Command, exit.Elapsed)
	if c.Output != nil && out.String() != *c.Output {
		t.Errorf("%s da:\n%s\nquiere:\n%s", c.Command, out.String(), *c.Output)
	}
	head, err := s.boxes.Head(ctx, s.box)
	if err != nil {
		t.Fatal(err)
	}
	state, err := s.boxes.GitState(ctx, s.box)
	if err != nil {
		t.Fatal(err)
	}
	if head != before || state != (sbx.GitState{Branch: workspace.IssueBranch(benchIssue)}) {
		t.Errorf("tras la orden, el sandbox está en %s con %+v; quiere %s en %s, sin nada a medias", head, state, before, workspace.IssueBranch(benchIssue))
	}
}

// runSession lanza con runAgent la sesión del agente de in.Kind con la entrada in y comprueba lo que
// deja: la salida (que runAgent ya ha validado con agent.Decode) con lo que pide c, que el skill es el
// del Brain, sus commits, que no toca ningún fichero que no puede y que el sandbox queda en issue-N
// sin nada a medias. En fusionar, además, que la salida dice lo mismo que git.
func (s *skillsBench) runSession(t *testing.T, c skillCase, in agent.Input) {
	ctx := t.Context()
	before := s.prepare(t, c, in.Issue.Number)
	f := s.factory(t, in)
	tc := &turnCtx{
		issue:  github.Issue{Number: in.Issue.Number, Title: in.Issue.Title, Body: in.Issue.Body, URL: in.Issue.URL},
		box:    s.box,
		number: in.Turn,
		folder: in.Folder,
		log:    f.log,
	}
	if in.Kind == agent.Merge {
		// Como mergeInBox: fusionar empieza con el merge de la rama de desarrollo a medias.
		if in.Dev == nil {
			t.Fatal("la entrada de fusionar no lleva desarrollo")
		}
		tc.devSHA = in.Dev.Commit
		if err := s.boxes.StartMerge(ctx, s.box, tc.devSHA); err != nil {
			t.Fatal(err)
		}
	}
	o, err := f.runAgent(ctx, tc, in.Kind, in)
	if err != nil {
		t.Fatal(err)
	}
	if o.fail != nil || o.quota {
		t.Fatalf("la sesión ha fallado: %v (cuota agotada: %v)\n%s", o.fail, o.quota, o.session.Result)
	}
	t.Logf("salida: %s", o.result)
	if !containsJSON(t, o.result, c.Result) {
		t.Errorf("la salida es %s; quiere que lleve %s", o.result, c.Result)
	}
	s.checkSkills(t, o.session.ID, s.brain.Agent(in.Kind, in.Phase).Skill)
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
	b, err := f.bring(ctx, tc, in.Kind, before)
	if err != nil {
		t.Fatal(err)
	}
	switch {
	case b.check.badGitState:
		t.Fatal("el sandbox no ha quedado en issue-N o tiene algo a medias")
	case b.check.rewritten:
		t.Fatal("la sesión ha reescrito la historia")
	case b.check.badMerge:
		t.Errorf("fusionar ha hecho el merge con bloques de conflicto en %v", b.blocks)
	}
	if len(b.forbidden) > 0 {
		t.Errorf("la sesión toca ficheros que no puede: %v", b.forbidden)
	}
	if in.Kind == agent.Merge {
		s.checkMerged(t, tc.devSHA, b, o.result)
	}
	checkCommits(t, c.Commits, b.commits)
	if in.Kind == agent.Phase || in.Kind == agent.Merge {
		s.requireClean(t)
	}
}

// checkMerged comprueba que lo que dice la salida de fusionar, result, es lo que dice git, que es lo
// que manda en mergeInBox: resuelto si el commit de la rama de desarrollo, devSHA, está dentro de lo
// traído, b, sin bloques de conflicto.
func (s *skillsBench) checkMerged(t *testing.T, devSHA string, b brought, result json.RawMessage) {
	t.Helper()
	r, err := agent.Decode[agent.MergeResult](agent.Merge, s.brain.Phases(), result)
	if err != nil {
		t.Fatal(err)
	}
	merged, err := s.repo.IsAncestor(t.Context(), devSHA, b.sha)
	if err != nil {
		t.Fatal(err)
	}
	if (r.Result == mergeResolved) != (merged && !b.check.badMerge) {
		t.Errorf("fusionar dice %s y, según git, resuelto es %v", r.Result, merged && !b.check.badMerge)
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
func checkCommits(t *testing.T, prefix string, commits []git.Commit) {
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

// skillDirs da, en la primera línea, el home del sandbox y, en las demás, la carpeta de cada skill
// que ha cargado la sesión $1: Claude Code la apunta como «Base directory for this skill: <carpeta>»
// en la transcripción que deja en ~/.claude/projects/. Los skills que cargan sus subagentes van en
// otra transcripción y no salen. Sin transcripción, grep falla pero la tubería sale con el 0 de cut:
// solo sale el home, y el error de grep queda en stderr.
const skillDirs = `echo "$HOME" && grep -ho 'Base directory for this skill: [^"\\]*' ~/.claude/projects/*/"$1".jsonl | cut -d' ' -f6-`

// checkSkills comprueba que la sesión id ha cargado skill del Brain, de ~/.claude/skills/, y que
// todos los do-factory-* que ha cargado son de ahí: prueba-bucle-ralph trae en su .claude/skills/ los
// de la versión en bash con los mismos nombres, y tiene que ganar el skill personal.
func (s *skillsBench) checkSkills(t *testing.T, id, skill string) {
	t.Helper()
	var out, errw bytes.Buffer
	exit, err := s.boxes.Run(t.Context(), s.box, time.Minute, &out, &errw, "sh", "-c", skillDirs, "sh", id)
	if err != nil || exit.Code != 0 {
		t.Fatalf("leer los skills de la sesión %s: %+v, %v\n%s", id, exit, err, errw.String())
	}
	home, loaded, _ := strings.Cut(strings.TrimSpace(out.String()), "\n")
	brainDir := path.Join(home, ".claude", "skills")
	// Claude Code apunta la carpeta más de una vez por skill.
	dirs := strings.FieldsFunc(loaded, func(r rune) bool { return r == '\n' })
	slices.Sort(dirs)
	dirs = slices.Compact(dirs)
	t.Logf("skills cargados: %v", dirs)
	if !slices.Contains(dirs, path.Join(brainDir, skill)) {
		t.Errorf("la sesión %s no ha cargado %s de %s; ha cargado %v\n%s", id, skill, brainDir, dirs, errw.String())
	}
	for _, d := range dirs {
		if strings.HasPrefix(path.Base(d), "do-factory-") && path.Dir(d) != brainDir {
			t.Errorf("la sesión ha cargado %s, que no es el del Brain", d)
		}
	}
}

// requireClean comprueba que en el clon del sandbox no queda nada sin commit. Lo que deja así una
// fase o fusionar lo sube el Engine en «restos sin commit», que el prefijo de los commits no
// distingue; en decidir-fase y respuestas-* se tira, y no se mira.
func (s *skillsBench) requireClean(t *testing.T) {
	t.Helper()
	var out, errw bytes.Buffer
	exit, err := s.boxes.Run(t.Context(), s.box, time.Minute, &out, &errw, "git", "status", "--porcelain")
	if err != nil || exit.Code != 0 {
		t.Fatalf("git status: %+v, %v\n%s", exit, err, errw.String())
	}
	if out.Len() > 0 {
		t.Errorf("la sesión deja cambios sin commit:\n%s", out.String())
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
