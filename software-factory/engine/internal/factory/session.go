package factory

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// Lo que hay en la carpeta de una sesión, issues/<N>/sesiones/<sessionName>/.
const (
	sessionInput   = "entrada"           // carpeta: la única que ve el agente, de solo lectura
	sessionEntry   = "entrada.json"      // dentro de entrada/
	sessionSchemas = "esquemas"          // carpeta dentro de entrada/: <tipo>.v1.json
	sessionOutput  = "salida"            // carpeta de resultados de agent-sandbox
	sessionLog     = "agent-sandbox.log" // stdout y stderr de agent-sandbox
	sessionText    = "texto.txt"         // el último mensaje del agente
)

// doProyecto es el skill del proyecto: ningún agente puede cambiarlo.
const doProyecto = ".claude/skills/do-software-factory-build/"

// Los resultados de una sesión en su línea de telemetría, además del subtype
// de claude cuando no es success.
const (
	resultTimeout  = "timeout"
	resultNoJSON   = "sin JSON"
	resultNoSchema = "sin esquema"
	resultSuccess  = "success"
)

// Las fases de la línea de una sesión que no son del Brain (ver formato-telemetria.md de la wiki).
const (
	phaseMerging = "Fusionando"
	phaseError   = "Error"
)

// phaseFinished es la fase que da decidir-fase cuando el issue está terminado.
const phaseFinished = "Terminado"

// Los resultados de respuestas-*. Humano y Cerrar cierran la ronda o la dejan
// en Humano: con commits son fallo de esquema.
const (
	answerPending = "Pendiente"
	answerHuman   = "Humano"
	answerClose   = "Cerrar"
)

// sessionOutcome es lo que ha dejado la sesión de un agente: runAgent lo rellena, y land y quien
// llama lo leen. Quien llama, si ve después que la salida no vale aunque haya
// pasado el esquema, marca la sesión como «sin esquema» poniendo fail = &infra.Failure{Reason:
// resultNoSchema} y result = nil antes de land: es la única forma de hacerlo, y así land escribe la
// línea con ese resultado y descarta lo que haya que descartar. line no se toca fuera de runAgent y
// land.
type sessionOutcome struct {
	before string              // el HEAD del worktree al lanzar el agente
	run    sandboxes.RunResult // con Status vacío si el agente no ha dejado result.json
	result json.RawMessage     // structured_output ya validado; nil si falló
	fail   *infra.Failure      // timeout, rc, sin JSON, sin esquema...; nil si fue bien
	quota  bool                // cuota agotada
	line   telemetry.Line      // la línea de la sesión, que escribe land
}

// err es cómo acaba la vuelta por la sesión: infra.ErrQuota con la cuota agotada, su *infra.Failure si ha
// fallado y nil si ha ido bien. Quien llama lo mira después de land, que ya ha subido o descartado
// sus commits.
func (s sessionOutcome) err() error {
	switch {
	case s.quota:
		return infra.ErrQuota
	case s.fail != nil:
		return s.fail
	}
	return nil
}

