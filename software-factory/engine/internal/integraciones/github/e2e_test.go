//go:build e2e

package github

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
	gogithub "github.com/google/go-github/v93/github"
	"github.com/shurcooL/githubv4"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

// TestE2E prueba el paquete contra GitHub de verdad, con la configuración de factoría del fichero
// SF_E2E_CONFIG (solo usa repositorio, token y rama). Escribe en GitHub:
//   - EnsureBoard dos veces: adopta el tablero que se llama como el repositorio (o lo crea) y lo
//     completa; con el tablero ya completo, no manda nada.
//   - Dos issues de usar y tirar, [e2e:github] <RUN> bloqueante y bloqueado, con la dependencia,
//     un comentario editado, la tarjeta del bloqueado en Humano y su issue status In review, y dos
//     escrituras que tienen que fallar en el tablero: SetColumn con una opción que no existe y
//     AddCard de un issue que no existe.
//   - Un proyecto de usar y tirar, [e2e:github] <RUN>, enlazado al repositorio, para probar las
//     escrituras de EnsureBoard (crear, enlazar, columnas, vista, quitar fases). En él va también
//     una tarjeta del issue bloqueado, para ver qué da SetColumn con una opción borrada y, después
//     de quitarla, con un item que ya no existe.
//
// Al acabar borra el proyecto y deja los dos issues cerrados como not planned, con su tarjeta en
// Hecho. Si la prueba se corta sin llegar a la limpieza (Ctrl-C), los issues abiertos se reconocen
// por el prefijo [e2e:, pero el proyecto [e2e:github] <RUN> hay que borrarlo a mano.
// No se lanza con un Engine ni la fábrica de bash en marcha sobre el repositorio: podrían tocar los
// issues de la prueba.
func TestE2E(t *testing.T) {
	path := os.Getenv("SF_E2E_CONFIG")
	if path == "" {
		t.Skip("sin SF_E2E_CONFIG")
	}
	// No usa config.Load: config importa este paquete.
	data, err := fs.ReadFile(os.DirFS(filepath.Dir(path)), filepath.Base(path))
	if err != nil {
		t.Fatal(err)
	}
	var cfg struct {
		Repo      string `json:"repositorio"`
		Token     string `json:"token"`
		DevBranch string `json:"rama"`
	}
	if err := json.Unmarshal(data, &cfg); err != nil {
		t.Fatal(err)
	}
	owner, name, ok := strings.Cut(cfg.Repo, "/")
	if !ok {
		t.Fatalf("repositorio %q no tiene la forma dueño/nombre", cfg.Repo)
	}
	c := New(secret.Secret(cfg.Token), Repo{Owner: owner, Name: name}).(*client)
	run := time.Now().Format("20060102-150405")

	account := e2eAccount(t, c)
	e2eBranches(t, c, cfg.DevBranch, run)
	e2ePermissions(t, c, account.Login, run)
	b := e2eBoard(t, c)
	e2eCardsCost(t, c, b)
	blocked := e2eIssues(t, c, b, account.Login, run)
	e2eScratchBoard(t, c, blocked, run)
}

