package factory

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// Lo que copia el Engine en el home del sandbox antes de cada sesión (especificación §4.5, §8.3).
// Copy vacía antes las carpetas de homeDirs: no queda nada de la sesión anterior.
var homeDirs = []string{".claude/skills", ".claude/agents", "factory"}

const inputPath = "factory/entrada.json"

// schemaPath es donde va en el home del sandbox el esquema de kind, al que remite contrato.md.
func schemaPath(kind agent.Kind) string {
	return "factory/esquemas/" + string(kind) + ".v1.json"
}

// doProyecto es el skill del proyecto (especificación §3): ningún agente puede cambiarlo.
const doProyecto = ".claude/skills/do-proyecto/"

// Los resultados de una sesión en su línea de telemetría (especificación §9.3), además del subtype
// de claude cuando no es success.
const (
	resultTimeout  = "timeout"
	resultNoJSON   = "sin JSON"
	resultNoSchema = "sin esquema"
	resultSuccess  = "success"
)

// Las fases de la línea de una sesión que no son del Brain (formatos.md, «Telemetría»).
const (
	phaseMerging = "Fusionando"
	phaseError   = "Error"
)

// phaseFinished es la fase que da decidir-fase cuando el issue está terminado (especificación §6.4).
const phaseFinished = "Terminado"

// Los resultados de respuestas-* (especificación §4.6). Humano y Cerrar cierran la ronda o la dejan
// en Humano: con commits son fallo de esquema.
const (
	answerPending = "Pendiente"
	answerHuman   = "Humano"
	answerClose   = "Cerrar"
)

// issueBranch es la rama del issue n, en GitHub y en el sandbox.
func issueBranch(n int) string {
	return "issue-" + strconv.Itoa(n)
}

// sessionOutcome es lo que ha dejado la sesión de un agente: runAgent lo rellena, y land y quien
// llama lo leen (arquitectura §6). Quien llama, si ve después que la salida no vale aunque haya
// pasado el esquema, marca la sesión como «sin esquema» poniendo fail = &failure{reason:
// resultNoSchema} y result = nil antes de land: es la única forma de hacerlo, y así land escribe la
// línea con ese resultado y descarta lo que haya que descartar. line no se toca fuera de runAgent y
// land.
type sessionOutcome struct {
	session agent.Session // vacía si no hubo salida de claude
	exit    sandbox.Exit
	result  json.RawMessage // structured_output ya validado; nil si falló
	fail    *failure        // timeout, rc, sin JSON, sin esquema...; nil si fue bien
	quota   bool            // cuota agotada (arquitectura §7, clase 3)
	line    telemetry.Line  // la línea de la sesión, que escribe land
}

// err es cómo acaba la vuelta por la sesión: errQuota con la cuota agotada, su *failure si ha
// fallado y nil si ha ido bien. Quien llama lo mira después de land, que ya ha subido o descartado
// sus commits.
func (s sessionOutcome) err() error {
	switch {
	case s.quota:
		return errQuota
	case s.fail != nil:
		return s.fail
	}
	return nil
}

// runAgent lanza el agente kind del Brain en el sandbox de la vuelta con la entrada in, en la que
// quien llama ha puesto lo propio del tipo (fase, motivo, estado, fases, ronda, desarrollo...) y
// runAgent pone lo común (especificación §4.4-4.5). Guarda la sesión en issues/<N>/sesiones/ y
// prepara su línea de telemetría, que escribe land cuando sabe si hay commits (arquitectura
// decisión 30).
//
// Cómo ha ido la sesión (timeout, rc, salida sin JSON o sin esquema, cuota) va en sessionOutcome,
// nunca en el error. El error es lo que no ha dejado lanzarla o guardarla: infraestructura, la
// parada o errWouldWait, el *failure «sandbox: ...» de un sandbox que no se puede usar con sbx
// respondiendo (boxErr), o un error sin clase (el disco, el Brain) que quien llama pasa por
// asFailure. Con error no hay línea de sesión.
func (f *factory) runAgent(ctx context.Context, t *turnCtx, kind agent.Kind, in agent.Input) (sessionOutcome, error) {
	spec := f.brain.Agent(kind, in.Phase)
	if err := f.fillInput(ctx, t, kind, &in); err != nil {
		return sessionOutcome{}, err
	}
	start := time.Now()
	base, err := f.sessionBase(t, kind, start)
	if err != nil {
		return sessionOutcome{}, err
	}
	schema, err := f.copyInput(ctx, t, kind, in, base)
	if err != nil {
		return sessionOutcome{}, err
	}
	t.log.Info("agente lanzado", "tipo", kind, "skill", spec.Skill, "sesión", base)
	exit, stdout, err := f.launch(ctx, t, spec, schema, base)
	if err != nil {
		return sessionOutcome{}, err
	}
	o := sessionOutcome{exit: exit}
	var result json.RawMessage
	var schemaErr error
	o.session, result, schemaErr = readOutput(kind, f.brain.Phases(), stdout)
	if err := os.WriteFile(filepath.Clean(base+".txt"), []byte(o.session.Result), 0o600); err != nil {
		return sessionOutcome{}, fmt.Errorf("guardar el texto de la sesión: %w", err)
	}
	res := sessionResult(exit, o.session, schemaErr)
	if o.quota = o.session.QuotaExhausted(); !o.quota {
		if o.fail = sessionFailure(exit, res); o.fail == nil {
			o.result = result
		}
	}
	name := string(kind)
	if kind == agent.Phase {
		name = spec.Skill
	}
	o.line = sessionLine(t, name, linePhase(kind, in.Phase, o.result), start, exit, o.session)
	o.line.Result, o.line.Error = res, new(o.session.IsError || res != resultSuccess)
	t.log.Info("agente acabado", "tipo", kind, "rc", exit.Code, "duración", exit.Elapsed, "resultado", res, "cuota", o.quota)
	if res == resultNoSchema {
		t.log.Warn("la salida del agente no cumple su esquema", "tipo", kind, "err", schemaErr)
	}
	return o, nil
}