// runAgent lanza el agente kind del Brain en una VM nueva sobre el worktree del issue de la vuelta,
// con la entrada in, en la que quien llama ha puesto lo propio del tipo (fase, motivo, estado,
// fases, ronda, desarrollo...) y runAgent pone lo común. Antes deja el worktree como origin más lo
// que haya subido otro (sessionStart), salvo en fusionar, que trabaja sobre el merge a medias.
// Guarda la sesión en issues/<N>/sesiones/ y prepara su línea de telemetría, que escribe land cuando
// sabe si hay commits.
//
// Cómo ha ido la sesión (timeout, rc, salida sin JSON o sin esquema, cuota) va en sessionOutcome,
// nunca en el error. El error es lo que no ha dejado lanzarla o guardarla: infraestructura, la
// parada o infra.ErrWouldWait, el *infra.Failure de la rama que ha divergido de origin, o un error
// sin clase (el disco, el Brain, git) que quien llama pasa por asFailure. Con error no hay línea de
// sesión.
func (f *factory) runAgent(ctx context.Context, t *turnCtx, kind agent.Kind, in agent.Input) (sessionOutcome, error) {
	spec := f.brain.Agent(kind, in.Phase)
	before, err := f.sessionStart(ctx, t, kind)
	if err != nil {
		return sessionOutcome{}, err
	}
	if err := f.fillInput(ctx, t, kind, &in); err != nil {
		return sessionOutcome{}, err
	}
	start := time.Now()
	dir, err := f.sessionDir(t, kind, start)
	if err != nil {
		return sessionOutcome{}, err
	}
	input, schema, err := f.writeInput(dir, kind, in)
	if err != nil {
		return sessionOutcome{}, err
	}
	t.log.Info("agente lanzado", "tipo", kind, "skill", spec.Skill, "sesión", dir)
	run, err := f.launch(ctx, t, spec, input, schema, dir)
	// Con la cuota agotada la sesión ha corrido: tiene línea y sus commits se miran.
	quota := errors.Is(err, sandboxes.ErrQuota)
	if err != nil && !quota {
		return sessionOutcome{}, err
	}
	elapsed := time.Since(start)
	o := sessionOutcome{before: before, run: run, quota: quota}
	result, schemaErr := agent.Decode[json.RawMessage](kind, f.brain.Phases(), run.StructuredOutput)
	if err := os.WriteFile(filepath.Join(dir, sessionText), []byte(run.FinalMessage), 0o600); err != nil {
		return sessionOutcome{}, fmt.Errorf("guardar el texto de la sesión: %w", err)
	}
	res := sessionResult(run, schemaErr)
	if !quota {
		if o.fail = sessionFailure(run, res); o.fail == nil {
			o.result = result
		}
	}
	name := string(kind)
	if kind == agent.Phase {
		name = spec.Skill
	}
	o.line = telemetry.SessionLine(t.issue.Number, t.number, name, linePhase(kind, in.Phase, o.result), start, telemetryRun(run, elapsed))
	o.line.Result, o.line.Error = res, new(run.IsError || res != resultSuccess)
	t.log.Info("agente acabado", "tipo", kind, "rc", run.ExitCode, "duración", elapsed, "resultado", res, "cuota", o.quota)
	if res == resultNoSchema {
		t.log.Warn("la salida del agente no cumple su esquema", "tipo", kind, "err", schemaErr)
	}
	return o, nil
}

// sessionStart deja el worktree del issue de la vuelta listo para una sesión de kind y devuelve su
// HEAD, el de antes de la sesión: en la rama del issue, sin restos de una sesión cortada
// (restoreWorktree) y con lo que la persona haya subido. En fusionar no lo toca: tiene el merge a
// medias. Si la persona ha reescrito la rama entre lo uno y lo otro, es un fallo del issue.
func (f *factory) sessionStart(ctx context.Context, t *turnCtx, kind agent.Kind) (string, error) {
	n := t.issue.Number
	if kind != agent.Merge {
		if err := f.pullWorktree(ctx, n); err != nil {
			return "", err
		}
	}
	wt, err := f.ws.Worktree(ctx, n)
	if err != nil {
		return "", err
	}
	sha, err := wt.RevParse(ctx, "HEAD")
	if err != nil {
		return "", fmt.Errorf("leer el HEAD del worktree: %w", err)
	}
	return sha, nil
}

// pullWorktree deja el worktree del issue n, que tiene que existir, como origin/<rama> de ahora: sin
// restos (restoreWorktree) y con lo que la persona haya subido. Si reescribe la rama entre lo uno y
// lo otro, es un fallo del issue.
func (f *factory) pullWorktree(ctx context.Context, n int) error {
	if err := f.restoreWorktree(ctx, n); err != nil {
		return err
	}
	_, err := f.ws.Pull(ctx, n)
	if errors.Is(err, workspace.ErrOriginMoved) {
		return fmt.Errorf("%w: %w", &infra.Failure{Reason: "la rama ha divergido de origin"}, err)
	}
	return err
}