func e2eAccount(t *testing.T, c *client) Account {
	t.Helper()
	account, err := c.Account(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("cuenta del token: %s, scopes %v", account.Login, account.Scopes)
	for _, scope := range []string{"repo", "project", "workflow"} {
		if !slices.Contains(account.Scopes, scope) {
			t.Errorf("al token le falta el scope %s: %v", scope, account.Scopes)
		}
	}
	return account
}

func e2eBranches(t *testing.T, c *client, devBranch, run string) {
	t.Helper()
	for branch, want := range map[string]bool{devBranch: true, "sf-e2e-no-existe-" + run: false} {
		got, err := c.BranchExists(t.Context(), branch)
		if err != nil || got != want {
			t.Errorf("BranchExists(%s) = %v, %v; quiere %v sin error", branch, got, err, want)
		}
	}
}

// e2ePermissions mira el permiso de la cuenta del token, el de ghost (en un repositorio público,
// read: GitHub no da 404 a una cuenta sin relación) y el de una cuenta que no existe (none).
func e2ePermissions(t *testing.T, c *client, login, run string) {
	t.Helper()
	for account, ok := range map[string]func(string) bool{
		login:                     func(p string) bool { return p == "admin" || p == "write" },
		"ghost":                   func(p string) bool { return p == "read" || p == "none" },
		"sf-e2e-no-existe-" + run: func(p string) bool { return p == "none" },
	} {
		got, err := c.Permission(t.Context(), account)
		t.Logf("Permission(%s) = %q, %v", account, got, err)
		if err != nil || !ok(got) {
			t.Errorf("Permission(%s) = %q, %v", account, got, err)
		}
	}
}

// e2eBoard llama dos veces a EnsureBoard: la primera adopta el tablero que hubiera con el nombre
// del repositorio (con el mismo número) o lo crea; la segunda no escribe nada. Después comprueba
// en GitHub las columnas, en su orden y con los colores de la fábrica.
func e2eBoard(t *testing.T, c *client) Board {
	t.Helper()
	repoID, _, before, err := c.namedProjects(t.Context(), c.repo.Name)
	if err != nil {
		t.Fatal(err)
	}
	mutations := countMutations(t, c)
	first, err := c.EnsureBoard(t.Context(), c.repo.Name, "Kanban", specColumns())
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("primer EnsureBoard: tablero %d con %d mutaciones", first.Number, *mutations)
	if len(before) == 1 {
		p, err := c.chooseProject(t.Context(), before, repoID, c.repo.Name)
		if err != nil {
			t.Fatal(err)
		}
		if p.Number != first.Number {
			t.Errorf("EnsureBoard da el tablero %d, quiere el que había, %d", first.Number, p.Number)
		}
		field, _ := p.statusField()
		for _, o := range field.Options {
			if id, ok := first.Options[o.Name]; ok && id != o.ID {
				t.Errorf("la columna %s pasa del id %s al %s: sus tarjetas perderían la columna", o.Name, o.ID, id)
			}
		}
	}
	*mutations = 0
	second, err := c.EnsureBoard(t.Context(), c.repo.Name, "Kanban", specColumns())
	if err != nil {
		t.Fatal(err)
	}
	if *mutations != 0 {
		t.Errorf("el segundo EnsureBoard manda %d mutaciones, quiere ninguna", *mutations)
	}
	if diff := cmp.Diff(first, second); diff != "" {
		t.Errorf("el segundo EnsureBoard da otro tablero (-primero +segundo):\n%s", diff)
	}

	e2eReread(t, c, first.ProjectID, repoID, specColumns())
	return first
}

// countMutations cuenta las mutaciones GraphQL que salen por el transporte de c, que es el mismo
// para REST y GraphQL.
func countMutations(t *testing.T, c *client) *int {
	t.Helper()
	transport := c.rest.Client().Transport.(*rateTransport)
	count := new(int)
	next := transport.next
	transport.next = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.Body != nil && strings.HasSuffix(req.URL.Path, "/graphql") {
			body, err := io.ReadAll(req.Body)
			if err != nil {
				return nil, err
			}
			req.Body = io.NopCloser(bytes.NewReader(body))
			if bytes.HasPrefix(body, []byte(`{"query":"mutation`)) {
				*count++
			}
		}
		return next.RoundTrip(req)
	})
	t.Cleanup(func() { transport.next = next })
	return count
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

