package fakes

import (
	"archive/tar"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// AgentFunc es lo que pasa dentro del sandbox name cuando factory lanza args con Run: el «agente» o
// la red de seguridad de una prueba. dir es el clon del sandbox, donde hace sus commits, y home,
// donde está lo que ha copiado Copy (entrada.json y los esquemas); lo que escribe en out y errw es
// la salida de la orden, y el Exit, cómo acaba (con TimedOut, el sandbox se para, como en sandbox).
type AgentFunc func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sbx.Exit

// Box es un sandbox del Sandboxes.
type Box struct {
	Dir     string // el clon del sandbox; en marcha, es el remoto sandbox-<nombre> del clon del Engine
	Home    string // donde extrae Copy
	Running bool
}

// Sandboxes son los sandboxes de sbx de una prueba del Engine: cada uno es un clon del clon del
// Engine (su origin, como /run/sandbox/source dentro de sbx) en una carpeta temporal y, mientras
// está en marcha, el remoto sandbox-<nombre> del clon del Engine, así que git.FetchSandbox es real.
// Como sbx, lo arranca cualquier orden que se lanza dentro (Prepare, Copy, Run, los métodos de git
// y Wake), y Stop y RestartDaemon lo paran. Sigue las reglas de sandboxes.Sandboxes: todo fallo, salvo
// el de Run y el de Prepare sin plantilla, envuelve sbx.ErrUnavailable; Run da el código del
// agente en Exit.Code y ErrUnavailable solo si el sandbox no existe; Prepare es todo o nada y acaba
// en ResetTo; los nombres son los de sandboxes.IssueName y sandboxes.VerifyName con sandboxes.Prefix del
// repositorio. Además, y no por el contrato, Prepare rehúsa sin ErrUnavailable un nombre que no es
// de la factoría. Ours, como el real, solo da los del prefijo de la factoría: un sandbox de otra
// factoría de la máquina se pone a mano en Boxes. Las pruebas preparan el estado con sus campos, con
// Mu cogido si el Engine está en marcha en otra goroutine.
type Sandboxes struct {
	Mu            sync.Mutex // protege el resto de los campos
	prefix        string
	workspace     string          // el clon del Engine
	root          string          // donde van los sandboxes
	Template      string          // la plantilla puesta con SetTemplate; sin ella, Prepare falla
	Boxes         map[string]*Box // nombre → sandbox
	Agent         AgentFunc       // lo que hace Run dentro del sandbox
	Daemon        []bool          // lo que da cada DaemonNeedsRestart, en orden; después, false
	GlobalSecrets []string        // los secretos globales de sbx
	Templates     map[string]time.Time
	Errs          map[string][]error // método → los errores de sus próximas llamadas, en orden
	Calls         []string           // cada llamada, en orden
}

var _ sandboxes.Sandboxes = (*Sandboxes)(nil)

// NewSandboxes devuelve los sandboxes, sin ninguno, de la factoría de repo con el clon del
// Engine workspace. sbx tiene el login de Claude y ninguna plantilla.
func NewSandboxes(t *testing.T, repo github.Repo, workspace string) *Sandboxes {
	t.Helper()
	return &Sandboxes{
		prefix:        sandboxes.Prefix(config.Slug(repo)),
		workspace:     workspace,
		root:          t.TempDir(),
		Boxes:         map[string]*Box{},
		GlobalSecrets: []string{"anthropic"},
		Templates:     map[string]time.Time{},
		Errs:          map[string][]error{},
	}
}

// RemoveByHand borra el sandbox name como la persona con sbx rm: sus órdenes dan
// sbx.ErrUnavailable y Exists, false.
func (s *Sandboxes) RemoveByHand(t *testing.T, name string) {
	t.Helper()
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.drop(t.Context(), name); err != nil {
		t.Fatal(err)
	}
}

// take apunta la llamada y saca el error inyectado para ella. Se llama con mu cogido.
func (s *Sandboxes) take(method string, args ...string) error {
	s.Calls = append(s.Calls, strings.Join(append([]string{method}, args...), " "))
	queue := s.Errs[method]
	if len(queue) == 0 {
		return nil
	}
	s.Errs[method] = queue[1:]
	return queue[0]
}

// boxError da contexto al fallo de git que op ha tenido en un sandbox: ErrUnavailable, salvo con ctx
// cancelado, que es una parada.
func boxError(ctx context.Context, op string, err error) error {
	if ctx.Err() != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return fmt.Errorf("%s: %w: %w", op, sbx.ErrUnavailable, err)
}

// exec apunta la llamada a method, saca el error inyectado para ella y devuelve el sandbox name
// arrancado, como sbx exec. Si no existe, ErrUnavailable, como el 125 de sbx. Se llama con mu
// cogido.
func (s *Sandboxes) exec(ctx context.Context, method, name string, args ...string) (*Box, error) {
	if err := s.take(method, append([]string{name}, args...)...); err != nil {
		return nil, err
	}
	return s.start(ctx, method, name)
}

// start devuelve el sandbox name arrancado: su remoto vuelve al clon del Engine. Si no existe,
// ErrUnavailable; un fallo es de op. Se llama con mu cogido.
func (s *Sandboxes) start(ctx context.Context, op, name string) (*Box, error) {
	box, ok := s.Boxes[name]
	if !ok {
		return nil, fmt.Errorf("%s: %w: el sandbox %s no existe", op, sbx.ErrUnavailable, name)
	}
	if !box.Running {
		if _, err := RunGit(ctx, s.workspace, "remote", "add", "sandbox-"+name, box.Dir); err != nil {
			return nil, boxError(ctx, op, err)
		}
		box.Running = true
	}
	return box, nil
}

// stop para el sandbox box, name: su remoto sale del clon del Engine. Se llama con mu cogido.
func (s *Sandboxes) stop(ctx context.Context, name string, box *Box) error {
	if !box.Running {
		return nil
	}
	// Tras el arreglo del clon del Engine, el remoto ya no está (git da 2): sbx para igual. Es una
	// suposición, sin medir con sbx real.
	_, err := RunGit(ctx, s.workspace, "remote", "remove", "sandbox-"+name)
	if e, ok := errors.AsType[*proc.ExitError](err); err != nil && (!ok || e.Code != 2) {
		return boxError(ctx, "parar "+name, err)
	}
	box.Running = false
	return nil
}

// drop para y borra el sandbox name, si existe. Se llama con mu cogido.
func (s *Sandboxes) drop(ctx context.Context, name string) error {
	box, ok := s.Boxes[name]
	if !ok {
		return nil
	}
	if err := s.stop(ctx, name, box); err != nil {
		return err
	}
	delete(s.Boxes, name)
	if err := os.RemoveAll(filepath.Dir(box.Dir)); err != nil {
		return fmt.Errorf("borrar %s: %w: %w", name, sbx.ErrUnavailable, err)
	}
	return nil
}

// git lanza git args en el clon de box; un fallo es de op.
func (s *Sandboxes) git(ctx context.Context, op string, box *Box, args ...string) (string, error) {
	out, err := RunGit(ctx, box.Dir, args...)
	if err != nil {
		return "", boxError(ctx, op, err)
	}
	return out, nil
}

// has dice si existe el fichero de estado de git file (MERGE_HEAD, rebase-merge…) en el clon de box.
func (box *Box) has(file string) bool {
	_, err := os.Stat(filepath.Join(box.Dir, ".git", file))
	return err == nil
}

// inProgress es la operación de git a medias en el clon de box, como sbx.GitState.
func (box *Box) inProgress() string {
	switch {
	case box.has("rebase-merge") || box.has("rebase-apply"):
		return "rebase"
	case box.has("MERGE_HEAD"):
		return "merge"
	case box.has("CHERRY_PICK_HEAD") || box.has("REVERT_HEAD") || box.has("sequencer"):
		return "cherry-pick"
	}
	return ""
}

// SetTemplate implementa sandboxes.Sandboxes.
func (s *Sandboxes) SetTemplate(tag string) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	s.Calls = append(s.Calls, "SetTemplate "+tag)
	s.Template = tag
}