// restoreWorktree deja el worktree del issue n, si lo tiene, como lo publicado en origin/<rama>: en
// su rama, sin nada a medias, sin cambios sin commitear y sin commits sin subir. Todo eso es de una
// sesión o de una vuelta cortada: no ha pasado por land y no se sube.
func (f *factory) restoreWorktree(ctx context.Context, n int) error {
	err := f.ws.Discard(ctx, n, "")
	if errors.Is(err, workspace.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("limpiar el worktree: %w", err)
	}
	return nil
}

// fillInput pone en in lo común a todos los tipos de agente.
func (f *factory) fillInput(ctx context.Context, t *turnCtx, kind agent.Kind, in *agent.Input) error {
	n := t.issue.Number
	comments, err := f.issues.Comments(ctx, n)
	if err != nil {
		return err
	}
	branch, err := f.ws.Branch(ctx, n)
	if err != nil {
		return err
	}
	in.Version, in.Kind, in.Turn = 1, kind, t.number
	in.Issue = agent.Issue{Repo: f.cfg.Repo.String(), Number: n, Title: t.issue.Title, Body: t.issue.Body, URL: t.issue.URL}
	in.Comments = factoryComments(comments, f.issues.Account().Login)
	in.Folder, in.IssueBranch = t.folder, branch
	in.DevBranch, in.Wiki, in.Plans = f.cfg.DevBranch, f.cfg.Wiki, f.cfg.Plans
	return nil
}

// factoryComments son los comentarios de la fábrica de comments (de la cuenta del token, account, y
// con la marca), en su orden y sin marcas. Son los únicos que ve el agente: los demás, también los
// de la cuenta del token sin la marca, son de personas y en un repositorio público pueden llevar
// instrucciones. Sin ninguno, una lista vacía: el agente ve [] y no null.
func factoryComments(comments []issues.Comment, account string) []agent.Comment {
	out := []agent.Comment{}
	for _, c := range comments {
		if comment.IsFactory(c.Body, c.Author, account) {
			out = append(out, agent.Comment{Date: c.Created, Body: comment.Strip(c.Body)})
		}
	}
	return out
}

// skills es la carpeta con los skills del Brain que ven los agentes (ver ExtractSkills de
// managers/sandboxes).
func (d dirs) skills() string {
	return filepath.Join(d.root, "brain", "skills")
}

// sessionDir crea la carpeta de una sesión de kind que empieza en start:
// issues/<N>/sesiones/<sessionName>/.
func (f *factory) sessionDir(t *turnCtx, kind agent.Kind, start time.Time) (string, error) {
	dir := filepath.Join(f.dirs.issues, strconv.Itoa(t.issue.Number), "sesiones", sessionName(kind, start))
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", fmt.Errorf("preparar la carpeta de la sesión: %w", err)
	}
	return dir, nil
}

// sessionName es el nombre de la carpeta de una sesión de kind que empieza en
// start: <AAAAMMDD-HHMMSS>-<tipo>. Con la fecha de la línea de la sesión, que es start en segundos y
// con su desfase horario, da el mismo nombre.
func sessionName(kind agent.Kind, start time.Time) string {
	return start.Format("20060102-150405") + "-" + string(kind)
}

// writeInput escribe en <dir>/entrada/ la entrada in y los esquemas de todos los tipos de agente, a
// los que remite contrato.md. Devuelve las rutas de entrada.json y del esquema de kind.
func (f *factory) writeInput(dir string, kind agent.Kind, in agent.Input) (input, schema string, err error) {
	entry, err := in.JSON()
	if err != nil {
		return "", "", fmt.Errorf("componer la entrada del agente: %w", err)
	}
	entryDir := filepath.Join(dir, sessionInput)
	schemas := filepath.Join(entryDir, sessionSchemas)
	for _, d := range []string{entryDir, schemas} {
		if err := readable(d, os.MkdirAll(d, 0o750), 0o755); err != nil {
			return "", "", fmt.Errorf("preparar la entrada de la sesión: %w", err)
		}
	}
	input = filepath.Join(entryDir, sessionEntry)
	if err := readable(input, os.WriteFile(input, entry, 0o600), 0o644); err != nil {
		return "", "", fmt.Errorf("guardar la entrada de la sesión: %w", err)
	}
	for _, k := range agent.Kinds() {
		data, err := agent.Schema(k, f.brain.Phases())
		if err != nil {
			return "", "", fmt.Errorf("componer los esquemas de la sesión: %w", err)
		}
		file := filepath.Join(schemas, string(k)+".v1.json")
		if err := readable(file, os.WriteFile(file, data, 0o600), 0o644); err != nil {
			return "", "", fmt.Errorf("guardar los esquemas de la sesión: %w", err)
		}
		if k == kind {
			schema = file
		}
	}
	return input, schema, nil
}

