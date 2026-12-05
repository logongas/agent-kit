package factory

import (
	"archive/tar"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// --- GitHub ---------------------------------------------------------------------------------

// fakeIssue es un issue del fakeGitHub con lo que GitHub guarda de él además de github.Issue.
type fakeIssue struct {
	github.Issue
	status   string // issue status; "" sin status
	labels   []string
	comments []github.Comment
}

// fakeCard es la tarjeta de un issue en el tablero del fakeGitHub.
type fakeCard struct {
	item   string
	issue  int
	column string // "" sin columna
}

// injected es un error que una prueba mete en una llamada al fakeGitHub. Con lost, la llamada hace
// lo suyo y devuelve el error igual: GitHub lo ha hecho y la respuesta se ha perdido.
type injected struct {
	err  error
	lost bool
}

// planningStatuses son los issue status del repositorio, como los del repositorio de pruebas.
var planningStatuses = []string{"Backlog", "Todo", "In progress", "In review", "Done", "Not planned", "Duplicate"}

// fakeGitHub es GitHub en memoria para las pruebas de factory. Las ramas son las del bare origin,
// que hace de GitHub para git. Sigue las reglas de github.Client: una rama que no existe da false,
// una cuenta sin relación da none, un issue que no existe da *github.PermanentError 404 (salvo en
// RemoveLabel, donde todo 404 es nil), un comentario de más de 65 536 caracteres y un issue status
// que no existe dan *github.PermanentError 422, una columna que no está en el Board también, pero
// sin llegar a GitHub (ni se apunta ni gasta un error inyectado), y en el tablero lo que no existe
// (un item, un issue al añadirlo, un Board que no es el actual) da *github.BoardGoneError. Las
// pruebas preparan el estado con sus campos y con los helpers. Los helpers cogen mu solos; los
// campos se tocan con mu cogido si el Engine está en marcha en otra goroutine.
type fakeGitHub struct {
	mu      sync.Mutex
	origin  string
	account github.Account // Scopes nil: el token no es clásico
	issues  []*fakeIssue   // issues[n-1] es el issue n
	cards   []*fakeCard    // en el orden en que entraron en el tablero
	perms   map[string]string
	labels  map[string]string   // etiquetas del repositorio: nombre → color
	editors map[string][]string // node id de un comentario → cuentas que lo han editado
	board   github.Board        // el tablero actual, el del último EnsureBoard
	// boardGone es que la persona ha borrado el proyecto del tablero: Cards, AddCard y SetColumn
	// dan *github.BoardGoneError hasta que EnsureBoard crea uno nuevo (especificación §6.9). Un
	// campo Status borrado y vuelto a crear dentro del mismo proyecto no se modela.
	boardGone bool
	project   int                   // número del proyecto actual; va en sus ids y en los de sus items
	ambiguous bool                  // EnsureBoard da github.ErrAmbiguousBoard
	errs      map[string][]injected // método → lo que dan sus próximas llamadas, en orden
	calls     []string              // cada llamada que llega a GitHub, en orden
	writes    []string              // cada escritura en los issues y sus tarjetas, en orden
}

var _ github.Client = (*fakeGitHub)(nil)

// newFakeGitHub devuelve un GitHub sin issues cuyo git es el bare origin. La cuenta del token es
// fabrica, con los scopes que pide el Engine.
func newFakeGitHub(origin string) *fakeGitHub {
	return &fakeGitHub{
		origin:  origin,
		account: github.Account{Login: "fabrica", ID: 1001, Name: "Fábrica", Scopes: []string{"repo", "project", "workflow"}},
		perms:   map[string]string{},
		labels:  map[string]string{},
		editors: map[string][]string{},
		errs:    map[string][]injected{},
		project: 1,
	}
}

// addIssue abre un issue con los datos de issue (Author, Title, Body, BlockedBy...) y devuelve su
// número. Sin Created, es ahora.
func (f *fakeGitHub) addIssue(issue github.Issue) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	issue.Number = len(f.issues) + 1
	issue.NodeID = "I_" + strconv.Itoa(issue.Number)
	issue.URL = "https://github.com/duena/repo/issues/" + strconv.Itoa(issue.Number)
	issue.Open = true
	if issue.Created.IsZero() {
		issue.Created = time.Now()
	}
	f.issues = append(f.issues, &fakeIssue{Issue: issue})
	return issue.Number
}

// putCard pone la tarjeta del issue n en column, como la persona en la web: si no tiene tarjeta, se
// la añade. No es una escritura del Engine.
func (f *fakeGitHub) putCard(n int, column string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.cardOf(n).column = column
}

// addComment publica en el issue n un comentario de author con body, como en la web: no es una
// escritura del Engine.
func (f *fakeGitHub) addComment(n int, author, body string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.newComment(f.issues[n-1], author, body)
}