// fillInput pone en in lo común a todos los tipos de agente (especificación §4.5).
func (f *factory) fillInput(ctx context.Context, t *turnCtx, kind agent.Kind, in *agent.Input) error {
	n := t.issue.Number
	comments, err := f.comments(ctx, n)
	if err != nil {
		return err
	}
	in.Version, in.Kind, in.Turn = 1, kind, t.number
	in.Issue = agent.Issue{Repo: f.cfg.Repo.String(), Number: n, Title: t.issue.Title, Body: t.issue.Body, URL: t.issue.URL}
	in.Comments = factoryComments(comments, f.account.Login)
	in.Folder, in.IssueBranch = t.folder, issueBranch(n)
	in.DevBranch, in.Wiki, in.Plans = f.cfg.DevBranch, f.cfg.Wiki, f.cfg.Plans
	return nil
}

// comments lee los comentarios del issue n, dentro de infra.
func (f *factory) comments(ctx context.Context, n int) ([]github.Comment, error) {
	var comments []github.Comment
	err := f.infra(ctx, fmt.Sprintf("leer los comentarios del issue %d", n), func(ctx context.Context) error {
		var err error
		comments, err = f.gh.Comments(ctx, n)
		return err
	})
	return comments, err
}

// factoryComments son los comentarios de la fábrica de comments (de la cuenta del token, account, y
// con la marca), en su orden y sin marcas. Son los únicos que ve el agente: los demás, también los
// de la cuenta del token sin la marca, son de personas y en un repositorio público pueden llevar
// instrucciones (especificación §2.2, §4.5). Sin ninguno, una lista vacía: el agente ve [] y no null.
func factoryComments(comments []github.Comment, account string) []agent.Comment {
	out := []agent.Comment{}
	for _, c := range comments {
		if comment.IsFactory(c.Body, c.Author, account) {
			out = append(out, agent.Comment{Date: c.Created, Body: comment.Strip(c.Body)})
		}
	}
	return out
}

// sessionBase es la ruta, sin extensión, de los ficheros de una sesión de kind que empieza en
// start: issues/<N>/sesiones/<sessionName> (arquitectura §11).
func (f *factory) sessionBase(t *turnCtx, kind agent.Kind, start time.Time) (string, error) {
	dir := filepath.Join(f.dirs.issues, strconv.Itoa(t.issue.Number), "sesiones")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", fmt.Errorf("preparar la carpeta de las sesiones: %w", err)
	}
	return filepath.Join(dir, sessionName(kind, start)), nil
}

// sessionName es el nombre, sin extensión, de los ficheros de una sesión de kind que empieza en
// start: <AAAAMMDD-HHMMSS>-<tipo>. Con la fecha de la línea de la sesión, que es start en segundos y
// con su desfase horario, da el mismo nombre.
func sessionName(kind agent.Kind, start time.Time) string {
	return start.Format("20060102-150405") + "-" + string(kind)
}