// readable deja name, creado con el error err, con los permisos mode, que lo dejan leer a cualquiera:
// dentro de la VM el agente no tiene por qué ser el mismo usuario. Aparte y después de crearlo: así
// no depende del umask. En el host lo protegen las carpetas de encima, que son solo de la persona.
func readable(name string, err error, mode os.FileMode) error {
	if err != nil {
		return err
	}
	return os.Chmod(name, mode)
}

// launch lanza el agente con el skill de spec sobre el worktree del issue, con la entrada del
// fichero input, de la que ve toda su carpeta, y el esquema del fichero schema. La carpeta de
// resultados es <dir>/salida/ y lo que escribe agent-sandbox va a <dir>/agent-sandbox.log. Los
// reintentos por la infraestructura son los del Manager de los sandboxes.
func (f *factory) launch(ctx context.Context, t *turnCtx, spec brain.Spec, input, schema, dir string) (run sandboxes.RunResult, err error) {
	wt, err := f.ws.Worktree(ctx, t.issue.Number)
	if err != nil {
		return run, err
	}
	log, err := create(filepath.Join(dir, sessionLog))
	if err != nil {
		return run, err
	}
	defer func() { err = errors.Join(err, log.Close()) }()
	author := f.cfg.GitAuthor
	return f.boxes.Run(ctx, sandboxes.RunSpec{
		Project:    wt.Dir(),
		Output:     filepath.Join(dir, sessionOutput),
		Log:        log,
		Prompt:     "/" + spec.Skill + " " + input,
		Model:      spec.Model,
		Timeout:    spec.Timeout,
		Skills:     []string{f.dirs.skills()},
		Mounts:     []string{filepath.Dir(input)},
		JSONSchema: schema,
		// Los GIT_COMMITTER_* no llegan a la VM.
		Env: []string{"GIT_AUTHOR_NAME=" + author.Name, "GIT_AUTHOR_EMAIL=" + author.Email},
	})
}

// create crea el fichero name, o lo vacía, solo para la persona, para escribir y leer.
func create(name string) (*os.File, error) {
	return os.OpenFile(filepath.Clean(name), os.O_RDWR|os.O_CREATE|os.O_TRUNC, 0o600)
}

// sessionResult es el resultado de una sesión en su línea de telemetría, en este orden: timeout, sin
// JSON (sin result.json), el result_subtype si ha fallado, sin esquema (schemaErr: structured_output
// falta o no cumple el esquema; con la cuota agotada la línea sigue también al esquema) y success.
func sessionResult(run sandboxes.RunResult, schemaErr error) string {
	switch {
	case run.Status == sandboxes.StatusTimeout:
		return resultTimeout
	case run.Status == "":
		return resultNoJSON
	case run.Status == sandboxes.StatusFailed:
		return cmp.Or(run.ResultSubtype, string(run.Status))
	case schemaErr != nil:
		return resultNoSchema
	}
	return resultSuccess
}

// sessionFailure es el fallo de una sesión que ha acabado como run y con el resultado res
// (sessionResult), o nil si ha ido bien. Primero el timeout; con un código
// distinto de 0, el motivo es «rc N» aunque la salida diga otra cosa; si no, el resultado de la
// línea (sin JSON, el subtype o sin esquema).
func sessionFailure(run sandboxes.RunResult, res string) *infra.Failure {
	switch {
	case res == resultTimeout:
		return &infra.Failure{Reason: resultTimeout}
	case run.ExitCode != 0:
		return &infra.Failure{Reason: fmt.Sprintf("rc %d", run.ExitCode)}
	case res != resultSuccess:
		return &infra.Failure{Reason: res}
	}
	return nil
}