// cardOf devuelve la tarjeta del issue n y, si no tiene, se la añade sin columna.
func (f *fakeGitHub) cardOf(n int) *fakeCard {
	for _, c := range f.cards {
		if c.issue == n {
			return c
		}
	}
	c := &fakeCard{item: fmt.Sprintf("PVTI_%d_%d", f.project, n), issue: n}
	f.cards = append(f.cards, c)
	return c
}

// take apunta la llamada y saca lo inyectado para ella. Se llama con mu cogido.
func (f *fakeGitHub) take(method string, args ...any) injected {
	call := method
	for _, a := range args {
		call += " " + fmt.Sprint(a)
	}
	f.calls = append(f.calls, call)
	queue := f.errs[method]
	if len(queue) == 0 {
		return injected{}
	}
	f.errs[method] = queue[1:]
	return queue[0]
}

// failsNow es el error con el que la llamada falla antes de hacer nada: el inyectado, salvo si la
// respuesta se pierde después de hacerlo.
func (inj injected) failsNow() error {
	if inj.lost {
		return nil
	}
	return inj.err
}

// issue devuelve el issue n. Se llama con mu cogido.
func (f *fakeGitHub) issue(n int) (*fakeIssue, error) {
	if n < 1 || n > len(f.issues) {
		return nil, fmt.Errorf("issue %d: %w", n, &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"})
	}
	return f.issues[n-1], nil
}

func (f *fakeGitHub) Account(context.Context) (github.Account, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("Account"); inj.err != nil {
		return github.Account{}, inj.err
	}
	return f.account, nil
}

func (f *fakeGitHub) OpenIssues(context.Context) ([]github.Issue, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("OpenIssues"); inj.err != nil {
		return nil, inj.err
	}
	var open []github.Issue
	for _, i := range f.issues {
		if i.Open {
			open = append(open, i.Issue)
		}
	}
	slices.SortStableFunc(open, func(a, b github.Issue) int { return a.Created.Compare(b.Created) })
	return open, nil
}

func (f *fakeGitHub) Issue(_ context.Context, n int) (github.Issue, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("Issue", n); inj.err != nil {
		return github.Issue{}, inj.err
	}
	i, err := f.issue(n)
	if err != nil {
		return github.Issue{}, err
	}
	return i.Issue, nil
}

func (f *fakeGitHub) Comments(_ context.Context, n int) ([]github.Comment, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("Comments", n); inj.err != nil {
		return nil, inj.err
	}
	i, err := f.issue(n)
	if err != nil {
		return nil, err
	}
	return slices.Clone(i.comments), nil
}

func (f *fakeGitHub) Permission(_ context.Context, login string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("Permission", login); inj.err != nil {
		return "", inj.err
	}
	if p, ok := f.perms[login]; ok {
		return p, nil
	}
	return "none", nil
}

func (f *fakeGitHub) EnsureLabel(_ context.Context, name, color string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("EnsureLabel", name, color)
	if err := inj.failsNow(); err != nil {
		return err
	}
	f.labels[name] = color
	return inj.err
}

func (f *fakeGitHub) AddLabel(_ context.Context, n int, name string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("AddLabel", n, name)
	if err := inj.failsNow(); err != nil {
		return err
	}
	i, err := f.issue(n)
	if err != nil {
		return err
	}
	if !slices.Contains(i.labels, name) {
		i.labels = append(i.labels, name)
	}
	f.writes = append(f.writes, fmt.Sprintf("label #%d +%s", n, name))
	return inj.err
}

func (f *fakeGitHub) RemoveLabel(_ context.Context, n int, name string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("RemoveLabel", n, name)
	if err := inj.failsNow(); err != nil {
		return err
	}
	// Como en github, un issue que no existe o que no tiene la etiqueta no es error.
	i, err := f.issue(n)
	if err == nil && slices.Contains(i.labels, name) {
		f.removeLabel(i, name)
	}
	return inj.err
}

// removeLabel quita la etiqueta name del issue i. Se llama con mu cogido.
func (f *fakeGitHub) removeLabel(i *fakeIssue, name string) {
	i.labels = slices.DeleteFunc(i.labels, func(l string) bool { return l == name })
	f.writes = append(f.writes, fmt.Sprintf("label #%d -%s", i.Number, name))
}

func (f *fakeGitHub) RemoveLabelEverywhere(_ context.Context, name string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("RemoveLabelEverywhere", name)
	if err := inj.failsNow(); err != nil {
		return err
	}
	for _, i := range f.issues {
		if slices.Contains(i.labels, name) {
			f.removeLabel(i, name)
		}
	}
	return inj.err
}

func (f *fakeGitHub) Comment(_ context.Context, n int, body string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("Comment", n)
	if err := inj.failsNow(); err != nil {
		return "", err
	}
	i, err := f.issue(n)
	if err != nil {
		return "", err
	}
	if utf8.RuneCountInString(body) > 65536 {
		err := &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed: body is too long"}
		return "", fmt.Errorf("comentar en el issue %d: %w", n, err)
	}
	c := f.newComment(i, f.account.Login, body)
	// La línea del título, sin las marcas.
	title, _, _ := strings.Cut(comment.Strip(body), "\n")
	f.writes = append(f.writes, fmt.Sprintf("comment #%d: %s", n, title))
	return c.URL, inj.err
}

// newComment añade al issue i un comentario de author. Se llama con mu cogido.
func (f *fakeGitHub) newComment(i *fakeIssue, author, body string) github.Comment {
	id := int64(1)
	for _, other := range f.issues {
		id += int64(len(other.comments))
	}
	c := github.Comment{
		ID:      id,
		NodeID:  "IC_" + strconv.FormatInt(id, 10),
		Author:  author,
		Body:    body,
		URL:     i.URL + "#issuecomment-" + strconv.FormatInt(id, 10),
		Created: time.Now(),
	}
	i.comments = append(i.comments, c)
	return c
}

func (f *fakeGitHub) Close(_ context.Context, n int, reason github.CloseReason) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("Close", n, reason)
	if err := inj.failsNow(); err != nil {
		return err
	}
	i, err := f.issue(n)
	if err != nil {
		return err
	}
	i.Open = false
	// GitHub pone el issue status al cerrar.
	i.status = "Done"
	if reason == github.CloseNotPlanned {
		i.status = "Not planned"
	}
	f.writes = append(f.writes, fmt.Sprintf("close #%d %s", n, reason))
	return inj.err
}