// copyInput guarda la entrada in en <base>.entrada.json y deja en el home del sandbox el Brain, la
// entrada y los esquemas de todos los tipos de agente, a los que remite contrato.md (especificación
// §4.5, §8.3). Devuelve el esquema de kind, el que se pasa a claude.
func (f *factory) copyInput(ctx context.Context, t *turnCtx, kind agent.Kind, in agent.Input, base string) ([]byte, error) {
	entry, err := in.JSON()
	if err != nil {
		return nil, fmt.Errorf("componer la entrada del agente: %w", err)
	}
	if err := os.WriteFile(filepath.Clean(base+".entrada.json"), entry, 0o600); err != nil {
		return nil, fmt.Errorf("guardar la entrada de la sesión: %w", err)
	}
	extra := map[string][]byte{inputPath: entry}
	for _, k := range agent.Kinds() {
		schema, err := agent.Schema(k, f.brain.Phases())
		if err != nil {
			return nil, fmt.Errorf("componer los esquemas del sandbox: %w", err)
		}
		extra[schemaPath(k)] = schema
	}
	var tar bytes.Buffer
	if err := f.brain.WriteHomeTar(&tar, extra); err != nil {
		return nil, fmt.Errorf("componer el home del sandbox: %w", err)
	}
	err = f.infra(ctx, "copiar el Brain y la entrada al sandbox", func(ctx context.Context) error {
		return f.boxErr(ctx, t.box, f.boxes.Copy(ctx, t.box, bytes.NewReader(tar.Bytes()), homeDirs))
	})
	return extra[schemaPath(kind)], err
}

// launch lanza claude con el skill de spec y el esquema schema en el sandbox de la vuelta
// (especificación §4.4), con su stdout en <base>.json y su stderr en <base>.err, escritos según
// llegan, y devuelve cómo ha acabado y su stdout.
func (f *factory) launch(ctx context.Context, t *turnCtx, spec brain.Spec, schema []byte, base string) (exit sandbox.Exit, stdout []byte, err error) {
	out, err := create(base + ".json")
	if err != nil {
		return exit, nil, err
	}
	defer func() { err = errors.Join(err, out.Close()) }()
	errw, err := create(base + ".err")
	if err != nil {
		return exit, nil, err
	}
	defer func() { err = errors.Join(err, errw.Close()) }()
	args := []string{
		"claude", "-p", "/" + spec.Skill + " ~/" + inputPath, "--model", spec.Model,
		"--dangerously-skip-permissions", "--output-format", "json", "--json-schema", string(schema),
	}
	exit, err = f.runInBox(ctx, t, t.box, "lanzar el agente "+spec.Skill, spec.Timeout, out, errw, args...)
	if err != nil {
		return exit, nil, err
	}
	if stdout, err = readBack(out); err != nil {
		return exit, nil, fmt.Errorf("leer la salida de la sesión: %w", err)
	}
	return exit, stdout, nil
}

// runInBox lanza args en el sandbox box con el límite limit, con su salida en out y errw (pueden ser
// el mismo fichero: exec no escribe a la vez en el mismo writer), dentro de infra con la operación
// what. infra solo repite si sbx no ha podido lanzar la orden, así que cada intento empieza con los
// ficheros vacíos: lo escrito no es de la orden. Si la orden ha acabado por el límite aunque no se
// haya podido parar el sandbox, no es error: repetirla sería lanzarla entera otra vez.
func (f *factory) runInBox(ctx context.Context, t *turnCtx, box, what string, limit time.Duration, out, errw *os.File, args ...string) (sandbox.Exit, error) {
	var exit sandbox.Exit
	err := f.infra(ctx, what, func(ctx context.Context) error {
		if err := rewind(out, errw); err != nil {
			return err
		}
		var err error
		exit, err = f.boxes.Run(ctx, box, limit, out, errw, args...)
		if err != nil && exit.TimedOut {
			t.log.Warn("no se ha podido parar el sandbox tras pasar el límite", "sandbox", box, "err", err)
			return nil
		}
		return f.boxErr(ctx, box, err)
	})
	return exit, err
}

// readBack lee file entero, desde el principio.
func readBack(file *os.File) ([]byte, error) {
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	return io.ReadAll(file)
}

// create crea el fichero name, o lo vacía, solo para la persona, para escribir y leer.
func create(name string) (*os.File, error) {
	return os.OpenFile(filepath.Clean(name), os.O_RDWR|os.O_CREATE|os.O_TRUNC, 0o600)
}

// rewind vacía files y los deja al principio.
func rewind(files ...*os.File) error {
	for _, file := range files {
		if err := file.Truncate(0); err != nil {
			return err
		}
		if _, err := file.Seek(0, io.SeekStart); err != nil {
			return err
		}
	}
	return nil
}

// readOutput lee el stdout de claude: la sesión y su structured_output validado con el esquema de
// kind. schemaErr es por qué no cumple el esquema.
func readOutput(kind agent.Kind, phases []string, stdout []byte) (s agent.Session, result json.RawMessage, schemaErr error) {
	// Sin objeto de resultado, ParseOutput da la sesión vacía, que es «sin JSON» (sessionResult).
	s, _ = agent.ParseOutput(stdout)
	result, schemaErr = agent.Decode[json.RawMessage](kind, phases, s.Structured)
	return s, result, schemaErr
}

