package github

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/shurcooL/githubv4"
)

// Column es una columna del tablero: una opción del campo Status. Color (GRAY, BLUE, GREEN,
// YELLOW, ORANGE, RED, PINK o PURPLE) es el que se le pone si hay que crearla: una que ya existe
// conserva el suyo.
type Column struct{ Name, Color string }

// kanbanView es la vista de tablero que EnsureBoard crea si el proyecto no tiene una con ese
// nombre. La API solo crea vistas de tablero agrupadas por Status (especificación §5).
const kanbanView = "Kanban"

// statusOption es una opción del campo Status tal como se lee y como se manda a
// updateProjectV2Field. Con el id, GitHub conserva la opción y sus tarjetas no pierden la columna;
// sin él (una opción nueva), la crea.
type statusOption struct {
	ID          string                                         `json:"id,omitempty"`
	Name        string                                         `json:"name"`
	Color       githubv4.ProjectV2SingleSelectFieldOptionColor `json:"color"`
	Description string                                         `json:"description"`
}

// statusField es el campo Status de un proyecto, con sus opciones en el orden de las columnas.
type statusField struct {
	ID, Name string
	Options  []statusOption
}

// project es lo que EnsureBoard lee de un proyecto. Las listas van sin paginar: un proyecto tiene
// como mucho 50 campos, y un tablero de la fábrica, pocos repositorios enlazados y pocas vistas.
type project struct {
	ID           string
	Number       int
	Repositories struct {
		Nodes []struct{ ID string }
	} `graphql:"repositories(first: 100)"`
	// Con fields y no con field(name: "Status"): un proyecto sin Status daría NOT_FOUND en toda la
	// consulta, también al leer a la vez otros proyectos para desempatar.
	Fields struct {
		Nodes []struct {
			ProjectV2SingleSelectField statusField `graphql:"... on ProjectV2SingleSelectField"`
		}
	} `graphql:"fields(first: 100)"`
	Views struct {
		Nodes []projectView
	} `graphql:"views(first: 100)"`
}

type projectView struct {
	Name   string
	Layout githubv4.ProjectV2ViewLayout
}

// UpdateProjectV2FieldInput es la entrada de updateProjectV2Field. La de githubv4 no deja mandar el
// id de las opciones, y sin él GitHub las crea de nuevo y las tarjetas pierden la columna. Se llama
// y se exporta igual que el tipo GraphQL, como SetIssueStatusInput.
type UpdateProjectV2FieldInput struct {
	FieldID             githubv4.ID    `json:"fieldId"`
	SingleSelectOptions []statusOption `json:"singleSelectOptions"`
}

// CreateProjectV2ViewInput es la entrada de createProjectV2View, que githubv4 no trae generada.
type CreateProjectV2ViewInput struct {
	ProjectID githubv4.ID                  `json:"projectId"`
	Name      githubv4.String              `json:"name"`
	Layout    githubv4.ProjectV2ViewLayout `json:"layout"`
}

func (c *client) EnsureBoard(ctx context.Context, columns []Column) (Board, error) {
	repoID, p, err := c.boardProject(ctx)
	if err != nil {
		return Board{}, fmt.Errorf("preparar el tablero: %w", err)
	}
	b, err := c.prepareBoard(ctx, p, repoID, columns)
	if err != nil {
		return Board{}, fmt.Errorf("preparar el tablero %d: %w", p.Number, err)
	}
	return b, nil
}

// boardProject devuelve el id del repositorio y el proyecto de la cuenta dueña que se llama como
// él. Si no hay ninguno, lo crea; si hay varios, se queda con el único enlazado al repositorio.
func (c *client) boardProject(ctx context.Context) (repoID string, p project, err error) {
	repoID, ownerID, ids, err := c.namedProjects(ctx)
	if err != nil {
		return "", project{}, err
	}
	if len(ids) == 0 {
		p, err = c.createProject(ctx, ownerID, c.repo.Name)
	} else {
		p, err = c.chooseProject(ctx, ids, repoID)
	}
	return repoID, p, err
}