// Ours implementa sandboxes.Sandboxes.
func (s *Sandboxes) Ours(context.Context) ([]sbx.Info, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("Ours"); err != nil {
		return nil, err
	}
	infos := make([]sbx.Info, 0, len(s.Boxes))
	for name, box := range s.Boxes {
		if !strings.HasPrefix(name, s.prefix) {
			continue // de otra factoría de la máquina
		}
		infos = append(infos, sbx.Info{Name: name, Workspaces: []string{s.workspace}, Running: box.Running})
	}
	slices.SortFunc(infos, func(a, b sbx.Info) int { return strings.Compare(a.Name, b.Name) })
	return infos, nil
}

// Exists implementa sandboxes.Sandboxes.
func (s *Sandboxes) Exists(_ context.Context, name string) (bool, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("Exists", name); err != nil {
		return false, err
	}
	_, ok := s.Boxes[name]
	return ok, nil
}

// Prepare implementa sandboxes.Sandboxes.
func (s *Sandboxes) Prepare(ctx context.Context, name, branch, ref string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("Prepare", name, branch, ref); err != nil {
		return err
	}
	// Salvaguarda del fake, no del contrato (el real no mira el nombre): un nombre que no sale de
	// sandboxes.IssueName o sandboxes.VerifyName es un error de la prueba o de factory.
	if _, _, ok := sandboxes.ParseName(s.prefix, name); !ok {
		return fmt.Errorf("preparar el sandbox %s: no es un nombre de esta factoría", name)
	}
	_, existed := s.Boxes[name]
	if !existed {
		if s.Template == "" {
			return fmt.Errorf("preparar el sandbox %s: no hay plantilla (falta SetTemplate)", name)
		}
		dir := filepath.Join(s.root, name)
		box := &Box{Dir: filepath.Join(dir, "clon"), Home: filepath.Join(dir, "home")}
		if err := os.MkdirAll(box.Home, 0o750); err != nil {
			return fmt.Errorf("crear el sandbox %s: %w: %w", name, sbx.ErrUnavailable, err)
		}
		if _, err := RunGit(ctx, dir, "clone", "-q", s.workspace, box.Dir); err != nil {
			return errors.Join(boxError(ctx, "crear el sandbox "+name, err), os.RemoveAll(dir))
		}
		s.Boxes[name] = box
	}
	err := s.setUp(ctx, name, branch, ref)
	if err != nil && !existed {
		// Todo o nada: un sandbox nuevo a medias no se queda.
		err = errors.Join(err, s.drop(ctx, name))
	}
	return err
}