func (f *fakeGitHub) BranchExists(ctx context.Context, branch string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("BranchExists", branch); inj.err != nil {
		return false, inj.err
	}
	_, err := runGit(ctx, f.origin, "show-ref", "--verify", "-q", "refs/heads/"+branch)
	if e, ok := errors.AsType[*proc.ExitError](err); ok && e.Code == 1 {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("buscar la rama %s: %w: %w", branch, github.ErrUnavailable, err)
	}
	return true, nil
}

func (f *fakeGitHub) EnsureBoard(_ context.Context, columns []github.Column) (github.Board, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("EnsureBoard", len(columns))
	if err := inj.failsNow(); err != nil {
		return github.Board{}, err
	}
	if f.ambiguous {
		return github.Board{}, github.ErrAmbiguousBoard
	}
	if f.boardGone {
		// El proyecto borrado se crea de nuevo, con el número siguiente y sin tarjetas: sus items
		// ya no existen, y los que añada AddCard tienen ids nuevos.
		f.project++
		f.cards = nil
		f.boardGone = false
	}
	id := strconv.Itoa(f.project)
	options := make(map[string]string, len(columns))
	for _, c := range columns {
		options[c.Name] = "opt_" + id + "_" + c.Name
	}
	f.board = github.Board{ProjectID: "PVT_tablero_" + id, StatusFieldID: "PVTSSF_status_" + id, Options: options, Number: f.project}
	return f.board, inj.err
}

// current dice si b es el tablero actual: no está borrado y es el del último EnsureBoard. Se llama
// con mu cogido.
func (f *fakeGitHub) current(b github.Board) bool {
	return !f.boardGone && f.board.ProjectID != "" && b.ProjectID == f.board.ProjectID
}

// errNoNode es el *github.BoardGoneError de GitHub cuando no existe el nodo id (un proyecto, un
// issue o un item).
func errNoNode(id string) error {
	return &github.BoardGoneError{Msg: "Could not resolve to a node with the global id of '" + id + "'"}
}

func (f *fakeGitHub) Cards(_ context.Context, b github.Board) ([]github.Card, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("Cards"); inj.err != nil {
		return nil, inj.err
	}
	if !f.current(b) {
		// Cards busca el proyecto por su número.
		return nil, &github.BoardGoneError{Msg: fmt.Sprintf("Could not resolve to a ProjectV2 with the number %d.", b.Number)}
	}
	cards := make([]github.Card, 0, len(f.cards))
	for _, c := range f.cards {
		i := f.issues[c.issue-1]
		cards = append(cards, github.Card{ItemID: c.item, Issue: c.issue, Column: c.column, IssueStatus: i.status, Closed: !i.Open})
	}
	return cards, nil
}