// prepareBoard deja el proyecto p enlazado al repositorio repoID, con las columnas columns y la
// vista Kanban, y lo devuelve como Board. Las peticiones son del tablero (classify con board): si
// el proyecto o su campo Status desaparecen, o GitHub rechaza una escritura con un 404 o un 422,
// *BoardGoneError, porque no es culpa del issue (arquitectura, decisión 32).
func (c *client) prepareBoard(ctx context.Context, p project, repoID string, columns []Column) (Board, error) {
	field, ok := p.statusField()
	if !ok {
		return Board{}, &BoardGoneError{Msg: "campo Status"}
	}
	if !p.linkedTo(repoID) {
		var m struct {
			LinkProjectV2ToRepository struct{ ClientMutationID string } `graphql:"linkProjectV2ToRepository(input: $input)"`
		}
		input := githubv4.LinkProjectV2ToRepositoryInput{ProjectID: p.ID, RepositoryID: repoID}
		if err := c.mutate(ctx, true, &m, input); err != nil {
			return Board{}, fmt.Errorf("enlazarlo al repositorio: %w", err)
		}
	}
	options, err := c.ensureStatusOptions(ctx, p.Number, field, columns)
	if err != nil {
		return Board{}, fmt.Errorf("preparar sus columnas: %w", err)
	}
	if !p.hasKanbanView() {
		var m struct {
			CreateProjectV2View struct {
				ProjectV2View struct{ ID string } `graphql:"projectV2View"`
			} `graphql:"createProjectV2View(input: $input)"`
		}
		input := CreateProjectV2ViewInput{ProjectID: p.ID, Name: kanbanView, Layout: githubv4.ProjectV2ViewLayoutBoardLayout}
		if err := c.mutate(ctx, true, &m, input); err != nil {
			return Board{}, fmt.Errorf("crear la vista %s: %w", kanbanView, err)
		}
	}
	ids := make(map[string]string, len(options))
	for _, o := range options {
		ids[o.Name] = o.ID
	}
	return Board{ProjectID: p.ID, StatusFieldID: field.ID, Options: ids, Number: p.Number}, nil
}

// namedProjects devuelve el id del repositorio, el de su cuenta dueña y los de los proyectos de
// esa cuenta que se llaman como el repositorio. Recorre todos los proyectos: el filtro
// projectsV2(query:) es una búsqueda (casa trozos del título) y podría no ver aún un proyecto
// recién creado, y EnsureBoard crearía otro.
func (c *client) namedProjects(ctx context.Context) (repoID, ownerID string, ids []string, err error) {
	vars := map[string]any{
		"owner":  githubv4.String(c.repo.Owner),
		"name":   githubv4.String(c.repo.Name),
		"cursor": (*githubv4.String)(nil),
	}
	for {
		var q struct {
			Repository struct {
				ID    string
				Owner struct {
					ID             string
					ProjectV2Owner struct {
						ProjectsV2 struct {
							PageInfo pageInfo
							Nodes    []struct {
								ID     string
								Number int
								Title  string
							}
						} `graphql:"projectsV2(first: 100, after: $cursor)"`
					} `graphql:"... on ProjectV2Owner"`
				}
			} `graphql:"repository(owner: $owner, name: $name)"`
		}
		if err := c.query(ctx, false, &q, vars); err != nil {
			return "", "", nil, fmt.Errorf("buscar los proyectos de %s: %w", c.repo.Owner, err)
		}
		projects := q.Repository.Owner.ProjectV2Owner.ProjectsV2
		for _, p := range projects.Nodes {
			// GitHub no distingue mayúsculas en el nombre del repositorio, y la configuración puede
			// escribirlo de otra forma (ADR-78).
			if strings.EqualFold(p.Title, c.repo.Name) {
				ids = append(ids, p.ID)
			}
		}
		if !projects.PageInfo.HasNextPage {
			return q.Repository.ID, q.Repository.Owner.ID, ids, nil
		}
		vars["cursor"] = new(projects.PageInfo.EndCursor)
	}
}

// createProject crea en la cuenta ownerID el proyecto title, sin enlazar.
func (c *client) createProject(ctx context.Context, ownerID, title string) (project, error) {
	var m struct {
		CreateProjectV2 struct {
			ProjectV2 project `graphql:"projectV2"`
		} `graphql:"createProjectV2(input: $input)"`
	}
	// Sin repositoryId: si se perdiera la respuesta y se creara otro, los dos saldrían enlazados y
	// el tablero sería ambiguo para siempre. Enlazándolo aparte, el que se enlaza es el que se usa.
	input := githubv4.CreateProjectV2Input{OwnerID: ownerID, Title: githubv4.String(title)}
	if err := c.mutate(ctx, false, &m, input); err != nil {
		return project{}, fmt.Errorf("crear el proyecto %s: %w", title, err)
	}
	return m.CreateProjectV2.ProjectV2, nil
}

// chooseProject lee los proyectos ids y se queda con el tablero: el único que hay o, si hay
// varios, el único enlazado al repositorio repoID. Si no, ErrAmbiguousBoard.
func (c *client) chooseProject(ctx context.Context, ids []string, repoID string) (project, error) {
	var q struct {
		Nodes []struct {
			ProjectV2 project `graphql:"... on ProjectV2"`
		} `graphql:"nodes(ids: $ids)"`
	}
	nodeIDs := make([]githubv4.ID, len(ids))
	for i, id := range ids {
		nodeIDs[i] = id
	}
	if err := c.query(ctx, true, &q, map[string]any{"ids": nodeIDs}); err != nil {
		return project{}, fmt.Errorf("leer los proyectos que se llaman %s: %w", c.repo.Name, err)
	}
	// Un proyecto borrado después de buscarlo llega como null.
	var projects, linked []project
	for _, n := range q.Nodes {
		if n.ProjectV2.ID == "" {
			continue
		}
		projects = append(projects, n.ProjectV2)
		if n.ProjectV2.linkedTo(repoID) {
			linked = append(linked, n.ProjectV2)
		}
	}
	switch {
	case len(projects) == 0:
		return project{}, &BoardGoneError{Msg: "proyecto " + c.repo.Name}
	case len(projects) == 1:
		return projects[0], nil
	case len(linked) != 1:
		return project{}, fmt.Errorf("%d proyectos se llaman %s y %d están enlazados al repositorio: %w",
			len(projects), c.repo.Name, len(linked), ErrAmbiguousBoard)
	}
	return linked[0], nil
}