// setUp arranca el sandbox name y deja su clon en branch, exactamente en ref del clon del Engine.
// Se llama con mu cogido.
func (s *Sandboxes) setUp(ctx context.Context, name, branch, ref string) error {
	box, err := s.start(ctx, "preparar el sandbox "+name, name)
	if err != nil {
		return err
	}
	if _, err := s.git(ctx, "traer "+ref, box, "fetch", "-q", "origin", ref); err != nil {
		return err
	}
	return s.resetTo(ctx, box, branch, "FETCH_HEAD")
}

// Copy implementa sandboxes.Sandboxes.
func (s *Sandboxes) Copy(ctx context.Context, name string, r io.Reader, clean []string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "Copy", name, clean...)
	if err != nil {
		return err
	}
	if err := extract(box.Home, r, clean); err != nil {
		return fmt.Errorf("copiar en %s: %w: %w", name, sbx.ErrUnavailable, err)
	}
	return nil
}

// extract vacía las carpetas clean de home y extrae en él el tar de r.
func extract(home string, r io.Reader, clean []string) error {
	root, err := os.OpenRoot(home)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	for _, c := range clean {
		if err := root.RemoveAll(c); err != nil {
			return err
		}
	}
	tr := tar.NewReader(r)
	for {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		name := strings.TrimSuffix(h.Name, "/")
		if h.Typeflag == tar.TypeDir {
			if err := root.MkdirAll(name, 0o750); err != nil {
				return err
			}
			continue
		}
		data, err := io.ReadAll(tr)
		if err != nil {
			return err
		}
		if err := root.MkdirAll(path.Dir(name), 0o750); err != nil {
			return err
		}
		if err := root.WriteFile(name, data, 0o600); err != nil {
			return err
		}
	}
}

