package github

import (
	"maps"
	"slices"
	"testing"
)

func TestEnsureBoard(t *testing.T) {
	// "hecho" ya estaba con otras mayúsculas y "Vieja" sobra pero tiene tarjetas.
	c, run := newTestClient(t, ok(`{"columns":[{"color":"GRAY","count":0,"id":"a","name":"Backlog"},`+
		`{"color":"GREEN","count":1,"id":"b","name":"hecho"},{"color":"RED","count":2,"id":"c","name":"Vieja"}],`+
		`"id":"PVT_1","number":4,"title":"r","url":"https://x"}`))
	got, err := c.EnsureBoard(t.Context(), "r", "Kanban", []Column{{"Backlog", "GRAY"}, {"Hecho", "GREEN"}})
	want := map[string]string{"Backlog": "a", "Hecho": "b", "Vieja": "c"}
	if err != nil || got.Number != 4 || !maps.Equal(got.Columns, want) {
		t.Errorf("EnsureBoard = %+v, %v; quiere el 4 con %v", got, err, want)
	}
	wantArgs(t, run, kanbanArgs("ensure", "--title", "r", "--column", "Backlog:GRAY", "--column", "Hecho:GREEN",
		"--view", "Kanban", "--owner", "o"))
}

func TestEnsureBoardErrors(t *testing.T) {
	for name, tc := range map[string]struct {
		reply reply
		want  string
	}{
		"varios proyectos": {failed(2, "several projects are called 'r' and 0 of them are linked to o/r"), "tablero ambiguo"},
		"sin campo Status": {failed(3, "field not found in project #4: Status"), "tablero borrado"},
		"cupo":             {failed(6, "API rate limit exceeded"), "cupo"},
	} {
		t.Run(name, func(t *testing.T) {
			c, _ := newTestClient(t, tc.reply)
			if _, err := c.EnsureBoard(t.Context(), "r", "Kanban", []Column{{"Backlog", "GRAY"}}); class(err) != tc.want {
				t.Errorf("err = %v, quiere %s", err, tc.want)
			}
		})
	}
}

func testBoard() Board {
	return Board{Number: 4, Columns: map[string]string{"Backlog": "a", "Hecho": "b"}}
}

func TestCards(t *testing.T) {
	c, run := newTestClient(t, ok(`[`+
		`{"column":"hecho","issue_status":"Todo","item_id":"i1","number":1,"state":"closed","title":"a"},`+
		`{"number":2,"title":"b","state":"open","column":null,"issue_status":null,"item_id":"i2"},`+
		`{"number":3,"title":"c","state":"open","column":"Otra","issue_status":null,"item_id":"i3"}]`))
	got, err := c.Cards(t.Context(), testBoard())
	want := []Card{
		{ItemID: "i1", Issue: 1, Column: "Hecho", IssueStatus: "Todo", Closed: true},
		{ItemID: "i2", Issue: 2},
		{ItemID: "i3", Issue: 3, Column: "Otra"},
	}
	if err != nil || !slices.Equal(got, want) {
		t.Errorf("Cards = %+v, %v; quiere %+v", got, err, want)
	}
	wantArgs(t, run, kanbanArgs("items", "--state", "all", "--project", "4", "--owner", "o"))

	c, _ = newTestClient(t, failed(3, "project not found: 4 (owner o)"))
	if _, err := c.Cards(t.Context(), testBoard()); class(err) != "tablero borrado" {
		t.Errorf("err = %v, quiere tablero borrado", err)
	}
}

func TestMove(t *testing.T) {
	c, run := newTestClient(t, ok(`{"column":"Hecho","item_id":"i1","number":12}`))
	item, err := c.Move(t.Context(), testBoard(), 12, "Hecho")
	if err != nil || item != "i1" {
		t.Errorf("Move = %q, %v", item, err)
	}
	wantArgs(t, run, kanbanArgs("move", "12", "--column", "Hecho", "--project", "4", "--owner", "o"))
}

func TestMoveErrors(t *testing.T) {
	// Una columna que no es del tablero no llega a GitHub.
	c, run := newTestClient(t)
	if _, err := c.Move(t.Context(), testBoard(), 12, "Nada"); class(err) != "permanente 422" {
		t.Errorf("err = %v, quiere permanente", err)
	}
	wantArgs(t, run)

	for msg, want := range map[string]string{
		"column not found: Hecho (columns of 'Status': Backlog)": "tablero borrado",
		"issue not found: #12 in o/r":                            "permanente 404",
	} {
		c, _ := newTestClient(t, failed(3, msg))
		if item, err := c.Move(t.Context(), testBoard(), 12, "Hecho"); item != "" || class(err) != want {
			t.Errorf("Move = %q, %v; quiere %s", item, err, want)
		}
	}
}