func (f *fakeGitHub) AddCard(_ context.Context, b github.Board, issueNodeID string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("AddCard", issueNodeID)
	if err := inj.failsNow(); err != nil {
		return "", err
	}
	if !f.current(b) {
		return "", errNoNode(b.ProjectID)
	}
	i := slices.IndexFunc(f.issues, func(i *fakeIssue) bool { return i.NodeID == issueNodeID })
	if i < 0 {
		return "", errNoNode(issueNodeID)
	}
	c := f.cardOf(i + 1)
	f.writes = append(f.writes, fmt.Sprintf("card #%d", c.issue))
	return c.item, inj.err
}

func (f *fakeGitHub) SetColumn(_ context.Context, b github.Board, itemID, column string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := b.Options[column]; !ok {
		err := &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "el tablero no tiene la columna " + column}
		return fmt.Errorf("mover la tarjeta %s a la columna %s: %w", itemID, column, err)
	}
	inj := f.take("SetColumn", itemID, column)
	if err := inj.failsNow(); err != nil {
		return err
	}
	if !f.current(b) {
		return errNoNode(b.ProjectID)
	}
	i := slices.IndexFunc(f.cards, func(c *fakeCard) bool { return c.item == itemID })
	if i < 0 {
		return errNoNode(itemID)
	}
	f.cards[i].column = column
	f.writes = append(f.writes, fmt.Sprintf("column #%d %s", f.cards[i].issue, column))
	return inj.err
}

func (f *fakeGitHub) Editors(_ context.Context, commentNodeID string) ([]string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if inj := f.take("Editors", commentNodeID); inj.err != nil {
		return nil, inj.err
	}
	return slices.Clone(f.editors[commentNodeID]), nil
}

func (f *fakeGitHub) SetIssueStatus(_ context.Context, n int, status string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	inj := f.take("SetIssueStatus", n, status)
	if err := inj.failsNow(); err != nil {
		return err
	}
	i, err := f.issue(n)
	if err != nil {
		return err
	}
	// A un issue cerrado no se le pone, y si ya lo tiene no se escribe, como en github.
	if !i.Open || i.status == status {
		return inj.err
	}
	if !slices.Contains(planningStatuses, status) {
		err := &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "el repositorio no tiene el issue status " + status}
		return fmt.Errorf("poner el issue status %s al issue %d: %w", status, n, err)
	}
	i.status = status
	f.writes = append(f.writes, fmt.Sprintf("status #%d %s", n, status))
	return inj.err
}

// --- Sandboxes ------------------------------------------------------------------------------

// agentFunc es lo que pasa dentro del sandbox name cuando factory lanza args con Run: el «agente» o
// la red de seguridad de una prueba. dir es el clon del sandbox, donde hace sus commits, y home,
// donde está lo que ha copiado Copy (entrada.json y los esquemas); lo que escribe en out y errw es
// la salida de la orden, y el Exit, cómo acaba (con TimedOut, el sandbox se para, como en sandbox).
type agentFunc func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sandbox.Exit

// fakeBox es un sandbox del fakeSandboxes.
type fakeBox struct {
	dir     string // el clon del sandbox; en marcha, es el remoto sandbox-<nombre> del clon del Engine
	home    string // donde extrae Copy
	running bool
}

// fakeSandboxes son los sandboxes de sbx de una prueba de factory: cada uno es un clon del clon del
// Engine (su origin, como /run/sandbox/source dentro de sbx) en una carpeta temporal y, mientras
// está en marcha, el remoto sandbox-<nombre> del clon del Engine, así que git.FetchSandbox es real.
// Como sbx, lo arranca cualquier orden que se lanza dentro (Prepare, Copy, Run, los métodos de git
// y Wake), y Stop y RestartDaemon lo paran. Sigue las reglas de sandbox.Sandboxes: todo fallo, salvo
// el de Run y el de Prepare sin plantilla, envuelve sandbox.ErrUnavailable; Run da el código del
// agente en Exit.Code y ErrUnavailable solo si el sandbox no existe; Prepare es todo o nada y acaba
// en ResetTo; los nombres son los de sandbox.IssueName y sandbox.VerifyName con sandbox.Prefix del
// repositorio. Además, y no por el contrato, Prepare rehúsa sin ErrUnavailable un nombre que no es
// de la factoría. Ours, como el real, solo da los del prefijo de la factoría: un sandbox de otra
// factoría de la máquina se pone a mano en boxes. Las pruebas preparan el estado con sus campos, con
// mu cogido si el Engine está en marcha en otra goroutine.
type fakeSandboxes struct {
	mu        sync.Mutex
	prefix    string
	workspace string // el clon del Engine
	root      string // donde van los sandboxes
	template  string
	boxes     map[string]*fakeBox
	agent     agentFunc
	daemon    []bool   // lo que da cada DaemonNeedsRestart, en orden; después, false
	secrets   []string // los secretos globales de sbx
	templates map[string]time.Time
	errs      map[string][]error // método → los errores de sus próximas llamadas, en orden
	calls     []string           // cada llamada, en orden
}