// noOutput dice si claude no ha dejado un objeto de resultado: la sesión está vacía, porque claude
// siempre escribe subtype.
func noOutput(s agent.Session) bool {
	return s.Subtype == ""
}

// sessionResult es el resultado de una sesión en su línea de telemetría, en el orden de
// especificación §9.3: timeout (124 dentro del sandbox o el límite del host; sandbox ya pone TimedOut
// con el 124, pero la función no lo da por hecho), sin JSON (la sesión vacía, sin objeto de
// resultado), el subtype de claude si no es success, sin esquema (schemaErr: structured_output falta
// o no cumple el esquema) y success.
func sessionResult(exit sandbox.Exit, session agent.Session, schemaErr error) string {
	switch {
	case exit.TimedOut || exit.Code == 124:
		return resultTimeout
	case noOutput(session):
		return resultNoJSON
	case session.Subtype != resultSuccess:
		return session.Subtype
	case schemaErr != nil:
		return resultNoSchema
	}
	return resultSuccess
}

// sessionFailure es el fallo de una sesión que ha acabado con exit y con el resultado res
// (sessionResult), o nil si ha ido bien (arquitectura §7, clase 1). Primero el timeout; con un código
// distinto de 0, el motivo es «rc N» aunque la salida diga otra cosa; si no, el resultado de la
// línea (sin JSON, el subtype o sin esquema).
func sessionFailure(exit sandbox.Exit, res string) *failure {
	switch {
	case res == resultTimeout:
		return &failure{reason: resultTimeout}
	case exit.Code != 0:
		return &failure{reason: fmt.Sprintf("rc %d", exit.Code)}
	case res != resultSuccess:
		return &failure{reason: res}
	}
	return nil
}

// linePhase es la fase de la línea de una sesión de kind (formatos.md, «Telemetría»): la del
// agente de fase, phase; la que elige decidir-fase en su resultado validado result, o Error si
// falla; Fusionando en fusionar y Respondido en las respuestas.
func linePhase(kind agent.Kind, phase string, result json.RawMessage) string {
	switch kind {
	case agent.Phase:
		return phase
	case agent.Merge:
		return phaseMerging
	case agent.DecidePhase:
		var d agent.PhaseDecision
		if json.Unmarshal(result, &d) != nil {
			return phaseError
		}
		return d.Phase
	}
	return colAnswered
}

// sessionLine es la línea de telemetría de la sesión name (el tipo de agente o el skill de la
// fase) de la vuelta de t, con la fase phase, que empezó en start y acabó con exit y la salida s
// (formatos.md, «Telemetría»). Lo que la salida no trae va a null, y sin salida, todo lo de claude.
// Los tokens son los de usage, como en la versión en bash: modelUsage cuenta además los subagentes
// y va aparte, por modelo. El resultado y error los pone quien la llama.
func sessionLine(t *turnCtx, name, phase string, start time.Time, exit sandbox.Exit, s agent.Session) telemetry.Line {
	l := telemetry.Line{
		Date:       start,
		StartMs:    start.UnixMilli(),
		Issue:      t.issue.Number,
		Turn:       t.number,
		Phase:      phase,
		Session:    name,
		Where:      telemetry.WhereSandbox,
		RC:         new(exit.Code),
		DurationMs: exit.Elapsed.Milliseconds(),
	}
	if noOutput(s) {
		return l
	}
	if s.ID != "" {
		l.SessionID = new(s.ID)
	}
	l.ClaudeMs, l.APIMs, l.Turns, l.CostUSD = s.DurationMs, s.DurationAPIMs, s.Turns, s.CostUSD
	l.Subagents, l.Denied = s.Subagents, s.PermissionDenials
	u := s.Usage
	l.Tokens = &telemetry.Tokens{Input: u.Input, Output: u.Output, CacheRead: u.CacheRead, CacheWrite: u.CacheWrite, Thinking: u.Thinking}
	if s.Models != nil {
		l.Models = make(map[string]telemetry.ModelCost, len(s.Models))
		for model, m := range s.Models {
			l.Models[model] = telemetry.ModelCost{CostUSD: m.CostUSD, Input: m.Input, Output: m.Output, CacheRead: m.CacheRead, CacheWrite: m.CacheWrite}
		}
	}
	return l
}

// landCheck es lo que decide si los commits de una sesión se suben o se descartan (especificación
// §4.7).
type landCheck struct {
	failed      bool // la sesión ha fallado o se ha agotado la cuota
	answer      bool // respuestas-* ha respondido Humano o Cerrar; nunca en los demás tipos
	hasCommits  bool
	forbidden   bool // los commits tocan ficheros que el agente no puede tocar
	rewritten   bool // lo traído no desciende del HEAD de antes de la sesión
	badGitState bool // el sandbox no está en issue-N o tiene una operación de git a medias
	badMerge    bool // fusionar ha dejado hecho el merge con bloques de conflicto
}

