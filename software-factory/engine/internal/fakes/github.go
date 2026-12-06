package fakes

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// Issue es un issue del GitHub (campo Issues) con lo que GitHub guarda de él además de github.Issue.
type Issue struct {
	github.Issue
	Status   string // issue status; "" sin status
	Labels   []string
	Comments []github.Comment
}

// Card es la tarjeta de un issue en el tablero del GitHub.
type Card struct {
	Item   string
	issue  int
	Column string // "" sin columna
}

// Injected es un error que una prueba mete en una llamada al GitHub. Con Lost, la llamada hace
// lo suyo y devuelve el error igual: GitHub lo ha hecho y la respuesta se ha perdido.
type Injected struct {
	Err  error
	Lost bool
}

// planningStatuses son los issue status del repositorio, como los del repositorio de pruebas.
var planningStatuses = []string{"Backlog", "Todo", "In progress", "In review", "Done", "Not planned", "Duplicate"}

// GitHub es GitHub en memoria para las pruebas del Engine (es github.Client). Las ramas son las del bare origin,
// que hace de GitHub para git. Sigue las reglas de github.Client: una rama que no existe da false,
// una cuenta sin relación da none, un issue que no existe da *github.PermanentError 404 (salvo en
// RemoveLabel, donde todo 404 es nil), un comentario de más de 65 536 caracteres y un issue status
// que no existe dan *github.PermanentError 422, una columna que no está en el Board también, pero
// sin llegar a GitHub (ni se apunta ni gasta un error inyectado), y en el tablero lo que no existe
// (un item, un issue al añadirlo, un Board que no es el actual) da *github.BoardGoneError. Las
// pruebas preparan el estado con sus campos y con los helpers. Los helpers cogen Mu solos; los
// campos se tocan con Mu cogido si el Engine está en marcha en otra goroutine.
type GitHub struct {
	Mu             sync.Mutex          // protege el resto de los campos
	Origin         string              // el bare origin, que hace de GitHub para git
	TokenAccount   github.Account      // Scopes nil: el token no es clásico
	Issues         []*Issue            // Issues[n-1] es el issue n
	cards          []*Card             // en el orden en que entraron en el tablero
	Perms          map[string]string   // cuenta → permiso en el repositorio; sin entrada, none
	Labels         map[string]string   // etiquetas del repositorio: nombre → color
	CommentEditors map[string][]string // node id de un comentario → cuentas que lo han editado
	board          github.Board        // el tablero actual, el del último EnsureBoard
	// BoardGone es que la persona ha borrado el proyecto del tablero: Cards, AddCard y SetColumn
	// dan *github.BoardGoneError hasta que EnsureBoard crea uno nuevo. Un
	// campo Status borrado y vuelto a crear dentro del mismo proyecto no se modela.
	BoardGone bool
	project   int                   // número del proyecto actual; va en sus ids y en los de sus items
	Ambiguous bool                  // EnsureBoard da github.ErrAmbiguousBoard
	Errs      map[string][]Injected // método → lo que dan sus próximas llamadas, en orden
	Calls     []string              // cada llamada que llega a GitHub, en orden
	Writes    []string              // cada escritura en los issues y sus tarjetas, en orden
}

var _ github.Client = (*GitHub)(nil)

// NewGitHub devuelve un GitHub sin issues cuyo git es el bare origin. La cuenta del token es
// fabrica, con los scopes que pide el Engine.
func NewGitHub(origin string) *GitHub {
	return &GitHub{
		Origin:         origin,
		TokenAccount:   github.Account{Login: "fabrica", ID: 1001, Name: "Fábrica", Scopes: []string{"repo", "project", "workflow"}},
		Perms:          map[string]string{},
		Labels:         map[string]string{},
		CommentEditors: map[string][]string{},
		Errs:           map[string][]Injected{},
		project:        1,
	}
}

// AddIssue abre un issue con los datos de issue (Author, Title, Body, BlockedBy...) y devuelve su
// número. Sin Created, es ahora.
func (f *GitHub) AddIssue(issue github.Issue) int {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	issue.Number = len(f.Issues) + 1
	issue.NodeID = "I_" + strconv.Itoa(issue.Number)
	issue.URL = "https://github.com/duena/repo/issues/" + strconv.Itoa(issue.Number)
	issue.Open = true
	if issue.Created.IsZero() {
		issue.Created = time.Now()
	}
	f.Issues = append(f.Issues, &Issue{Issue: issue})
	return issue.Number
}