// e2eCardsCost mide lo que gasta una llamada a Cards con X-RateLimit-Remaining de las respuestas
// GraphQL, que sale al momento: la de la última petición anterior y la de la última página de
// Cards. Apunta también GET /rate_limit, que no gasta cupo pero tarda en reflejar lo gastado (en
// la primera ejecución midió 0 puntos).
func e2eCardsCost(t *testing.T, c *client, b Board) {
	t.Helper()
	remaining := lastRemaining(t, c)
	items, err := c.boardItems(t.Context(), b.Number, b.StatusFieldID)
	if err != nil {
		t.Fatal(err)
	}
	before := *remaining
	limitBefore, _, err := c.rest.RateLimit.Get(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	cards, err := c.Cards(t.Context(), b)
	if err != nil {
		t.Fatal(err)
	}
	used := before - *remaining
	limitAfter, _, err := c.rest.RateLimit.Get(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	pages := len(items)/100 + 1
	t.Logf("Cards: %d tarjetas en %d páginas, %d puntos de GraphQL según X-RateLimit-Remaining (%d → %d); GET /rate_limit: %d → %d",
		len(cards), pages, used, before, *remaining, limitBefore.GetGraphQL().Remaining, limitAfter.GetGraphQL().Remaining)
	if used <= 0 || used > 5*pages {
		t.Errorf("Cards gasta %d puntos en %d páginas, quiere entre 1 y %d", used, pages, 5*pages)
	}
}

// lastRemaining apunta el X-RateLimit-Remaining de la última respuesta GraphQL que pasa por el
// transporte de c.
func lastRemaining(t *testing.T, c *client) *int {
	t.Helper()
	transport := c.rest.Client().Transport.(*rateTransport)
	remaining := new(int)
	next := transport.next
	transport.next = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		resp, err := next.RoundTrip(req)
		if err == nil && strings.HasSuffix(req.URL.Path, "/graphql") {
			if n, convErr := strconv.Atoi(resp.Header.Get("X-RateLimit-Remaining")); convErr == nil {
				*remaining = n
			}
		}
		return resp, err
	})
	t.Cleanup(func() { transport.next = next })
	return remaining
}

// e2eIssues crea un issue bloqueado por otro, con un comentario editado, y prueba con ellos las
// llamadas de los issues y de las tarjetas.
func e2eIssues(t *testing.T, c *client, b Board, login, run string) *gogithub.Issue {
	t.Helper()
	blocker := e2eIssue(t, c, b, "[e2e:github] "+run+" bloqueante")
	blocked := e2eIssue(t, c, b, "[e2e:github] "+run+" bloqueado")
	ctx := t.Context()
	if _, _, err := c.rest.Issues.AddBlockedBy(ctx, c.repo.Owner, c.repo.Name, int64(blocked.GetNumber()),
		gogithub.IssueDependencyRequest{IssueID: blocker.GetID()}); err != nil {
		t.Fatal(err)
	}

	want := map[int]int{blocker.GetNumber(): 0, blocked.GetNumber(): 1}
	got := map[int]int{}
	eventually(t, "OpenIssues con los dos issues y el bloqueo", func() bool {
		open, err := c.OpenIssues(ctx)
		if err != nil {
			t.Fatal(err)
		}
		clear(got)
		for _, i := range open {
			if _, ok := want[i.Number]; ok {
				got[i.Number] = i.BlockedBy
			}
		}
		return maps.Equal(got, want)
	})
	if !maps.Equal(got, want) {
		t.Errorf("OpenIssues: issue → bloqueado por = %v, quiere %v", got, want)
	}
	if issue, err := c.Issue(ctx, blocked.GetNumber()); err != nil || !issue.Open || issue.Author != login {
		t.Errorf("Issue(%d) = %+v, %v", blocked.GetNumber(), issue, err)
	}
	e2eEditors(t, c, blocked.GetNumber(), login)
	e2eCard(t, c, b, blocked)
	return blocked
}

// e2eIssue crea un issue con el título title y deja preparada su limpieza: su tarjeta en Hecho y
// el issue cerrado como not planned. Las limpiezas van al revés de como se registran: el
// bloqueado se cierra antes que el bloqueante.
func e2eIssue(t *testing.T, c *client, b Board, title string) *gogithub.Issue {
	t.Helper()
	issue, _, err := c.rest.Issues.Create(t.Context(), c.repo.Owner, c.repo.Name, gogithub.CreateIssueRequest{
		Title: title,
		Body:  new("Issue de la prueba e2e del paquete github de la Software Factory: se cierra solo al acabar."),
	})
	if err != nil {
		t.Fatal(err)
	}
	n := issue.GetNumber()
	t.Logf("creado el issue %d: %s", n, title)
	t.Cleanup(func() {
		// t.Context() ya está cancelado cuando corre la limpieza.
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		item, err := c.AddCard(ctx, b, issue.GetNodeID())
		if err == nil {
			err = c.SetColumn(ctx, b, item, "Hecho")
		}
		if err != nil {
			t.Errorf("dejar en Hecho la tarjeta del issue %d: %v", n, err)
		}
		if err := c.Close(ctx, n, CloseNotPlanned); err != nil {
			t.Errorf("cerrar el issue %d: %v", n, err)
		}
	})
	return issue
}