var _ sandbox.Sandboxes = (*fakeSandboxes)(nil)

// newFakeSandboxes devuelve los sandboxes, sin ninguno, de la factoría de repo con el clon del
// Engine workspace. sbx tiene el login de Claude y ninguna plantilla.
func newFakeSandboxes(t *testing.T, repo config.Repo, workspace string) *fakeSandboxes {
	t.Helper()
	return &fakeSandboxes{
		prefix:    sandbox.Prefix(repo),
		workspace: workspace,
		root:      t.TempDir(),
		boxes:     map[string]*fakeBox{},
		secrets:   []string{"anthropic"},
		templates: map[string]time.Time{},
		errs:      map[string][]error{},
	}
}

// removeByHand borra el sandbox name como la persona con sbx rm: sus órdenes dan
// sandbox.ErrUnavailable y Exists, false.
func (s *fakeSandboxes) removeByHand(t *testing.T, name string) {
	t.Helper()
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.drop(t.Context(), name); err != nil {
		t.Fatal(err)
	}
}

// take apunta la llamada y saca el error inyectado para ella. Se llama con mu cogido.
func (s *fakeSandboxes) take(method string, args ...string) error {
	s.calls = append(s.calls, strings.Join(append([]string{method}, args...), " "))
	queue := s.errs[method]
	if len(queue) == 0 {
		return nil
	}
	s.errs[method] = queue[1:]
	return queue[0]
}

// boxError da contexto al fallo de git que op ha tenido en un sandbox: ErrUnavailable, salvo con ctx
// cancelado, que es una parada.
func boxError(ctx context.Context, op string, err error) error {
	if ctx.Err() != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return fmt.Errorf("%s: %w: %w", op, sandbox.ErrUnavailable, err)
}

// exec apunta la llamada a method, saca el error inyectado para ella y devuelve el sandbox name
// arrancado, como sbx exec. Si no existe, ErrUnavailable, como el 125 de sbx. Se llama con mu
// cogido.
func (s *fakeSandboxes) exec(ctx context.Context, method, name string, args ...string) (*fakeBox, error) {
	if err := s.take(method, append([]string{name}, args...)...); err != nil {
		return nil, err
	}
	return s.start(ctx, method, name)
}

// start devuelve el sandbox name arrancado: su remoto vuelve al clon del Engine. Si no existe,
// ErrUnavailable; un fallo es de op. Se llama con mu cogido.
func (s *fakeSandboxes) start(ctx context.Context, op, name string) (*fakeBox, error) {
	box, ok := s.boxes[name]
	if !ok {
		return nil, fmt.Errorf("%s: %w: el sandbox %s no existe", op, sandbox.ErrUnavailable, name)
	}
	if !box.running {
		if _, err := runGit(ctx, s.workspace, "remote", "add", "sandbox-"+name, box.dir); err != nil {
			return nil, boxError(ctx, op, err)
		}
		box.running = true
	}
	return box, nil
}

// stop para el sandbox box, name: su remoto sale del clon del Engine. Se llama con mu cogido.
func (s *fakeSandboxes) stop(ctx context.Context, name string, box *fakeBox) error {
	if !box.running {
		return nil
	}
	// Tras el arreglo del clon del Engine, el remoto ya no está (git da 2): sbx para igual. Es una
	// suposición, sin medir con sbx real.
	_, err := runGit(ctx, s.workspace, "remote", "remove", "sandbox-"+name)
	if e, ok := errors.AsType[*proc.ExitError](err); err != nil && (!ok || e.Code != 2) {
		return boxError(ctx, "parar "+name, err)
	}
	box.running = false
	return nil
}

// drop para y borra el sandbox name, si existe. Se llama con mu cogido.
func (s *fakeSandboxes) drop(ctx context.Context, name string) error {
	box, ok := s.boxes[name]
	if !ok {
		return nil
	}
	if err := s.stop(ctx, name, box); err != nil {
		return err
	}
	delete(s.boxes, name)
	if err := os.RemoveAll(filepath.Dir(box.dir)); err != nil {
		return fmt.Errorf("borrar %s: %w: %w", name, sandbox.ErrUnavailable, err)
	}
	return nil
}

// git lanza git args en el clon de box; un fallo es de op.
func (s *fakeSandboxes) git(ctx context.Context, op string, box *fakeBox, args ...string) (string, error) {
	out, err := runGit(ctx, box.dir, args...)
	if err != nil {
		return "", boxError(ctx, op, err)
	}
	return out, nil
}

// has dice si existe el fichero de estado de git file (MERGE_HEAD, rebase-merge…) en el clon de box.
func (box *fakeBox) has(file string) bool {
	_, err := os.Stat(filepath.Join(box.dir, ".git", file))
	return err == nil
}