// discardCommits dice si los commits de una sesión de kind se descartan (especificación §4.7, casos
// 1-3, 6 y 7): siempre que subirlos podría meter en GitHub algo sin comprobar o invalidar una ronda.
// Los de una sesión de fase o fusionar que falla, o se queda sin cuota, se suben: son trabajo de
// programación que decidir-fase volverá a mirar. Los de decidir-fase y respuestas-* no tienen
// sentido sin su salida.
func discardCommits(kind agent.Kind, c landCheck) bool {
	switch {
	case c.forbidden, c.rewritten, c.badGitState, c.badMerge:
		return true
	case c.answer && c.hasCommits:
		return true
	}
	return c.failed && (kind == agent.DecidePhase || isAnswer(kind))
}

// isAnswer dice si kind es uno de los agentes respuestas-*.
func isAnswer(kind agent.Kind) bool {
	return kind == agent.AnswersDoubts || kind == agent.AnswersClose
}

// forbidden devuelve los ficheros de files que el agente kind no puede cambiar (especificación §4.7):
// ninguno puede tocar do-proyecto; decidir-fase, solo <folder>/dudas.md; respuestas-*, solo lo de
// <folder>/; fase y fusionar, el resto. En fusionar, files son solo los que ha cambiado él y no
// llegan con el merge (checkMerge).
func forbidden(kind agent.Kind, folder string, files []string) []string {
	var bad []string
	for _, file := range files {
		if !mayChange(kind, folder, file) {
			bad = append(bad, file)
		}
	}
	return bad
}

func mayChange(kind agent.Kind, folder, file string) bool {
	switch {
	case strings.HasPrefix(file, doProyecto):
		return false
	case kind == agent.DecidePhase:
		return file == path.Join(folder, "dudas.md")
	case isAnswer(kind):
		return strings.HasPrefix(file, folder+"/")
	}
	return true
}

// closesRound dice si result, la salida validada de una sesión de kind, es una respuesta Humano o
// Cerrar de respuestas-*.
func closesRound(kind agent.Kind, result json.RawMessage) bool {
	if !isAnswer(kind) || result == nil {
		return false
	}
	var a agent.Answer
	return json.Unmarshal(result, &a) == nil && (a.Result == answerHuman || a.Result == answerClose)
}

// landFailure es el fallo de la vuelta que da land con c y los ficheros prohibidos bad, o nil.
func landFailure(c landCheck, bad []string) *failure {
	switch {
	case c.badGitState:
		return &failure{reason: "estado de git inválido"}
	case c.rewritten:
		return &failure{reason: "historia reescrita"}
	case c.forbidden:
		return &failure{reason: "ficheros prohibidos: " + strings.Join(bad, ", ")}
	case c.answer && c.hasCommits:
		return &failure{reason: resultNoSchema}
	}
	return nil
}

// land es el único camino por el que un commit del sandbox llega a GitHub (arquitectura §6,
// decisión 19). Tras la sesión s de kind, que empezó con el sandbox en before (un SHA completo),
// comprueba el estado de git del sandbox, trae issue-N al host, mira sus commits y sus ficheros,
// escribe la línea de la sesión y, según discardCommits, sube sus commits o devuelve el sandbox a
// before. En decidir-fase y respuestas-*, tras subir, tira lo que quede sin commit, para que no lo
// suba la sesión siguiente (especificación §4.7).
//
// Devuelve los commits de la sesión subidos a origin/issue-N, del más nuevo al más viejo (en fusionar,
// sin los que llegan con la rama de desarrollo: ver sessionCommits): siempre los que se han subido,
// también con error (si falla devolver el sandbox al HEAD traído tras subirlos). El error es
// un *failure de land (estado de git inválido, historia reescrita, ficheros prohibidos, Humano o
// Cerrar con commits, que es sin esquema, o el push de issue-N rechazado, que también devuelve el
// sandbox a before), o infraestructura, la parada o un error sin clase. El fallo o la cuota de la
// propia sesión no: quien llama los mira en s después de land, que ya ha subido o descartado sus
// commits. La línea de la sesión se escribe siempre, salvo con la parada. En fusionar, si descarta un
// merge hecho con bloques de conflicto, deja esos ficheros en t.blocks para la ronda conflictos.
func (f *factory) land(ctx context.Context, t *turnCtx, kind agent.Kind, before string, s sessionOutcome) ([]git.Commit, error) {
	b, err := f.bring(ctx, t, kind, before)
	if err != nil {
		if ctx.Err() == nil {
			// Sin lo traído no se sabe si hay commits: la línea lleva lo que dio la sesión.
			writeSessionLine(t, s, landCheck{})
		}
		return nil, err
	}
	b.check.failed = s.fail != nil || s.quota
	b.check.answer = closesRound(kind, s.result)
	writeSessionLine(t, s, b.check)
	if b.check.badMerge {
		t.blocks = b.blocks
	}
	if discardCommits(kind, b.check) {
		if err := f.resetBox(ctx, t, before); err != nil {
			return nil, err
		}
		if b.check.hasCommits {
			t.log.Info("commits de la sesión descartados", "tipo", kind, "commits", len(b.commits))
		}
		if fail := landFailure(b.check, b.forbidden); fail != nil {
			return nil, fail
		}
		return nil, nil
	}
	if b.check.hasCommits {
		if err := f.push(ctx, t, before, b.sha); err != nil {
			return nil, err
		}
		t.log.Info("commits subidos", "tipo", kind, "rama", issueBranch(t.issue.Number), "commits", len(b.commits))
	}
	if kind == agent.DecidePhase || isAnswer(kind) {
		if err := f.resetBox(ctx, t, b.sha); err != nil {
			return b.commits, err
		}
	}
	return b.commits, nil
}

