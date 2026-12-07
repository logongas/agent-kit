package workspace

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// Contains dice si el commit sha, que viene de la marca de una ronda o de otra vuelta, está en la
// historia de head, un commit del clon ya traído. Un commit que el clon no tiene no lo está:
// IsAncestor daría error y no false (ADR-06 de agents_wiki/software-factory/managers/workspace/ADR.md).
func (m *Manager) Contains(ctx context.Context, head, sha string) (bool, error) {
	known, err := m.repo.HasCommit(ctx, sha)
	if err != nil {
		return false, fmt.Errorf("mirar si el clon tiene el commit %s de la ronda: %w", sha, err)
	}
	if !known {
		return false, nil
	}
	inside, err := m.repo.IsAncestor(ctx, sha, head)
	if err != nil {
		return false, fmt.Errorf("mirar si %s está en la historia de %s: %w", sha, head, err)
	}
	return inside, nil
}

// SessionCommits son los commits que ha hecho una sesión que empezó en before y ha dejado issue-N
// en sha, del más nuevo al más viejo: before..sha y, en fusionar, sin los de before..devSHA, que
// llegan con el merge de la rama de desarrollo y no son de la sesión. devSHA es "" en los demás
// agentes. El primero sigue siendo sha: sha desciende de before, así que si fuera alcanzable desde
// devSHA, before estaría dentro de devSHA, traer la rama de desarrollo no habría dado conflicto y
// fusionar no se habría lanzado.
func (m *Manager) SessionCommits(ctx context.Context, before, sha, devSHA string) ([]git.Commit, error) {
	commits, err := m.repo.Log(ctx, before+".."+sha)
	if err != nil {
		return nil, fmt.Errorf("leer los commits traídos del sandbox: %w", err)
	}
	if devSHA == "" {
		return commits, nil
	}
	fromDev, err := m.repo.Log(ctx, before+".."+devSHA)
	if err != nil {
		return nil, fmt.Errorf("leer los commits que trae la rama de desarrollo: %w", err)
	}
	dev := make(map[string]bool, len(fromDev))
	for _, c := range fromDev {
		dev[c.SHA] = true
	}
	return slices.DeleteFunc(commits, func(c git.Commit) bool { return dev[c.SHA] }), nil
}

// CheckMerge mira lo que ha traído fusionar, sha, con los ficheros files que cambia desde el HEAD
// de antes de la sesión. own son los de files que tampoco están como en devSHA, el commit de la
// rama de desarrollo que se trae (ownFiles): los que cambia la propia sesión. blocks son los de own
// con bloques de conflicto si devSHA ya está dentro de sha: el merge se ha hecho con ellos.
func (m *Manager) CheckMerge(ctx context.Context, devSHA, sha string, files []string) (own, blocks []string, err error) {
	if own, err = m.ownFiles(ctx, devSHA, sha, files); err != nil {
		return nil, nil, err
	}
	merged, err := m.repo.IsAncestor(ctx, devSHA, sha)
	if err != nil {
		return nil, nil, fmt.Errorf("mirar si fusionar ha traído la rama de desarrollo: %w", err)
	}
	if !merged || len(own) == 0 {
		return own, nil, nil
	}
	conflicts, err := m.conflictFiles(ctx, sha, own)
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
// do-software-factory-build. Un fichero con un conflicto sin resolver nunca está como en devSHA, y uno que llega tal
// cual de la rama de desarrollo puede llevar un bloque de conflicto a propósito (un ejemplo en la
// documentación).
func (m *Manager) ownFiles(ctx context.Context, devSHA, sha string, files []string) ([]string, error) {
	fromDev, err := m.repo.ChangedFiles(ctx, devSHA, sha)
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
func (m *Manager) conflictFiles(ctx context.Context, sha string, files []string) ([]comment.ConflictFile, error) {
	markers, err := m.repo.ConflictMarkers(ctx, sha, files)
	if err != nil {
		return nil, fmt.Errorf("buscar bloques de conflicto: %w", err)
	}
	var out []comment.ConflictFile
	for _, mk := range markers {
		// Cada uno es "fichero:línea".
		i := strings.LastIndex(mk, ":")
		line, err := strconv.Atoi(mk[i+1:])
		if err != nil {
			return nil, fmt.Errorf("leer el bloque de conflicto %q: %w", mk, err)
		}
		k := slices.IndexFunc(out, func(c comment.ConflictFile) bool { return c.Path == mk[:i] })
		if k < 0 {
			k = len(out)
			out = append(out, comment.ConflictFile{Path: mk[:i]})
		}
		out[k].Lines = append(out[k].Lines, line)
	}
	return out, nil
}

// Squash hace en la rama de desarrollo local el squash de origin/issue-N, «feat(#N): <title>», con
// los ficheros extra (ruta → contenido) en el commit, y devuelve su SHA. Sin nada que fusionar, un
// error que envuelve git.ErrEmptySquash.
func (m *Manager) Squash(ctx context.Context, n int, title string, extra map[string][]byte) (string, error) {
	msg := fmt.Sprintf("feat(#%d): %s", n, title)
	return m.repo.SquashCommit(ctx, "origin/"+IssueBranch(n), msg, extra)
}

// UndoSquash deja la rama de desarrollo local como origin/<rama>: deshace el squash sin subir.
func (m *Manager) UndoSquash(ctx context.Context) error {
	if err := m.repo.ResetHard(ctx, "origin/"+m.cfg.DevBranch); err != nil {
		return fmt.Errorf("deshacer el squash: %w", err)
	}
	return nil
}