// inProgress es la operación de git a medias en el clon de box, como sandbox.GitState.
func (box *fakeBox) inProgress() string {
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

func (s *fakeSandboxes) SetTemplate(tag string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.calls = append(s.calls, "SetTemplate "+tag)
	s.template = tag
}

func (s *fakeSandboxes) Ours(context.Context) ([]sandbox.Info, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("Ours"); err != nil {
		return nil, err
	}
	infos := make([]sandbox.Info, 0, len(s.boxes))
	for name, box := range s.boxes {
		if !strings.HasPrefix(name, s.prefix) {
			continue // de otra factoría de la máquina
		}
		infos = append(infos, sandbox.Info{Name: name, Workspaces: []string{s.workspace}, Running: box.running})
	}
	slices.SortFunc(infos, func(a, b sandbox.Info) int { return strings.Compare(a.Name, b.Name) })
	return infos, nil
}

func (s *fakeSandboxes) Exists(_ context.Context, name string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("Exists", name); err != nil {
		return false, err
	}
	_, ok := s.boxes[name]
	return ok, nil
}

func (s *fakeSandboxes) Prepare(ctx context.Context, name, branch, ref string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("Prepare", name, branch, ref); err != nil {
		return err
	}
	// Salvaguarda del fake, no del contrato (el real no mira el nombre): un nombre que no sale de
	// sandbox.IssueName o sandbox.VerifyName es un error de la prueba o de factory.
	if _, _, ok := sandbox.ParseName(s.prefix, name); !ok {
		return fmt.Errorf("preparar el sandbox %s: no es un nombre de esta factoría", name)
	}
	_, existed := s.boxes[name]
	if !existed {
		if s.template == "" {
			return fmt.Errorf("preparar el sandbox %s: no hay plantilla (falta SetTemplate)", name)
		}
		dir := filepath.Join(s.root, name)
		box := &fakeBox{dir: filepath.Join(dir, "clon"), home: filepath.Join(dir, "home")}
		if err := os.MkdirAll(box.home, 0o750); err != nil {
			return fmt.Errorf("crear el sandbox %s: %w: %w", name, sandbox.ErrUnavailable, err)
		}
		if _, err := runGit(ctx, dir, "clone", "-q", s.workspace, box.dir); err != nil {
			return errors.Join(boxError(ctx, "crear el sandbox "+name, err), os.RemoveAll(dir))
		}
		s.boxes[name] = box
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
func (s *fakeSandboxes) setUp(ctx context.Context, name, branch, ref string) error {
	box, err := s.start(ctx, "preparar el sandbox "+name, name)
	if err != nil {
		return err
	}
	if _, err := s.git(ctx, "traer "+ref, box, "fetch", "-q", "origin", ref); err != nil {
		return err
	}
	return s.resetTo(ctx, box, branch, "FETCH_HEAD")
}

func (s *fakeSandboxes) Copy(ctx context.Context, name string, r io.Reader, clean []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	box, err := s.exec(ctx, "Copy", name, clean...)
	if err != nil {
		return err
	}
	if err := extract(box.home, r, clean); err != nil {
		return fmt.Errorf("copiar en %s: %w: %w", name, sandbox.ErrUnavailable, err)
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

func (s *fakeSandboxes) Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (sandbox.Exit, error) {
	s.mu.Lock()
	box, err := s.exec(ctx, "Run", name, append([]string{limit.String()}, args...)...)
	agent := s.agent
	s.mu.Unlock()
	if err != nil {
		return sandbox.Exit{}, err
	}
	if agent == nil {
		return sandbox.Exit{}, fmt.Errorf("la prueba no ha puesto el agente de %s", name)
	}
	// Sin mu: el agente es de la prueba, que puede mirar el fake mientras tanto.
	exit := agent(ctx, name, box.dir, box.home, out, errw, args)
	if !exit.TimedOut {
		return exit, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.stop(ctx, name, box); err != nil {
		return exit, fmt.Errorf("parar %s tras pasar el límite: %w", name, err)
	}
	return exit, nil
}

func (s *fakeSandboxes) Head(ctx context.Context, name string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	box, err := s.exec(ctx, "Head", name)
	if err != nil {
		return "", err
	}
	return s.git(ctx, "leer HEAD", box, "rev-parse", "HEAD")
}

func (s *fakeSandboxes) GitState(ctx context.Context, name string) (sandbox.GitState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	box, err := s.exec(ctx, "GitState", name)
	if err != nil {
		return sandbox.GitState{}, err
	}
	branch, err := s.git(ctx, "leer el estado de git", box, "branch", "--show-current")
	if err != nil {
		return sandbox.GitState{}, err
	}
	return sandbox.GitState{Branch: branch, InProgress: box.inProgress()}, nil
}

func (s *fakeSandboxes) CommitLeftovers(ctx context.Context, name, msg, emptyMsg, since string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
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

func (s *fakeSandboxes) ResetTo(ctx context.Context, name, branch, sha string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	box, err := s.exec(ctx, "ResetTo", name, branch, sha)
	if err != nil {
		return err
	}
	return s.resetTo(ctx, box, branch, sha)
}

// resetTo deja el clon de box en branch, exactamente en sha, sea cual sea la operación de git que
// tenga a medias, como sandbox.ResetTo. Se llama con mu cogido.
func (s *fakeSandboxes) resetTo(ctx context.Context, box *fakeBox, branch, sha string) error {
	op := "dejar " + branch + " en " + sha
	// Un merge a medias lo deshace el reset --hard.
	switch box.inProgress() {
	case "rebase":
		if _, err := runGit(ctx, box.dir, "rebase", "--abort"); err != nil {
			if _, err := s.git(ctx, op, box, "am", "--abort"); err != nil {
				return err
			}
		}
	case "cherry-pick":
		if _, err := runGit(ctx, box.dir, "cherry-pick", "--abort"); err != nil {
			if _, err := s.git(ctx, op, box, "cherry-pick", "--quit"); err != nil {
				return err
			}
		}
	}
	switchTo := []string{"switch", "-q", "-c", branch, sha}
	if _, err := runGit(ctx, box.dir, "show-ref", "--verify", "-q", "refs/heads/"+branch); err == nil {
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

func (s *fakeSandboxes) StartMerge(ctx context.Context, name, devSHA string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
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

func (s *fakeSandboxes) MergeInProgress(ctx context.Context, name string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	box, err := s.exec(ctx, "MergeInProgress", name)
	if err != nil {
		return false, err
	}
	return box.has("MERGE_HEAD"), nil
}

func (s *fakeSandboxes) AbortMerge(ctx context.Context, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	box, err := s.exec(ctx, "AbortMerge", name)
	if err != nil || !box.has("MERGE_HEAD") {
		return err
	}
	if _, err := runGit(ctx, box.dir, "merge", "--abort"); err == nil {
		return nil
	}
	_, err = s.git(ctx, "cancelar el merge", box, "reset", "-q", "--hard")
	return err
}

func (s *fakeSandboxes) Wake(ctx context.Context, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.exec(ctx, "Wake", name)
	return err
}

func (s *fakeSandboxes) Stop(ctx context.Context, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("Stop", name); err != nil {
		return err
	}
	box, ok := s.boxes[name]
	if !ok {
		return nil
	}
	return s.stop(ctx, name, box)
}

func (s *fakeSandboxes) Remove(ctx context.Context, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("Remove", name); err != nil {
		return err
	}
	return s.drop(ctx, name)
}

func (s *fakeSandboxes) DaemonNeedsRestart(context.Context) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("DaemonNeedsRestart"); err != nil {
		return false, err
	}
	if len(s.daemon) == 0 {
		return false, nil
	}
	needs := s.daemon[0]
	s.daemon = s.daemon[1:]
	return needs, nil
}

func (s *fakeSandboxes) RestartDaemon(ctx context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("RestartDaemon"); err != nil {
		return err
	}
	for name, box := range s.boxes {
		if err := s.stop(ctx, name, box); err != nil {
			return err
		}
	}
	return nil
}

func (s *fakeSandboxes) Secrets(context.Context) ([]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("Secrets"); err != nil {
		return nil, err
	}
	return slices.Clone(s.secrets), nil
}

func (s *fakeSandboxes) TemplateAge(_ context.Context, tag string) (time.Duration, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("TemplateAge", tag); err != nil {
		return 0, false, err
	}
	created, ok := s.templates[tag]
	if !ok {
		return 0, false, nil
	}
	return max(0, time.Since(created)), true, nil
}

func (s *fakeSandboxes) BuildTemplate(_ context.Context, tag string, _ fs.FS, _ string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.take("BuildTemplate", tag); err != nil {
		return err
	}
	s.templates[tag] = time.Now()
	return nil
}

// --- git ------------------------------------------------------------------------------------

// testGitEnv es el entorno de git de las pruebas fuera de git.Repo: el de git.Repo sin el token
// (ADR-56), con la identidad que el Engine pone dentro de los sandboxes.
var testGitEnv = []string{
	"LC_ALL=C",
	"GIT_CONFIG_GLOBAL=/dev/null",
	"GIT_CONFIG_NOSYSTEM=1",
	"GIT_CONFIG_PARAMETERS=",
	"GIT_CONFIG_COUNT=2",
	"GIT_CONFIG_KEY_0=core.excludesFile",
	"GIT_CONFIG_VALUE_0=/dev/null",
	"GIT_CONFIG_KEY_1=core.attributesFile",
	"GIT_CONFIG_VALUE_1=/dev/null",
	"GIT_TERMINAL_PROMPT=0",
	"GIT_ASKPASS=",
	"GIT_AUTHOR_NAME=factory",
	"GIT_AUTHOR_EMAIL=factory@localhost",
	"GIT_COMMITTER_NAME=factory",
	"GIT_COMMITTER_EMAIL=factory@localhost",
}

// runGit lanza git args en dir y devuelve su salida sin el salto de línea final. Si sale con un
// código distinto de 0, el error envuelve el *proc.ExitError.
func runGit(ctx context.Context, dir string, args ...string) (string, error) {
	res, err := proc.New().Run(ctx, proc.Cmd{Name: "git", Args: args, Dir: dir, Env: testGitEnv})
	if err != nil {
		return "", fmt.Errorf("git %s: %w", strings.Join(args, " "), err)
	}
	return strings.TrimSuffix(string(res.Stdout), "\n"), nil
}

// setupGit lanza git args en dir para preparar o mirar una prueba y devuelve su salida.
func setupGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := runGit(t.Context(), dir, args...)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// commit escribe files (ruta → contenido) en el árbol de dir y hace un commit msg, aunque no
// cambie nada.
func commit(t *testing.T, dir, msg string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		p := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	setupGit(t, dir, "add", "-A")
	setupGit(t, dir, "commit", "-q", "--allow-empty", "-m", msg)
}

// testEnv es lo que hay en git de una prueba de factory, en t.TempDir(): origin, un bare que hace de
// GitHub, con main (su rama por defecto) y develop, que llevan el skill do-proyecto; work, un clon de
// la persona desde el que se sube a origin; y el clon del Engine, hecho con git.Clone en
// <cfg.Dir>/clon, con develop como única rama local.
type testEnv struct {
	cfg    config.Config
	origin string
	work   string
	clone  string
	repo   git.Repo
}

// newTestEnv prepara los repositorios y la configuración de una prueba.
func newTestEnv(t *testing.T) *testEnv {
	t.Helper()
	root := t.TempDir()
	e := &testEnv{
		cfg: config.Config{
			Repo:        config.Repo{Owner: "duena", Name: "repo"},
			Token:       "ghp_secreto123",
			Brain:       "java-angular",
			DevBranch:   "develop",
			Wiki:        "agents_wiki",
			Plans:       "agents_plans",
			Network:     []string{"**"},
			Dir:         filepath.Join(root, "factoria"),
			Wait:        time.Minute,
			MaxTurns:    30,
			MaxFailures: 3,
			Person:      "persona",
			GitAuthor:   &config.Author{Name: "Fábrica de pruebas", Email: "fabrica@example.com"},
		},
		origin: filepath.Join(root, "origin.git"),
		work:   filepath.Join(root, "work"),
	}
	e.clone = filepath.Join(e.cfg.Dir, "clon")
	setupGit(t, root, "init", "-q", "--bare", "-b", "main", e.origin)
	setupGit(t, root, "clone", "-q", e.origin, e.work)
	commit(t, e.work, "inicio", map[string]string{
		"README.md":                              "hola\n",
		".claude/skills/do-proyecto/SKILL.md":    "---\nname: do-proyecto\n---\n",
		".claude/skills/do-proyecto/proyecto.sh": "#!/bin/sh\n",
	})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/main", "HEAD:refs/heads/"+e.cfg.DevBranch)
	repo, err := git.Clone(t.Context(), proc.New(), e.origin, e.clone, e.cfg.DevBranch, e.cfg.Token, *e.cfg.GitAuthor)
	if err != nil {
		t.Fatal(err)
	}
	e.repo = repo
	return e
}

// refusePushes pone en origin un hook pre-receive que rehúsa todo push con el mensaje msg, como una
// protección de rama de GitHub: un push del Engine da *git.PushRefusedError.
func (e *testEnv) refusePushes(t *testing.T, msg string) {
	t.Helper()
	writeHook(t, filepath.Join(e.origin, "hooks", "pre-receive"), "cat >&2 <<'EOF'\n"+msg+"\nEOF\nexit 1\n")
}

// writeHook escribe en path un hook de git, ejecutable, que hace script con sh.
func writeHook(t *testing.T, path, script string) {
	t.Helper()
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script), 0o600); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(path, info.Mode()|0o100); err != nil {
		t.Fatal(err)
	}
}

// claudeOutput es el stdout de claude -p --output-format json de una sesión que acaba bien con el
// resultado structured, un objeto JSON: lo que escribe el «agente» de una prueba.
func claudeOutput(structured string) string {
	return `{"type":"result","subtype":"success","is_error":false,"result":"hecho","structured_output":` + structured + `}`
}