// brought es lo que land ha traído del sandbox y lo que ha visto en ello.
type brought struct {
	check     landCheck    // sin failed ni answer, que son de la sesión
	sha       string       // issue-N en el sandbox
	commits   []git.Commit // los de la sesión (sessionCommits), si desciende de before
	forbidden []string     // los ficheros que el agente no podía tocar
	blocks    []string     // en fusionar, los ficheros con bloques de conflicto del merge hecho
}

// bring comprueba que el sandbox está en issue-N y sin nada a medias y, si es así, trae su issue-N
// (sin crear ninguna ref en el clon) y mira si desciende de before y qué ficheros cambia.
func (f *factory) bring(ctx context.Context, t *turnCtx, kind agent.Kind, before string) (brought, error) {
	var b brought
	branch := issueBranch(t.issue.Number)
	state, ok, err := f.gitState(ctx, t)
	if err != nil {
		return b, err
	}
	if !ok {
		t.log.Warn("el sandbox ha quedado con un estado de git inválido", "rama", state.Branch, "a medias", state.InProgress)
		b.check.badGitState = true
		return b, nil
	}
	if err := f.infra(ctx, "traer "+branch+" del sandbox", func(ctx context.Context) error {
		// El remoto sandbox-<n> solo existe con el sandbox en marcha.
		if err := f.boxErr(ctx, t.box, f.boxes.Wake(ctx, t.box)); err != nil {
			return err
		}
		var err error
		b.sha, err = f.repo.FetchSandbox(ctx, t.box, branch)
		return err
	}); err != nil {
		return b, err
	}
	b.check.hasCommits = b.sha != before
	if !b.check.hasCommits {
		return b, nil
	}
	ancestor, err := f.repo.IsAncestor(ctx, before, b.sha)
	if err != nil {
		return b, fmt.Errorf("comprobar lo traído del sandbox: %w", err)
	}
	if !ancestor {
		b.check.rewritten = true
		return b, nil
	}
	if b.commits, err = f.sessionCommits(ctx, t, kind, before, b.sha); err != nil {
		return b, err
	}
	files, err := f.repo.ChangedFiles(ctx, before, b.sha)
	if err != nil {
		return b, fmt.Errorf("leer los ficheros que cambian los commits del sandbox: %w", err)
	}
	own := files
	if kind == agent.Merge {
		if own, b.blocks, err = f.checkMerge(ctx, t.devSHA, b.sha, files); err != nil {
			return b, err
		}
		b.check.badMerge = len(b.blocks) > 0
	}
	b.forbidden = forbidden(kind, t.folder, own)
	b.check.forbidden = len(b.forbidden) > 0
	return b, nil
}

// sessionCommits son los commits que ha hecho la sesión de kind, que empezó en before y ha dejado
// issue-N en sha, del más nuevo al más viejo: before..sha y, en fusionar, sin los de before..devSHA,
// que llegan con el merge de la rama de desarrollo y no son de la sesión (especificación §4.6). El
// primero sigue siendo sha: sha desciende de before, así que si fuera alcanzable desde devSHA, before
// estaría dentro de devSHA, traer la rama de desarrollo no habría dado conflicto y fusionar no se
// habría lanzado.
func (f *factory) sessionCommits(ctx context.Context, t *turnCtx, kind agent.Kind, before, sha string) ([]git.Commit, error) {
	commits, err := f.repo.Log(ctx, before+".."+sha)
	if err != nil {
		return nil, fmt.Errorf("leer los commits traídos del sandbox: %w", err)
	}
	if kind != agent.Merge {
		return commits, nil
	}
	fromDev, err := f.repo.Log(ctx, before+".."+t.devSHA)
	if err != nil {
		return nil, fmt.Errorf("leer los commits que trae la rama de desarrollo: %w", err)
	}
	dev := make(map[string]bool, len(fromDev))
	for _, c := range fromDev {
		dev[c.SHA] = true
	}
	return slices.DeleteFunc(commits, func(c git.Commit) bool { return dev[c.SHA] }), nil
}