// e2eEditors publica un comentario en el issue n, lo edita y comprueba que Editors da la cuenta del
// token.
func e2eEditors(t *testing.T, c *client, n int, login string) {
	t.Helper()
	ctx := t.Context()
	if _, err := c.Comment(ctx, n, "Comentario de la prueba e2e."); err != nil {
		t.Fatal(err)
	}
	comments, err := c.Comments(ctx, n)
	if err != nil || len(comments) != 1 {
		t.Fatalf("Comments(%d) = %+v, %v; quiere un comentario", n, comments, err)
	}
	cm := comments[0]
	if _, _, err := c.rest.Issues.UpdateComment(ctx, c.repo.Owner, c.repo.Name, cm.ID,
		gogithub.IssueCommentRequest{Body: "Comentario de la prueba e2e, editado."}); err != nil {
		t.Fatal(err)
	}
	editors, err := c.Editors(ctx, cm.NodeID)
	if err != nil || !slices.Equal(editors, []string{login}) {
		t.Errorf("Editors = %v, %v; quiere [%s]", editors, err, login)
	}
}

// e2eCard prueba AddCard, SetIssueStatus y SetColumn con el issue, cada escritura con su lectura, y
// qué errores da GitHub con ids que no existen. La tarjeta va a Humano, que nadie coge.
func e2eCard(t *testing.T, c *client, b Board, issue *gogithub.Issue) {
	t.Helper()
	ctx := t.Context()
	n := issue.GetNumber()
	// Si ya tiene tarjeta, la ha puesto un Engine, la fábrica de bash o un workflow del proyecto
	// (Auto-add): la prueba no vería el alta. Es una sola lectura: una tarjeta que GitHub aún no
	// enseña no se ve aquí.
	if card, ok := e2eCardOf(t, c, b, n); ok {
		t.Fatalf("el issue %d ya tiene tarjeta (%+v): hay un Engine o una fábrica en marcha, o el workflow Auto-add del proyecto está activo", n, card)
	}
	item, err := c.AddCard(ctx, b, issue.GetNodeID())
	if err != nil {
		t.Fatal(err)
	}
	again, err := c.AddCard(ctx, b, issue.GetNodeID())
	if err != nil || again != item {
		t.Errorf("AddCard otra vez = %q, %v; quiere el mismo item %q", again, err, item)
	}

	if err := c.SetIssueStatus(ctx, n, "In review"); err != nil {
		t.Fatal(err)
	}
	e2eWaitCard(t, c, b, n, "el issue status In review", func(card Card) bool { return card.IssueStatus == "In review" })
	if err := c.SetColumn(ctx, b, item, "Humano"); err != nil {
		t.Fatal(err)
	}
	e2eWaitCard(t, c, b, n, "la columna Humano", func(card Card) bool { return card.Column == "Humano" })

	// Un id de opción que no es del campo: GitHub da un error GraphQL VALIDATION, que en el tablero
	// es *BoardGoneError.
	gone := b
	gone.Options = map[string]string{"Humano": "00000000"}
	wantBoardGone(t, "SetColumn con una opción ajena", c.SetColumn(ctx, gone, item, "Humano"))
	// Con board, un NOT_FOUND es *BoardGoneError y factory rehace el tablero sin necesidad.
	_, err = c.AddCard(ctx, b, "I_noexiste")
	t.Logf("AddCard de un issue que no existe: %s (%v)", class(err), err)
}

// e2eWaitCard espera a que la tarjeta del issue n en el tablero b cumpla ok (lo que dice what).
func e2eWaitCard(t *testing.T, c *client, b Board, n int, what string, ok func(Card) bool) {
	t.Helper()
	var card Card
	if !eventually(t, fmt.Sprintf("tarjeta del issue %d con %s", n, what), func() bool {
		card, _ = e2eCardOf(t, c, b, n)
		return ok(card)
	}) {
		t.Errorf("la tarjeta del issue %d es %+v; quiere %s", n, card, what)
	}
}