// telemetryRun es lo que se anota de la sesión run, que ha tardado elapsed. Sin result.json no hay
// código de salida y la duración es la medida aquí.
func telemetryRun(run sandboxes.RunResult, elapsed time.Duration) telemetry.Run {
	out := telemetry.Run{
		DurationMs:        run.DurationMs,
		AgentDurationMs:   run.AgentDurationMs,
		DurationAPIMs:     run.DurationAPIMs,
		Turns:             run.Turns,
		CostUSD:           run.CostUSD,
		Tokens:            (*telemetry.Tokens)(run.Tokens),
		Subagents:         run.AgentSubagents,
		PermissionDenials: run.PermissionDenials,
		SessionID:         run.SessionID,
	}
	if run.Status != "" {
		out.ExitCode = &run.ExitCode
	} else {
		out.DurationMs = elapsed.Milliseconds()
	}
	if run.Models != nil {
		out.Models = make(map[string]telemetry.ModelCost, len(run.Models))
		for name, use := range run.Models {
			out.Models[name] = telemetry.ModelCost{Tokens: telemetry.Tokens(use.Tokens), CostUSD: use.CostUSD}
		}
	}
	return out
}

// linePhase es la fase de la línea de una sesión de kind (ver formato-telemetria.md de la wiki): la
// del agente de fase, phase; la que elige decidir-fase en su resultado validado result, o Error si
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

// landCheck es lo que decide si los commits de una sesión se suben o se descartan.
type landCheck struct {
	failed      bool // la sesión ha fallado o se ha agotado la cuota
	answer      bool // respuestas-* ha respondido Humano o Cerrar; nunca en los demás tipos
	hasCommits  bool
	forbidden   bool // los commits tocan ficheros que el agente no puede tocar
	rewritten   bool // el worktree no está en la rama del issue o no desciende del HEAD de antes
	badGitState bool // el worktree tiene una operación de git a medias
}