// checkMerge mira lo que ha traído fusionar, sha, con los ficheros files que cambia desde el HEAD de
// antes de la sesión (especificación §4.6, §4.7). own son los de files que tampoco están como en
// devSHA, el commit de la rama de desarrollo que se trae (ownFiles): los que cambia la propia sesión.
// blocks son los de own con bloques de conflicto si devSHA ya está dentro de sha: el merge se ha hecho
// con ellos.
func (f *factory) checkMerge(ctx context.Context, devSHA, sha string, files []string) (own, blocks []string, err error) {
	if own, err = f.ownFiles(ctx, devSHA, sha, files); err != nil {
		return nil, nil, err
	}
	merged, err := f.repo.IsAncestor(ctx, devSHA, sha)
	if err != nil {
		return nil, nil, fmt.Errorf("mirar si fusionar ha traído la rama de desarrollo: %w", err)
	}
	if !merged || len(own) == 0 {
		return own, nil, nil
	}
	conflicts, err := f.conflictFiles(ctx, sha, own)
	if err != nil {
		return nil, nil, err
	}
	for _, c := range conflicts {
		blocks = append(blocks, c.Path)
	}
	return own, blocks, nil
}

// ownFiles son los de files que en sha no están como en devSHA, el commit de la rama de desarrollo
// que se trae. Los demás llegan tal cual con el merge, también los cambios de la persona en
// do-proyecto. Un fichero con un conflicto sin resolver nunca está como en devSHA, y uno que llega tal
// cual de la rama de desarrollo puede llevar un bloque de conflicto a propósito (un ejemplo en la
// documentación).
func (f *factory) ownFiles(ctx context.Context, devSHA, sha string, files []string) ([]string, error) {
	fromDev, err := f.repo.ChangedFiles(ctx, devSHA, sha)
	if err != nil {
		return nil, fmt.Errorf("leer los ficheros que no están como en la rama de desarrollo: %w", err)
	}
	var own []string
	for _, file := range files {
		if slices.Contains(fromDev, file) {
			own = append(own, file)
		}
	}
	return own, nil
}

// conflictFiles son los ficheros de files con bloques de conflicto completos en el commit sha, cada
// uno una vez, en el orden en que salen, con las líneas donde empiezan sus bloques.
func (f *factory) conflictFiles(ctx context.Context, sha string, files []string) ([]comment.ConflictFile, error) {
	markers, err := f.repo.ConflictMarkers(ctx, sha, files)
	if err != nil {
		return nil, fmt.Errorf("buscar bloques de conflicto: %w", err)
	}
	var out []comment.ConflictFile
	for _, m := range markers {
		// Cada uno es "fichero:línea".
		i := strings.LastIndex(m, ":")
		line, err := strconv.Atoi(m[i+1:])
		if err != nil {
			return nil, fmt.Errorf("leer el bloque de conflicto %q: %w", m, err)
		}
		k := slices.IndexFunc(out, func(c comment.ConflictFile) bool { return c.Path == m[:i] })
		if k < 0 {
			k = len(out)
			out = append(out, comment.ConflictFile{Path: m[:i]})
		}
		out[k].Lines = append(out[k].Lines, line)
	}
	return out, nil
}

// gitState lee el estado de git del sandbox de la vuelta y dice si es válido: en issue-N y sin
// ninguna operación de git a medias (especificación §4.7).
func (f *factory) gitState(ctx context.Context, t *turnCtx) (state sandbox.GitState, ok bool, err error) {
	err = f.infra(ctx, "mirar el estado de git del sandbox", func(ctx context.Context) error {
		var err error
		state, err = f.boxes.GitState(ctx, t.box)
		return f.boxErr(ctx, t.box, err)
	})
	return state, err == nil && state.Branch == issueBranch(t.issue.Number) && state.InProgress == "", err
}

// head es el HEAD de issue-N tras subir commits, los que ha devuelto land (del más nuevo al más
// viejo) sobre before.
func head(commits []git.Commit, before string) string {
	if len(commits) == 0 {
		return before
	}
	return commits[0].SHA
}

// commentCommits son los commits como los da git log (del más nuevo al más viejo), de land o de Log,
// como los enseña un comentario: del más viejo al más nuevo, como git log --reverse en la versión en
// bash.
func commentCommits(commits []git.Commit) []comment.Commit {
	out := make([]comment.Commit, len(commits))
	for i, c := range commits {
		out[len(commits)-1-i] = comment.Commit{SHA: c.SHA, Subject: c.Subject}
	}
	return out
}