// PutCard pone la tarjeta del issue n en column, como la persona en la web: si no tiene tarjeta, se
// la añade. No es una escritura del Engine.
func (f *GitHub) PutCard(n int, column string) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	f.CardOf(n).Column = column
}

// AddComment publica en el issue n un comentario de author con body, como en la web: no es una
// escritura del Engine.
func (f *GitHub) AddComment(n int, author, body string) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	f.newComment(f.Issues[n-1], author, body)
}

// CardOf devuelve la tarjeta del issue n y, si no tiene, se la añade sin columna.
func (f *GitHub) CardOf(n int) *Card {
	for _, c := range f.cards {
		if c.issue == n {
			return c
		}
	}
	c := &Card{Item: fmt.Sprintf("PVTI_%d_%d", f.project, n), issue: n}
	f.cards = append(f.cards, c)
	return c
}

// take apunta la llamada y saca lo inyectado para ella. Se llama con mu cogido.
func (f *GitHub) take(method string, args ...any) Injected {
	call := method
	for _, a := range args {
		call += " " + fmt.Sprint(a)
	}
	f.Calls = append(f.Calls, call)
	queue := f.Errs[method]
	if len(queue) == 0 {
		return Injected{}
	}
	f.Errs[method] = queue[1:]
	return queue[0]
}

// failsNow es el error con el que la llamada falla antes de hacer nada: el inyectado, salvo si la
// respuesta se pierde después de hacerlo.
func (inj Injected) failsNow() error {
	if inj.Lost {
		return nil
	}
	return inj.Err
}

// issue devuelve el issue n. Se llama con mu cogido.
func (f *GitHub) issue(n int) (*Issue, error) {
	if n < 1 || n > len(f.Issues) {
		return nil, fmt.Errorf("issue %d: %w", n, &github.PermanentError{Status: http.StatusNotFound, Msg: "Not Found"})
	}
	return f.Issues[n-1], nil
}

// Account implementa github.Client.
func (f *GitHub) Account(context.Context) (github.Account, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("Account"); inj.Err != nil {
		return github.Account{}, inj.Err
	}
	return f.TokenAccount, nil
}

// OpenIssues implementa github.Client.
func (f *GitHub) OpenIssues(context.Context) ([]github.Issue, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("OpenIssues"); inj.Err != nil {
		return nil, inj.Err
	}
	var open []github.Issue
	for _, i := range f.Issues {
		if i.Open {
			open = append(open, i.Issue)
		}
	}
	slices.SortStableFunc(open, func(a, b github.Issue) int { return a.Created.Compare(b.Created) })
	return open, nil
}

// Issue implementa github.Client.
func (f *GitHub) Issue(_ context.Context, n int) (github.Issue, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("Issue", n); inj.Err != nil {
		return github.Issue{}, inj.Err
	}
	i, err := f.issue(n)
	if err != nil {
		return github.Issue{}, err
	}
	return i.Issue, nil
}

// Comments implementa github.Client.
func (f *GitHub) Comments(_ context.Context, n int) ([]github.Comment, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("Comments", n); inj.Err != nil {
		return nil, inj.Err
	}
	i, err := f.issue(n)
	if err != nil {
		return nil, err
	}
	return slices.Clone(i.Comments), nil
}

// Permission implementa github.Client.
func (f *GitHub) Permission(_ context.Context, login string) (string, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("Permission", login); inj.Err != nil {
		return "", inj.Err
	}
	if p, ok := f.Perms[login]; ok {
		return p, nil
	}
	return "none", nil
}

// EnsureLabel implementa github.Client.
func (f *GitHub) EnsureLabel(_ context.Context, name, color string) error {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	inj := f.take("EnsureLabel", name, color)
	if err := inj.failsNow(); err != nil {
		return err
	}
	f.Labels[name] = color
	return inj.Err
}

