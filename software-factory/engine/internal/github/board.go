package github

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/shurcooL/githubv4"
)

// Board es el tablero (Project v2) de la factoría: el número con el que se lee y los ids con los
// que se escribe. Options va del nombre de cada columna al id de su opción en el campo Status.
type Board struct {
	ProjectID, StatusFieldID string
	Options                  map[string]string
	Number                   int
}

// Card es la tarjeta de un issue del repositorio en el tablero. Column es "" si la tarjeta no
// tiene columna, e IssueStatus es "" si el issue no tiene issue status.
type Card struct {
	ItemID      string
	Issue       int
	Column      string
	IssueStatus string
	Closed      bool
}

func (c *client) Cards(ctx context.Context, b Board) ([]Card, error) {
	items, err := c.boardItems(ctx, b.Number, b.StatusFieldID)
	if err != nil {
		return nil, fmt.Errorf("leer las tarjetas del tablero %d: %w", b.Number, err)
	}
	var cards []Card
	for _, item := range items {
		// Un item que no es un issue (pull request, borrador) llega sin repositorio.
		issue := item.Content.Issue
		if !strings.EqualFold(issue.Repository.NameWithOwner, c.repo.String()) {
			continue
		}
		cards = append(cards, Card{
			ItemID:      item.ID,
			Issue:       issue.Number,
			Column:      item.FieldValueByName.ProjectV2ItemFieldSingleSelectValue.Name,
			IssueStatus: issue.Status.Name,
			Closed:      issue.State == githubv4.IssueStateClosed,
		})
	}
	return cards, nil
}

// boardItem es un item del tablero tal como lo lee la consulta de tarjetas de bajo coste
// (arquitectura §3.10): de cualquier repositorio, y también los que no son issues.
type boardItem struct {
	ID               string
	FieldValueByName struct {
		ProjectV2ItemFieldSingleSelectValue struct{ Name, OptionID string } `graphql:"... on ProjectV2ItemFieldSingleSelectValue"`
	} `graphql:"fieldValueByName(name: \"Status\")"`
	Content struct {
		Issue struct {
			Number     int
			State      githubv4.IssueState
			Status     struct{ Name string }
			Repository struct{ NameWithOwner string }
		} `graphql:"... on Issue"`
	}
}

// boardItems devuelve todos los items del tablero number, con una consulta por cada 100. Si su
// campo Status ya no es statusFieldID, *BoardGoneError.
func (c *client) boardItems(ctx context.Context, number int, statusFieldID string) ([]boardItem, error) {
	n, err := graphQLInt(number)
	if err != nil {
		return nil, err
	}
	vars := map[string]any{
		"owner":  githubv4.String(c.repo.Owner),
		"number": n,
		"cursor": (*githubv4.String)(nil),
	}
	var items []boardItem
	for {
		// field(name: "Status") está para que un campo Status borrado dé NOT_FOUND: fieldValueByName
		// con un campo que no existe da null sin error.
		var q struct {
			RepositoryOwner struct {
				ProjectV2Owner struct {
					ProjectV2 struct {
						Field struct {
							ProjectV2SingleSelectField struct{ ID string } `graphql:"... on ProjectV2SingleSelectField"`
						} `graphql:"field(name: \"Status\")"`
						Items struct {
							PageInfo pageInfo
							Nodes    []boardItem
						} `graphql:"items(first: 100, after: $cursor)"`
					} `graphql:"projectV2(number: $number)"`
				} `graphql:"... on ProjectV2Owner"`
			} `graphql:"repositoryOwner(login: $owner)"`
		}
		if err := c.query(ctx, true, &q, vars); err != nil {
			return nil, err
		}
		project := q.RepositoryOwner.ProjectV2Owner.ProjectV2
		// Un id distinto es un campo Status vuelto a crear, o que ya no es de selección única: las
		// escrituras con StatusFieldID fallarían.
		if project.Field.ProjectV2SingleSelectField.ID != statusFieldID {
			return nil, &BoardGoneError{Msg: "campo Status"}
		}
		items = append(items, project.Items.Nodes...)
		if !project.Items.PageInfo.HasNextPage {
			return items, nil
		}
		vars["cursor"] = new(project.Items.PageInfo.EndCursor)
	}
}

func (c *client) AddCard(ctx context.Context, b Board, issueNodeID string) (string, error) {
	var m struct {
		AddProjectV2ItemByID struct {
			Item struct{ ID string }
		} `graphql:"addProjectV2ItemById(input: $input)"`
	}
	input := githubv4.AddProjectV2ItemByIdInput{ProjectID: b.ProjectID, ContentID: issueNodeID}
	if err := c.mutate(ctx, true, &m, input); err != nil {
		return "", fmt.Errorf("añadir el issue %s al tablero %d: %w", issueNodeID, b.Number, err)
	}
	return m.AddProjectV2ItemByID.Item.ID, nil
}

func (c *client) SetColumn(ctx context.Context, b Board, itemID, column string) error {
	option, ok := b.Options[column]
	if !ok {
		// Las columnas salen del Brain y al preparar el tablero se crean todas: una que falta es un
		// error de programación, y como *BoardGoneError factory rehará el tablero para siempre.
		err := &PermanentError{Status: http.StatusUnprocessableEntity, Msg: "el tablero no tiene la columna " + column}
		return fmt.Errorf("mover la tarjeta %s a la columna %s: %w", itemID, column, err)
	}
	// Sin la etiqueta, shurcooL/graphql escribiría projectV2item.
	var m struct {
		UpdateProjectV2ItemFieldValue struct {
			ProjectV2Item struct{ ID string } `graphql:"projectV2Item"`
		} `graphql:"updateProjectV2ItemFieldValue(input: $input)"`
	}
	input := githubv4.UpdateProjectV2ItemFieldValueInput{
		ProjectID: b.ProjectID,
		ItemID:    itemID,
		FieldID:   b.StatusFieldID,
		Value:     githubv4.ProjectV2FieldValue{SingleSelectOptionID: new(githubv4.String(option))},
	}
	if err := c.mutate(ctx, true, &m, input); err != nil {
		return fmt.Errorf("mover la tarjeta %s a la columna %s: %w", itemID, column, err)
	}
	return nil
}