// Run implementa sandboxes.Sandboxes.
func (s *Sandboxes) Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (sbx.Exit, error) {
	s.Mu.Lock()
	box, err := s.exec(ctx, "Run", name, append([]string{limit.String()}, args...)...)
	agent := s.Agent
	s.Mu.Unlock()
	if err != nil {
		return sbx.Exit{}, err
	}
	if agent == nil {
		return sbx.Exit{}, fmt.Errorf("la prueba no ha puesto el agente de %s", name)
	}
	// Sin mu: el agente es de la prueba, que puede mirar el fake mientras tanto.
	exit := agent(ctx, name, box.Dir, box.Home, out, errw, args)
	if !exit.TimedOut {
		return exit, nil
	}
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.stop(ctx, name, box); err != nil {
		return exit, fmt.Errorf("parar %s tras pasar el límite: %w", name, err)
	}
	return exit, nil
}

// Head implementa sandboxes.Sandboxes.
func (s *Sandboxes) Head(ctx context.Context, name string) (string, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "Head", name)
	if err != nil {
		return "", err
	}
	return s.git(ctx, "leer HEAD", box, "rev-parse", "HEAD")
}

// GitState implementa sandboxes.Sandboxes.
func (s *Sandboxes) GitState(ctx context.Context, name string) (sbx.GitState, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "GitState", name)
	if err != nil {
		return sbx.GitState{}, err
	}
	branch, err := s.git(ctx, "leer el estado de git", box, "branch", "--show-current")
	if err != nil {
		return sbx.GitState{}, err
	}
	return sbx.GitState{Branch: branch, InProgress: box.inProgress()}, nil
}

// CommitLeftovers implementa sandboxes.Sandboxes.
func (s *Sandboxes) CommitLeftovers(ctx context.Context, name, msg, emptyMsg, since string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "CommitLeftovers", name, msg, emptyMsg, since)
	if err != nil {
		return err
	}
	const op = "commit de los restos"
	changes, err := s.git(ctx, op, box, "status", "--porcelain")
	if err != nil {
		return err
	}
	if changes != "" {
		if _, err := s.git(ctx, op, box, "add", "-A"); err != nil {
			return err
		}
		if _, err := s.git(ctx, op, box, "commit", "-q", "--no-verify", "-m", msg); err != nil {
			return err
		}
	}
	count, err := s.git(ctx, op, box, "rev-list", "--count", since+"..HEAD")
	if err != nil || emptyMsg == "" || count != "0" {
		return err
	}
	_, err = s.git(ctx, op, box, "commit", "-q", "--no-verify", "--allow-empty", "-m", emptyMsg)
	return err
}

// ResetTo implementa sandboxes.Sandboxes.
func (s *Sandboxes) ResetTo(ctx context.Context, name, branch, sha string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "ResetTo", name, branch, sha)
	if err != nil {
		return err
	}
	return s.resetTo(ctx, box, branch, sha)
}

// resetTo deja el clon de box en branch, exactamente en sha, sea cual sea la operación de git que
// tenga a medias, como sbx.Client.ResetTo. Se llama con mu cogido.
func (s *Sandboxes) resetTo(ctx context.Context, box *Box, branch, sha string) error {
	op := "dejar " + branch + " en " + sha
	// Un merge a medias lo deshace el reset --hard.
	switch box.inProgress() {
	case "rebase":
		if _, err := RunGit(ctx, box.Dir, "rebase", "--abort"); err != nil {
			if _, err := s.git(ctx, op, box, "am", "--abort"); err != nil {
				return err
			}
		}
	case "cherry-pick":
		if _, err := RunGit(ctx, box.Dir, "cherry-pick", "--abort"); err != nil {
			if _, err := s.git(ctx, op, box, "cherry-pick", "--quit"); err != nil {
				return err
			}
		}
	}
	switchTo := []string{"switch", "-q", "-c", branch, sha}
	if _, err := RunGit(ctx, box.Dir, "show-ref", "--verify", "-q", "refs/heads/"+branch); err == nil {
		switchTo = []string{"switch", "-q", branch}
	}
	for _, args := range [][]string{
		{"reset", "-q", "--hard"},
		{"-c", "clean.requireForce=false", "clean", "-q", "-dx"},
		switchTo,
		{"reset", "-q", "--hard", sha, "--"},
	} {
		if _, err := s.git(ctx, op, box, args...); err != nil {
			return err
		}
	}
	return nil
}