// eventually repite check, cada 2 s y durante 30 s como mucho, hasta que da true, y apunta cuánto
// ha tardado: lo que se acaba de escribir en GitHub tarda en verse en sus lecturas (medido en
// GitHub: OpenIssues y Cards no veían enseguida lo recién escrito).
func eventually(t *testing.T, what string, check func() bool) bool {
	t.Helper()
	start := time.Now()
	for !check() {
		if time.Since(start) > 30*time.Second {
			t.Logf("%s: no se ve tras %v", what, time.Since(start).Round(time.Second))
			return false
		}
		<-time.After(2 * time.Second)
	}
	t.Logf("%s: se ve tras %v", what, time.Since(start).Round(time.Second))
	return true
}

// wantBoardGone apunta el error err de what y comprueba que es *BoardGoneError.
func wantBoardGone(t *testing.T, what string, err error) {
	t.Helper()
	t.Logf("%s: %s (%v)", what, class(err), err)
	if _, ok := errors.AsType[*BoardGoneError](err); !ok {
		t.Errorf("%s: %s; quiere *BoardGoneError", what, class(err))
	}
}

// e2eCardOf devuelve la tarjeta del issue n en el tablero b, si la tiene.
func e2eCardOf(t *testing.T, c *client, b Board, n int) (Card, bool) {
	t.Helper()
	cards, err := c.Cards(t.Context(), b)
	if err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(cards, func(card Card) bool { return card.Issue == n })
	if i < 0 {
		return Card{}, false
	}
	return cards[i], true
}

// e2eScratchBoard prueba las escrituras de EnsureBoard, que con el tablero ya completo no se
// mandan, sobre un proyecto de usar y tirar que borra al acabar: lo crea, lo enlaza, le pone las
// columnas y la vista, y después cambia las fases con la tarjeta de issue en una que se quita.
func e2eScratchBoard(t *testing.T, c *client, issue *gogithub.Issue, run string) {
	t.Helper()
	ctx := t.Context()
	repoID, ownerID, _, err := c.namedProjects(ctx, c.repo.Name)
	if err != nil {
		t.Fatal(err)
	}
	p := e2eProject(t, c, ownerID, "[e2e:github] "+run)
	first, err := c.prepareBoard(ctx, p, repoID, "Kanban", specColumns())
	if err != nil {
		t.Fatal(err)
	}
	p = e2eReread(t, c, p.ID, repoID, specColumns())

	item, err := c.AddCard(ctx, first, issue.GetNodeID())
	if err == nil {
		err = c.SetColumn(ctx, first, item, "Depurando")
	}
	if err != nil {
		t.Fatal(err)
	}
	// Sin esperar, optionsInUse podría no ver aún la tarjeta y borrar Depurando.
	e2eWaitCard(t, c, first, issue.GetNumber(), "la columna Depurando", func(card Card) bool { return card.Column == "Depurando" })
	second := e2eChangePhases(t, c, p, repoID, first)
	e2eWaitItemOption(t, c, second, item, first.Options["Depurando"])

	// first.Options lleva aún el id de Creando tests, que e2eChangePhases ha borrado: una opción
	// borrada de verdad, que tiene que dar *BoardGoneError para que factory rehaga el tablero.
	wantBoardGone(t, "SetColumn con una opción borrada", c.SetColumn(ctx, first, item, "Creando tests"))
	e2eDeletedItem(t, c, second, item)
}

// e2eWaitItemOption espera a que el item del tablero b tenga la opción de Status optionID: el id, y
// no solo el nombre, es lo que dice que la tarjeta no ha perdido su columna.
func e2eWaitItemOption(t *testing.T, c *client, b Board, item, optionID string) {
	t.Helper()
	var got string
	if !eventually(t, "la tarjeta con la opción "+optionID, func() bool {
		items, err := c.boardItems(t.Context(), b.Number, b.StatusFieldID)
		if err != nil {
			t.Fatal(err)
		}
		i := slices.IndexFunc(items, func(it boardItem) bool { return it.ID == item })
		got = ""
		if i >= 0 {
			got = items[i].FieldValueByName.ProjectV2ItemFieldSingleSelectValue.OptionID
		}
		return got == optionID
	}) {
		t.Errorf("tras cambiar las fases, la tarjeta %s tiene la opción %q; quiere %s", item, got, optionID)
	}
}