// AddLabel implementa github.Client.
func (f *GitHub) AddLabel(_ context.Context, n int, name string) error {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	inj := f.take("AddLabel", n, name)
	if err := inj.failsNow(); err != nil {
		return err
	}
	i, err := f.issue(n)
	if err != nil {
		return err
	}
	if !slices.Contains(i.Labels, name) {
		i.Labels = append(i.Labels, name)
	}
	f.Writes = append(f.Writes, fmt.Sprintf("label #%d +%s", n, name))
	return inj.Err
}

// RemoveLabel implementa github.Client.
func (f *GitHub) RemoveLabel(_ context.Context, n int, name string) error {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	inj := f.take("RemoveLabel", n, name)
	if err := inj.failsNow(); err != nil {
		return err
	}
	// Como en github, un issue que no existe o que no tiene la etiqueta no es error.
	i, err := f.issue(n)
	if err == nil && slices.Contains(i.Labels, name) {
		f.removeLabel(i, name)
	}
	return inj.Err
}

// removeLabel quita la etiqueta name del issue i. Se llama con mu cogido.
func (f *GitHub) removeLabel(i *Issue, name string) {
	i.Labels = slices.DeleteFunc(i.Labels, func(l string) bool { return l == name })
	f.Writes = append(f.Writes, fmt.Sprintf("label #%d -%s", i.Number, name))
}

// RemoveLabelEverywhere implementa github.Client.
func (f *GitHub) RemoveLabelEverywhere(_ context.Context, name string) error {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	inj := f.take("RemoveLabelEverywhere", name)
	if err := inj.failsNow(); err != nil {
		return err
	}
	for _, i := range f.Issues {
		if slices.Contains(i.Labels, name) {
			f.removeLabel(i, name)
		}
	}
	return inj.Err
}

// Comment implementa github.Client.
func (f *GitHub) Comment(_ context.Context, n int, body string) (string, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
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
	c := f.newComment(i, f.TokenAccount.Login, body)
	// La línea del título, sin las marcas.
	title, _, _ := strings.Cut(comment.Strip(body), "\n")
	f.Writes = append(f.Writes, fmt.Sprintf("comment #%d: %s", n, title))
	return c.URL, inj.Err
}

// newComment añade al issue i un comentario de author. Se llama con mu cogido.
func (f *GitHub) newComment(i *Issue, author, body string) github.Comment {
	id := int64(1)
	for _, other := range f.Issues {
		id += int64(len(other.Comments))
	}
	c := github.Comment{
		ID:      id,
		NodeID:  "IC_" + strconv.FormatInt(id, 10),
		Author:  author,
		Body:    body,
		URL:     i.URL + "#issuecomment-" + strconv.FormatInt(id, 10),
		Created: time.Now(),
	}
	i.Comments = append(i.Comments, c)
	return c
}

// Close implementa github.Client.
func (f *GitHub) Close(_ context.Context, n int, reason github.CloseReason) error {
	f.Mu.Lock()
	defer f.Mu.Unlock()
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
	i.Status = "Done"
	if reason == github.CloseNotPlanned {
		i.Status = "Not planned"
	}
	f.Writes = append(f.Writes, fmt.Sprintf("close #%d %s", n, reason))
	return inj.Err
}

// BranchExists implementa github.Client.
func (f *GitHub) BranchExists(ctx context.Context, branch string) (bool, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("BranchExists", branch); inj.Err != nil {
		return false, inj.Err
	}
	_, err := RunGit(ctx, f.Origin, "show-ref", "--verify", "-q", "refs/heads/"+branch)
	if e, ok := errors.AsType[*proc.ExitError](err); ok && e.Code == 1 {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("buscar la rama %s: %w: %w", branch, github.ErrUnavailable, err)
	}
	return true, nil
}

// EnsureBoard implementa github.Client.
func (f *GitHub) EnsureBoard(_ context.Context, _, _ string, columns []github.Column) (github.Board, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	inj := f.take("EnsureBoard", len(columns))
	if err := inj.failsNow(); err != nil {
		return github.Board{}, err
	}
	if f.Ambiguous {
		return github.Board{}, github.ErrAmbiguousBoard
	}
	if f.BoardGone {
		// El proyecto borrado se crea de nuevo, con el número siguiente y sin tarjetas: sus items
		// ya no existen, y los que añada AddCard tienen ids nuevos.
		f.project++
		f.cards = nil
		f.BoardGone = false
	}
	id := strconv.Itoa(f.project)
	options := make(map[string]string, len(columns))
	for _, c := range columns {
		options[c.Name] = "opt_" + id + "_" + c.Name
	}
	f.board = github.Board{ProjectID: "PVT_tablero_" + id, StatusFieldID: "PVTSSF_status_" + id, Options: options, Number: f.project}
	return f.board, inj.Err
}