// issueFolder es la carpeta_issue del issue n de título title (especificación §4.5): de entre
// existing, las carpetas de plans en issue-N, la que se llama <n>-algo; si no hay ninguna,
// <plans>/<n>-<Slug(title)>. Con más de una, el Engine no elige: es un fallo de la vuelta.
func issueFolder(plans string, n int, title string, existing []string) (string, error) {
	prefix := path.Join(plans, strconv.Itoa(n)) + "-"
	var found []string
	for _, dir := range existing {
		if strings.HasPrefix(dir, prefix) {
			found = append(found, dir)
		}
	}
	switch len(found) {
	case 0:
		return prefix + brain.Slug(title), nil
	case 1:
		return found[0], nil
	}
	return "", &failure{reason: "varias carpetas de planes"}
}

// writeSessionLine escribe la línea de la sesión s (especificación §9.3). Su resultado es el que dio
// la sesión, salvo que después se haya visto que no cumple el esquema: una respuesta Humano o
// Cerrar con commits, o el fallo sin esquema que ha puesto en s quien llama. Si no se puede
// escribir se apunta y se sigue: la línea solo es para las tablas de «Cerrado», y parar aquí dejaría
// los commits sin subir ni descartar.
func writeSessionLine(t *turnCtx, s sessionOutcome, c landCheck) {
	l := s.line
	if c.answer && c.hasCommits || s.fail != nil && s.fail.reason == resultNoSchema {
		l.Result, l.Error = resultNoSchema, new(true)
	}
	if err := t.tel.Append(l); err != nil {
		t.log.Warn("no se ha podido escribir la línea de la sesión en la telemetría", "sesión", l.Session, "err", err)
	}
}

// push sube sha, traído del sandbox, a issue-N con pushIssue. Si GitHub lo rechaza, el sandbox vuelve
// a before (especificación §4.7 caso 5). La vuelta siguiente parte de origin/issue-N.
func (f *factory) push(ctx context.Context, t *turnCtx, before, sha string) error {
	fail := f.pushIssue(ctx, t.issue.Number, sha)
	if fail == nil || classify(fail) != classIssue {
		return fail
	}
	if err := f.resetBox(ctx, t, before); err != nil {
		// El error lleva los dos: errors.As da el motivo del push, y classify, la parada o
		// errWouldWait del reset, que mandan sobre el fallo.
		return errors.Join(fail, err)
	}
	return fail
}

// pushIssue sube sha a issue-n, del sandbox o del merge en el host. Si GitHub lo rechaza (alguien ha
// subido a issue-N durante la vuelta, una protección de rama o un hook), repetir no lo arregla y no
// se fuerza nada: es un *failure, «push rechazado» o «push rechazado por GitHub: <mensaje>»
// (especificación §4.7 caso 5, decisión 45). El de «push rechazado» envuelve además git.ErrRejected:
// el cierre lo reconoce para empezar otro intento.
func (f *factory) pushIssue(ctx context.Context, n int, sha string) error {
	err := f.pushBranch(ctx, issueBranch(n), sha)
	if err == nil || classify(err) != classIssue {
		return err
	}
	if errors.Is(err, git.ErrRejected) {
		return fmt.Errorf("%w: %w", &failure{reason: "push rechazado"}, err)
	}
	// El de *git.PushRefusedError ya es «push rechazado por GitHub: <mensaje>» (unrepeatable).
	return asFailure(err)
}

// pushBranch sube sha a la rama branch de origin dentro de infra, solo si es de avance rápido. Se
// puede repetir: si un intento anterior ya entró aunque diera error, el remoto ya está en sha y no
// sube nada. Un *git.PushRefusedError sale como el *failure de unrepeatable; git.ErrRejected, tal
// cual.
func (f *factory) pushBranch(ctx context.Context, branch, sha string) error {
	return f.infra(ctx, "subir "+branch, func(ctx context.Context) error {
		remote, err := f.repo.RemoteSHA(ctx, branch)
		if err != nil || remote == sha {
			return err
		}
		return f.repo.Push(ctx, sha, branch)
	})
}

// resetBox deja el sandbox de la vuelta en issue-N, exactamente en sha, sin nada a medias ni
// cambios sin commit.
func (f *factory) resetBox(ctx context.Context, t *turnCtx, sha string) error {
	return f.infra(ctx, "devolver el sandbox a "+sha, func(ctx context.Context) error {
		return f.boxErr(ctx, t.box, f.boxes.ResetTo(ctx, t.box, issueBranch(t.issue.Number), sha))
	})
}