// ensureStatusOptions deja en el campo Status del tablero number las opciones de columns, y
// devuelve las que quedan, con sus ids. Solo escribe si algo cambia.
func (c *client) ensureStatusOptions(ctx context.Context, number int, field statusField, columns []Column) ([]statusOption, error) {
	surplus := surplusOptions(field.Options, columns)
	var inUse map[string]bool
	if len(surplus) > 0 {
		var err error
		if inUse, err = c.optionsInUse(ctx, number, field.ID); err != nil {
			return nil, err
		}
	}
	want := statusOptions(field.Options, columns, surplus, inUse)
	if slices.Equal(want, field.Options) {
		return want, nil
	}
	var m struct {
		UpdateProjectV2Field struct {
			ProjectV2Field struct {
				ProjectV2SingleSelectField statusField `graphql:"... on ProjectV2SingleSelectField"`
			} `graphql:"projectV2Field"`
		} `graphql:"updateProjectV2Field(input: $input)"`
	}
	if err := c.mutate(ctx, true, &m, UpdateProjectV2FieldInput{FieldID: field.ID, SingleSelectOptions: want}); err != nil {
		return nil, err
	}
	return m.UpdateProjectV2Field.ProjectV2Field.ProjectV2SingleSelectField.Options, nil
}

// statusOptions son las opciones que tiene que tener el campo Status: las columnas pedidas, en su
// orden, y detrás las que sobran (surplus, de surplusOptions) pero usa alguna tarjeta (inUse, por
// id), en el orden que tenían. Una columna que ya existe conserva su id, su color y su descripción;
// una nueva lleva el color pedido. Las que sobran y no usa ninguna tarjeta se borran (especificación
// §6.1, paso 7).
func statusOptions(current []statusOption, columns []Column, surplus []statusOption, inUse map[string]bool) []statusOption {
	want := make([]statusOption, 0, len(columns))
	for _, col := range columns {
		i := slices.IndexFunc(current, func(o statusOption) bool { return o.Name == col.Name })
		if i >= 0 {
			want = append(want, current[i])
			continue
		}
		want = append(want, statusOption{Name: col.Name, Color: githubv4.ProjectV2SingleSelectFieldOptionColor(col.Color)})
	}
	for _, o := range surplus {
		if inUse[o.ID] {
			want = append(want, o)
		}
	}
	return want
}

// surplusOptions son las opciones de current que no son ninguna de las columnas.
func surplusOptions(current []statusOption, columns []Column) []statusOption {
	var surplus []statusOption
	for _, o := range current {
		if !slices.ContainsFunc(columns, func(col Column) bool { return col.Name == o.Name }) {
			surplus = append(surplus, o)
		}
	}
	return surplus
}

// statusField devuelve el campo Status del proyecto, si lo tiene.
func (p *project) statusField() (statusField, bool) {
	for _, n := range p.Fields.Nodes {
		if f := n.ProjectV2SingleSelectField; f.Name == "Status" {
			return f, true
		}
	}
	return statusField{}, false
}

func (p *project) linkedTo(repoID string) bool {
	for _, r := range p.Repositories.Nodes {
		if r.ID == repoID {
			return true
		}
	}
	return false
}

func (p *project) hasKanbanView() bool {
	return slices.Contains(p.Views.Nodes, projectView{Name: kanbanView, Layout: githubv4.ProjectV2ViewLayoutBoardLayout})
}

// optionsInUse devuelve los ids de las opciones de Status que usa alguna tarjeta del tablero
// number, de este repositorio o de otro, o que no es un issue: updateProjectV2Field borra las
// opciones cuyo id no está en la lista, y una tarjeta con una opción borrada se queda sin columna.
func (c *client) optionsInUse(ctx context.Context, number int, statusFieldID string) (map[string]bool, error) {
	items, err := c.boardItems(ctx, number, statusFieldID)
	if err != nil {
		return nil, fmt.Errorf("leer qué columnas usan las tarjetas: %w", err)
	}
	inUse := map[string]bool{}
	for _, item := range items {
		if id := item.FieldValueByName.ProjectV2ItemFieldSingleSelectValue.OptionID; id != "" {
			inUse[id] = true
		}
	}
	return inUse, nil
}