// current dice si b es el tablero actual: no está borrado y es el del último EnsureBoard. Se llama
// con mu cogido.
func (f *GitHub) current(b github.Board) bool {
	return !f.BoardGone && f.board.ProjectID != "" && b.ProjectID == f.board.ProjectID
}

// errNoNode es el *github.BoardGoneError de GitHub cuando no existe el nodo id (un proyecto, un
// issue o un item).
func errNoNode(id string) error {
	return &github.BoardGoneError{Msg: "Could not resolve to a node with the global id of '" + id + "'"}
}

// Cards implementa github.Client.
func (f *GitHub) Cards(_ context.Context, b github.Board) ([]github.Card, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("Cards"); inj.Err != nil {
		return nil, inj.Err
	}
	if !f.current(b) {
		// Cards busca el proyecto por su número.
		return nil, &github.BoardGoneError{Msg: fmt.Sprintf("Could not resolve to a ProjectV2 with the number %d.", b.Number)}
	}
	cards := make([]github.Card, 0, len(f.cards))
	for _, c := range f.cards {
		i := f.Issues[c.issue-1]
		cards = append(cards, github.Card{ItemID: c.Item, Issue: c.issue, Column: c.Column, IssueStatus: i.Status, Closed: !i.Open})
	}
	return cards, nil
}

// AddCard implementa github.Client.
func (f *GitHub) AddCard(_ context.Context, b github.Board, issueNodeID string) (string, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	inj := f.take("AddCard", issueNodeID)
	if err := inj.failsNow(); err != nil {
		return "", err
	}
	if !f.current(b) {
		return "", errNoNode(b.ProjectID)
	}
	i := slices.IndexFunc(f.Issues, func(i *Issue) bool { return i.NodeID == issueNodeID })
	if i < 0 {
		return "", errNoNode(issueNodeID)
	}
	c := f.CardOf(i + 1)
	f.Writes = append(f.Writes, fmt.Sprintf("card #%d", c.issue))
	return c.Item, inj.Err
}

// SetColumn implementa github.Client.
func (f *GitHub) SetColumn(_ context.Context, b github.Board, itemID, column string) error {
	f.Mu.Lock()
	defer f.Mu.Unlock()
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
	i := slices.IndexFunc(f.cards, func(c *Card) bool { return c.Item == itemID })
	if i < 0 {
		return errNoNode(itemID)
	}
	f.cards[i].Column = column
	f.Writes = append(f.Writes, fmt.Sprintf("column #%d %s", f.cards[i].issue, column))
	return inj.Err
}

// Editors implementa github.Client.
func (f *GitHub) Editors(_ context.Context, commentNodeID string) ([]string, error) {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	if inj := f.take("Editors", commentNodeID); inj.Err != nil {
		return nil, inj.Err
	}
	return slices.Clone(f.CommentEditors[commentNodeID]), nil
}

// SetIssueStatus implementa github.Client.
func (f *GitHub) SetIssueStatus(_ context.Context, n int, status string) error {
	f.Mu.Lock()
	defer f.Mu.Unlock()
	inj := f.take("SetIssueStatus", n, status)
	if err := inj.failsNow(); err != nil {
		return err
	}
	i, err := f.issue(n)
	if err != nil {
		return err
	}
	// A un issue cerrado no se le pone, y si ya lo tiene no se escribe, como en github.
	if !i.Open || i.Status == status {
		return inj.Err
	}
	if !slices.Contains(planningStatuses, status) {
		err := &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "el repositorio no tiene el issue status " + status}
		return fmt.Errorf("poner el issue status %s al issue %d: %w", status, n, err)
	}
	i.Status = status
	f.Writes = append(f.Writes, fmt.Sprintf("status #%d %s", n, status))
	return inj.Err
}