// StartMerge implementa sandboxes.Sandboxes.
func (s *Sandboxes) StartMerge(ctx context.Context, name, devSHA string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "StartMerge", name, devSHA)
	if err != nil {
		return err
	}
	op := "empezar el merge de " + devSHA
	if _, err := s.git(ctx, op, box, "fetch", "-q", "origin", devSHA); err != nil {
		return err
	}
	// Un conflicto no es error: el merge se queda a medias, con MERGE_HEAD.
	if _, err := s.git(ctx, op, box, "merge", "--no-ff", "--no-edit", "--no-verify", devSHA); err != nil && !box.has("MERGE_HEAD") {
		return err
	}
	return nil
}

// MergeInProgress implementa sandboxes.Sandboxes.
func (s *Sandboxes) MergeInProgress(ctx context.Context, name string) (bool, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "MergeInProgress", name)
	if err != nil {
		return false, err
	}
	return box.has("MERGE_HEAD"), nil
}

// AbortMerge implementa sandboxes.Sandboxes.
func (s *Sandboxes) AbortMerge(ctx context.Context, name string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	box, err := s.exec(ctx, "AbortMerge", name)
	if err != nil || !box.has("MERGE_HEAD") {
		return err
	}
	if _, err := RunGit(ctx, box.Dir, "merge", "--abort"); err == nil {
		return nil
	}
	_, err = s.git(ctx, "cancelar el merge", box, "reset", "-q", "--hard")
	return err
}

// Wake implementa sandboxes.Sandboxes.
func (s *Sandboxes) Wake(ctx context.Context, name string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	_, err := s.exec(ctx, "Wake", name)
	return err
}

// Stop implementa sandboxes.Sandboxes.
func (s *Sandboxes) Stop(ctx context.Context, name string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("Stop", name); err != nil {
		return err
	}
	box, ok := s.Boxes[name]
	if !ok {
		return nil
	}
	return s.stop(ctx, name, box)
}

// Remove implementa sandboxes.Sandboxes.
func (s *Sandboxes) Remove(ctx context.Context, name string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("Remove", name); err != nil {
		return err
	}
	return s.drop(ctx, name)
}

// DaemonNeedsRestart implementa sandboxes.Sandboxes.
func (s *Sandboxes) DaemonNeedsRestart(context.Context) (bool, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("DaemonNeedsRestart"); err != nil {
		return false, err
	}
	if len(s.Daemon) == 0 {
		return false, nil
	}
	needs := s.Daemon[0]
	s.Daemon = s.Daemon[1:]
	return needs, nil
}

// RestartDaemon implementa sandboxes.Sandboxes.
func (s *Sandboxes) RestartDaemon(ctx context.Context) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("RestartDaemon"); err != nil {
		return err
	}
	for name, box := range s.Boxes {
		if err := s.stop(ctx, name, box); err != nil {
			return err
		}
	}
	return nil
}

// Secrets implementa sandboxes.Sandboxes.
func (s *Sandboxes) Secrets(context.Context) ([]string, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("Secrets"); err != nil {
		return nil, err
	}
	return slices.Clone(s.GlobalSecrets), nil
}

// TemplateAge implementa sandboxes.Sandboxes.
func (s *Sandboxes) TemplateAge(_ context.Context, tag string) (time.Duration, bool, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("TemplateAge", tag); err != nil {
		return 0, false, err
	}
	created, ok := s.Templates[tag]
	if !ok {
		return 0, false, nil
	}
	return max(0, time.Since(created)), true, nil
}

// BuildTemplate implementa sandboxes.Sandboxes.
func (s *Sandboxes) BuildTemplate(_ context.Context, tag string, _ fs.FS, _ string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if err := s.take("BuildTemplate", tag); err != nil {
		return err
	}
	s.Templates[tag] = time.Now()
	return nil
}