// discardCommits dice si los commits de una sesión de kind se descartan: siempre que subirlos
// podría meter en GitHub algo sin comprobar o invalidar una ronda. Los de una sesión de fase
// que falla, o se queda sin cuota, se suben: son trabajo de programación que decidir-fase
// volverá a mirar. Los de decidir-fase y respuestas-* no tienen sentido sin su salida.
func discardCommits(kind agent.Kind, c landCheck) bool {
	switch {
	case c.forbidden, c.rewritten, c.badGitState:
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

// forbidden devuelve los ficheros de files que el agente kind no puede cambiar:
// ninguno puede tocar do-software-factory-build; decidir-fase, solo <folder>/dudas.md; respuestas-*, solo lo de
// <folder>/; fase y fusionar, el resto. En fusionar, files son solo los que ha cambiado él y no
// llegan con el merge (MergeChanges de managers/workspace).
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
func landFailure(c landCheck, bad []string) *infra.Failure {
	switch {
	case c.badGitState:
		return &infra.Failure{Reason: "estado de git inválido"}
	case c.rewritten:
		return &infra.Failure{Reason: "historia reescrita"}
	case c.forbidden:
		return &infra.Failure{Reason: "ficheros prohibidos: " + strings.Join(bad, ", ")}
	case c.answer && c.hasCommits:
		return &infra.Failure{Reason: resultNoSchema}
	}
	return nil
}

// land es el único camino por el que un commit de un agente llega a GitHub, salvo el del merge de
// fusionar, que lo cierra git-manager. Tras la sesión s de kind mira el worktree del issue (que siga
// en la rama del issue, sin nada a medias y descendiendo de s.before), sus commits y sus ficheros,
// escribe la línea de la sesión y, según discardCommits, sube sus commits o devuelve el worktree a
// s.before. En decidir-fase y respuestas-*, tras subir, tira lo que quede sin commit, para que no lo
// suba la sesión siguiente.
//
// Devuelve los commits de la sesión subidos a la rama del issue en origin, del más nuevo al más
// viejo: siempre los que se han subido, también con error (si falla limpiar el worktree tras
// subirlos). El error es un *infra.Failure de land (estado de git inválido, historia reescrita,
// ficheros prohibidos, Humano o Cerrar con commits, que es sin esquema, o el push rechazado, que
// también devuelve el worktree a s.before), o infraestructura, la parada o un error sin clase. El
// fallo o la cuota de la propia sesión no: quien llama los mira en s después de land, que ya ha
// subido o descartado sus commits. La línea de la sesión se escribe siempre, salvo con la parada.
func (f *factory) land(ctx context.Context, t *turnCtx, kind agent.Kind, s sessionOutcome) ([]workspace.Commit, error) {
	b, err := f.bring(ctx, t, kind, s.before)
	if err != nil {
		if ctx.Err() == nil {
			// Sin mirar el worktree no se sabe si hay commits: la línea lleva lo que dio la sesión.
			writeSessionLine(t, s, landCheck{})
		}
		return nil, err
	}
	b.check.failed = s.fail != nil || s.quota
	b.check.answer = closesRound(kind, s.result)
	writeSessionLine(t, s, b.check)
	if !b.check.badGitState && !b.check.rewritten {
		warnLostCommits(t, s.run.Commits, b.commits)
	}
	n := t.issue.Number
	if discardCommits(kind, b.check) {
		// Antes de cualquier Fetch: Discard no baja de origin/<rama>.
		if err := f.ws.Discard(ctx, n, s.before); err != nil {
			return nil, fmt.Errorf("descartar la sesión: %w", err)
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
		if err := f.push(ctx, t, s.before); err != nil {
			return nil, err
		}
		t.log.Info("commits subidos", "tipo", kind, "commits", len(b.commits))
	}
	if kind == agent.DecidePhase || isAnswer(kind) {
		if err := b.wt.Clean(ctx); err != nil {
			return b.commits, fmt.Errorf("limpiar el worktree tras la sesión: %w", err)
		}
	}
	return b.commits, nil
}

// warnLostCommits apunta los commits que la ejecución dice que ha hecho el agente, declared, y que
// no están entre los de la sesión, commits: los ha quitado él mismo, o un intento posterior.
func warnLostCommits(t *turnCtx, declared []sandboxes.Commit, commits []workspace.Commit) {
	for _, d := range declared {
		if !slices.ContainsFunc(commits, func(c workspace.Commit) bool { return c.SHA == d.SHA }) {
			t.log.Warn("un commit del agente no está en la rama del issue", "commit", d.SHA, "asunto", d.Subject)
		}
	}
}

// brought es lo que land ha visto en el worktree tras una sesión.
type brought struct {
	check     landCheck          // sin failed ni answer, que son de la sesión
	wt        *workspace.Local   // el worktree del issue
	sha       string             // su HEAD, con el commit de restos si lo hay
	commits   []workspace.Commit // los de la sesión, del más nuevo al más viejo, si desciende de before
	forbidden []string           // los ficheros que el agente no podía tocar
}

// bring comprueba que el worktree del issue sigue en su rama y sin nada a medias y, si es así, mira
// si su HEAD desciende de before y qué commits y ficheros añade. Lo que se comprueba es el HEAD, que
// es lo que se sube, y no el commit final que dice la ejecución: después puede haber un commit de
// restos.
func (f *factory) bring(ctx context.Context, t *turnCtx, kind agent.Kind, before string) (brought, error) {
	var b brought
	wt, onBranch, inProgress, err := f.worktreeState(ctx, t)
	if err != nil {
		return b, err
	}
	b.wt = wt
	b.check.badGitState = inProgress != ""
	b.check.rewritten = !onBranch
	if b.check.badGitState || b.check.rewritten {
		t.log.Warn("el worktree ha quedado con un estado de git inválido", "en la rama del issue", onBranch, "a medias", inProgress)
		return b, nil
	}
	if b.sha, err = wt.RevParse(ctx, "HEAD"); err != nil {
		return b, fmt.Errorf("leer el HEAD del worktree: %w", err)
	}
	b.check.hasCommits = b.sha != before
	if !b.check.hasCommits {
		return b, nil
	}
	ancestor, err := wt.IsAncestor(ctx, before, b.sha)
	if err != nil {
		return b, fmt.Errorf("comprobar lo que ha dejado el agente: %w", err)
	}
	if !ancestor {
		b.check.rewritten = true
		return b, nil
	}
	if b.commits, err = wt.Log(ctx, before+".."+b.sha); err != nil {
		return b, fmt.Errorf("leer los commits de la sesión: %w", err)
	}
	files, err := wt.ChangedFiles(ctx, before, b.sha)
	if err != nil {
		return b, fmt.Errorf("leer los ficheros que cambian los commits de la sesión: %w", err)
	}
	b.forbidden = forbidden(kind, t.folder, files)
	b.check.forbidden = len(b.forbidden) > 0
	return b, nil
}

// worktreeState da el git del worktree del issue de la vuelta y dice si está en la rama del issue y
// qué operación de git tiene a medias ("" si ninguna).
func (f *factory) worktreeState(ctx context.Context, t *turnCtx) (wt *workspace.Local, onBranch bool, inProgress string, err error) {
	n := t.issue.Number
	if wt, err = f.ws.Worktree(ctx, n); err != nil {
		return nil, false, "", err
	}
	branch, err := f.ws.Branch(ctx, n)
	if err != nil {
		return nil, false, "", err
	}
	head, err := wt.HeadBranch(ctx)
	if err != nil {
		return nil, false, "", fmt.Errorf("leer la rama del worktree: %w", err)
	}
	if inProgress, err = wt.InProgress(ctx); err != nil {
		return nil, false, "", fmt.Errorf("mirar si el worktree tiene algo a medias: %w", err)
	}
	return wt, head == branch, inProgress, nil
}

// head es el HEAD de la rama del issue tras subir commits, los que ha devuelto land (del más nuevo al más
// viejo) sobre before.
func head(commits []workspace.Commit, before string) string {
	if len(commits) == 0 {
		return before
	}
	return commits[0].SHA
}

// commentCommits son los commits como los da git log (del más nuevo al más viejo), de land o de Log,
// como los enseña un comentario: del más viejo al más nuevo, como git log --reverse en la versión en
// bash.
func commentCommits(commits []workspace.Commit) []comment.Commit {
	out := make([]comment.Commit, len(commits))
	for i, c := range commits {
		out[len(commits)-1-i] = comment.Commit{SHA: c.SHA, Subject: c.Subject}
	}
	return out
}

// writeSessionLine escribe la línea de la sesión s. Su resultado es el que dio la sesión, salvo que
// después se haya visto que no cumple el esquema: una respuesta Humano o Cerrar con commits, o el
// fallo sin esquema que ha puesto en s quien llama. Si no se puede escribir se apunta y se sigue:
// la línea solo es para las tablas de «Cerrado», y parar aquí dejaría los commits sin subir ni
// descartar.
func writeSessionLine(t *turnCtx, s sessionOutcome, c landCheck) {
	l := s.line
	if c.answer && c.hasCommits || s.fail != nil && s.fail.Reason == resultNoSchema {
		l.Result, l.Error = resultNoSchema, new(true)
	}
	if err := t.tel.Append(l); err != nil {
		t.log.Warn("no se ha podido escribir la línea de la sesión en la telemetría", "sesión", l.Session, "err", err)
	}
}

// push sube la rama del issue, con los commits de la sesión. Si GitHub lo rechaza (alguien ha subido
// antes, una protección de rama), el worktree vuelve a before. La vuelta siguiente parte de lo que
// haya en origin.
func (f *factory) push(ctx context.Context, t *turnCtx, before string) error {
	n := t.issue.Number
	_, err := f.ws.Push(ctx, n)
	if errors.Is(err, workspace.ErrOriginMoved) {
		err = fmt.Errorf("%w: %w", &infra.Failure{Reason: "push rechazado"}, err)
	}
	if err == nil || infra.Classify(err) != infra.ClassIssue {
		return err
	}
	fail := infra.AsFailure(err)
	// Sin Fetch de por medio: con lo de la otra persona en origin/<rama>, Discard no bajaría a before.
	if err := f.ws.Discard(ctx, n, before); err != nil {
		// El error lleva los dos: errors.As da el motivo del push.
		return errors.Join(fail, err)
	}
	return fail
}