// e2eChangePhases quita dos fases del proyecto p, Depurando (con una tarjeta) y Creando tests (sin
// ninguna), y añade otra: una sola mutación que conserva los ids, Depurando al final y Creando tests
// borrada.
func e2eChangePhases(t *testing.T, c *client, p project, repoID string, before Board) Board {
	t.Helper()
	var columns []Column
	for _, col := range specColumns() {
		if col.Name == "Hecho" {
			columns = append(columns, Column{"Revisando", "BLUE"})
		}
		if col.Name != "Creando tests" && col.Name != "Depurando" {
			columns = append(columns, col)
		}
	}
	mutations := countMutations(t, c)
	after, err := c.prepareBoard(t.Context(), p, repoID, "Kanban", columns)
	if err != nil {
		t.Fatal(err)
	}
	if *mutations != 1 {
		t.Errorf("cambiar las fases manda %d mutaciones, quiere una", *mutations)
	}
	for name, id := range after.Options {
		if old, ok := before.Options[name]; ok && old != id {
			t.Errorf("la opción %s pasa del id %s al %s: sus tarjetas perderían la columna", name, old, id)
		}
	}
	e2eReread(t, c, p.ID, repoID, append(columns, Column{"Depurando", "PURPLE"}))
	return after
}

// e2eProject crea en la cuenta ownerID el proyecto title y lo borra al acabar la prueba.
func e2eProject(t *testing.T, c *client, ownerID, title string) project {
	t.Helper()
	p, err := c.createProject(t.Context(), ownerID, title)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("creado el proyecto %d: %s", p.Number, title)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		var m struct {
			DeleteProjectV2 struct{ ClientMutationID string } `graphql:"deleteProjectV2(input: $input)"`
		}
		if err := c.mutate(ctx, true, &m, githubv4.DeleteProjectV2Input{ProjectID: p.ID}); err != nil {
			t.Errorf("borrar el proyecto %d: %v", p.Number, err)
		}
	})
	return p
}

// e2eReread lee otra vez el proyecto id y comprueba que sus columnas son want, en ese orden y con
// esos colores, que está enlazado al repositorio repoID y que tiene la vista Kanban.
func e2eReread(t *testing.T, c *client, id, repoID string, want []Column) project {
	t.Helper()
	var p project
	var got []Column
	if !eventually(t, "las columnas, el enlace y la vista del proyecto "+id, func() bool {
		var err error
		if p, err = c.chooseProject(t.Context(), []string{id}, repoID, c.repo.Name); err != nil {
			t.Fatal(err)
		}
		field, _ := p.statusField()
		got = got[:0]
		for _, o := range field.Options {
			got = append(got, Column{o.Name, string(o.Color)})
		}
		return slices.Equal(got, want) && p.linkedTo(repoID) && p.hasView("Kanban")
	}) {
		t.Errorf("proyecto %d: columnas %v (quiere %v), enlazado %v, vista Kanban %v",
			p.Number, got, want, p.linkedTo(repoID), p.hasView("Kanban"))
	}
	return p
}

// e2eDeletedItem quita la tarjeta item del tablero b y apunta qué da SetColumn con ella: con board,
// un NOT_FOUND es *BoardGoneError y factory rehace el tablero sin necesidad.
func e2eDeletedItem(t *testing.T, c *client, b Board, item string) {
	t.Helper()
	var m struct {
		DeleteProjectV2Item struct{ DeletedItemID string } `graphql:"deleteProjectV2Item(input: $input)"`
	}
	if err := c.mutate(t.Context(), true, &m, githubv4.DeleteProjectV2ItemInput{ProjectID: b.ProjectID, ItemID: item}); err != nil {
		t.Fatal(err)
	}
	err := c.SetColumn(t.Context(), b, item, "Hecho")
	t.Logf("SetColumn de un item borrado: %s (%v)", class(err), err)
}
