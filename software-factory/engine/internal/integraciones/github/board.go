package github

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
)

func (c *client) EnsureBoard(ctx context.Context, title, view string, columns []Column) (Board, error) {
	args := []string{"ensure", "--title", title}
	for _, col := range columns {
		args = append(args, "--column", col.Name+":"+col.Color)
	}
	var out struct {
		Number  int `json:"number"`
		Columns []struct {
			Name string `json:"name"`
			ID   string `json:"id"`
		} `json:"columns"`
	}
	if err := c.kanban(ctx, &out, append(args, "--view", view)...); err != nil {
		return Board{}, fmt.Errorf("preparar el tablero: %w", err)
	}
	wanted := make(map[string]string, len(columns))
	for _, col := range columns {
		wanted[strings.ToLower(col.Name)] = col.Name
	}
	ids := make(map[string]string, len(out.Columns))
	for _, col := range out.Columns {
		// ensure conserva el nombre de una columna que ya estaba con otras mayúsculas.
		name, ok := wanted[strings.ToLower(col.Name)]
		if !ok {
			name = col.Name
		}
		ids[name] = col.ID
	}
	return Board{Number: out.Number, Columns: ids}, nil
}

func (c *client) Cards(ctx context.Context, b Board) ([]Card, error) {
	// Una tarjeta sin columna o sin issue status llega con null, que deja la cadena vacía.
	var out []struct {
		ItemID      string `json:"item_id"`
		Number      int    `json:"number"`
		State       string `json:"state"`
		Column      string `json:"column"`
		IssueStatus string `json:"issue_status"`
	}
	if err := c.kanban(ctx, &out, "items", "--state", "all", "--project", strconv.Itoa(b.Number)); err != nil {
		return nil, fmt.Errorf("leer las tarjetas del tablero %d: %w", b.Number, err)
	}
	cards := make([]Card, 0, len(out))
	for _, item := range out {
		cards = append(cards, Card{
			ItemID:      item.ItemID,
			Issue:       item.Number,
			Column:      columnName(b, item.Column),
			IssueStatus: item.IssueStatus,
			Closed:      item.State == "closed",
		})
	}
	return cards, nil
}

// columnName da el nombre con el que b conoce la columna name de GitHub, que puede diferir en
// mayúsculas.
func columnName(b Board, name string) string {
	if _, ok := b.Columns[name]; ok {
		return name
	}
	for known := range b.Columns {
		if strings.EqualFold(known, name) {
			return known
		}
	}
	return name
}

func (c *client) Move(ctx context.Context, b Board, n int, column string) (string, error) {
	if _, ok := b.Columns[column]; !ok {
		// Las columnas salen del Brain y al preparar el tablero se crean todas: una que falta es un
		// error de programación, y como *BoardGoneError se rehacería el tablero para siempre.
		err := &PermanentError{Status: http.StatusUnprocessableEntity, Msg: "el tablero no tiene la columna " + column}
		return "", fmt.Errorf("mover el issue %d a la columna %s: %w", n, column, err)
	}
	var out struct {
		ItemID string `json:"item_id"`
	}
	err := c.kanban(ctx, &out, "move", strconv.Itoa(n), "--column", column, "--project", strconv.Itoa(b.Number))
	if err != nil {
		return "", fmt.Errorf("mover el issue %d a la columna %s: %w", n, column, err)
	}
	return out.ItemID, nil
}
