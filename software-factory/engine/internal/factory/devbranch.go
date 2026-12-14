package factory

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// mergeResolved es el resultado de fusionar que dice que ha terminado el merge.
const mergeResolved = "resuelto"

// bringDevBranch trae la rama de desarrollo a la del issue con git-manager y la sube. Con
// conflictos, el merge se queda a medias en el worktree y lo intenta resolver fusionar (mergeDev).
// stop dice que la vuelta acaba: el conflicto sigue sin resolver y el issue ha pasado a Humano con
// la ronda conflictos.
func (f *factory) bringDevBranch(ctx context.Context, t *turnCtx) (stop bool, err error) {
	err = f.updateIssue(ctx, t)
	if conflict, ok := errors.AsType[*workspace.ConflictError](err); ok {
		return f.mergeDev(ctx, t, conflict.Files)
	}
	return false, pushFailure(err)
}

// updateIssue trae la rama de desarrollo a la del issue (workspace.Update). Si falla sin conflictos,
// como con un hook del clon que rehúsa el commit del merge, git-manager deja el merge a medias: se
// cancela. Con conflictos (*workspace.ConflictError) se queda a medias para quien los resuelva.
func (f *factory) updateIssue(ctx context.Context, t *turnCtx) error {
	_, err := f.ws.Update(ctx, t.issue.Number)
	if err != nil && !errors.As(err, new(*workspace.ConflictError)) {
		f.abortLeftMerge(ctx, t)
	}
	return err
}

// pushFailure es err, con el motivo «push rechazado» si es que alguien ha subido antes a la rama del
// issue.
func pushFailure(err error) error {
	if errors.Is(err, workspace.ErrOriginMoved) {
		return fmt.Errorf("%w: %w", &infra.Failure{Reason: "push rechazado"}, err)
	}
	return err
}

// mergeDev lanza fusionar sobre el merge a medias, con conflictos en files, y lo cierra o lo cancela
// (closeMerge). Salga como salga, el worktree no se queda con el merge a medias.
func (f *factory) mergeDev(ctx context.Context, t *turnCtx, files []string) (stop bool, err error) {
	defer f.abortLeftMerge(ctx, t)
	dev := "refs/remotes/origin/" + f.cfg.DevBranch
	if t.devSHA, err = f.ws.RevParse(ctx, dev); err != nil {
		return false, fmt.Errorf("leer %s: %w", dev, err)
	}
	in, err := f.devInput(ctx, t)
	if err != nil {
		return false, err
	}
	s, err := f.runAgent(ctx, t, agent.Merge, agent.Input{Dev: in})
	if err != nil {
		return false, err
	}
	return f.closeMerge(ctx, t, files, s)
}

// abortLeftMerge deshace el merge que siga a medias tras un error de mergeDev o de updateIssue. Con la parada
// no hace nada: es cosa de abandon. Si no se puede, se apunta: la vuelta siguiente limpia el
// worktree.
func (f *factory) abortLeftMerge(ctx context.Context, t *turnCtx) {
	if ctx.Err() != nil {
		return
	}
	n := t.issue.Number
	wt, err := f.ws.Worktree(ctx, n)
	var merging bool
	if err == nil {
		merging, err = wt.MergeInProgress(ctx)
	}
	if err == nil && merging {
		err = f.ws.Abort(ctx, n)
	}
	if err != nil {
		t.log.Warn("no se ha podido cancelar el merge a medias", "err", err)
	}
}

// closeMerge mira lo que ha hecho la sesión s de fusionar, que solo podía editar ficheros, escribe
// su línea y cierra o cancela el merge de files.
//
//   - Con commits o sin el merge a medias, la sesión se descarta entera: historia reescrita.
//   - Si la sesión ha fallado o se ha quedado sin cuota, el merge se cancela, notas.md se sube y la
//     vuelta acaba con ello, sin informe.
//   - Si fusionar dice que está resuelto, solo ha cambiado lo que podía y git-manager no ve bloques
//     de conflicto, el merge se cierra y se sube.
//   - Si no, se cancela y, tras el informe de Fusionando, se abre la ronda conflictos (stop).
func (f *factory) closeMerge(ctx context.Context, t *turnCtx, files []string, s sessionOutcome) (stop bool, err error) {
	n := t.issue.Number
	check, err := f.checkMerge(ctx, t, s.before)
	if err != nil {
		if ctx.Err() == nil {
			writeSessionLine(t, s, landCheck{})
		}
		return false, err
	}
	writeSessionLine(t, s, check)
	if fail := landFailure(check, nil); fail != nil {
		if err := f.ws.Discard(ctx, n, s.before); err != nil {
			return false, fmt.Errorf("descartar la sesión: %w", err)
		}
		return false, fail
	}
	if failed := s.err(); failed != nil {
		if _, err := f.cancelMerge(ctx, t, s.before, files, true); err != nil {
			return false, err
		}
		return false, failed
	}
	var r agent.MergeResult
	if err := json.Unmarshal(s.result, &r); err != nil {
		return false, fmt.Errorf("leer la salida de fusionar: %w", err)
	}
	resolved, pushed, reason, err := f.concludeMerge(ctx, t, s.before, files, r)
	if err != nil {
		return false, err
	}
	commits, err := f.mergeCommits(ctx, t, s.before, pushed, resolved)
	if err != nil {
		return false, err
	}
	report := f.texts.MergeReport(comment.MergeReportData{
		Report: r.Report, Resolved: resolved, Files: files, Reason: reason, Commits: commentCommits(commits),
	})
	if err := f.issues.Publish(ctx, n, report); err != nil {
		return false, err
	}
	if resolved {
		return false, nil
	}
	return true, f.askConflict(ctx, t, pushed)
}

// concludeMerge cierra el merge si r dice que está resuelto, fusionar solo ha cambiado lo que podía
// y git-manager no ve bloques de conflicto. Si no, lo cancela. Devuelve si lo ha cerrado, el HEAD de
// la rama del issue ya subido y, sin cerrarlo, por qué.
func (f *factory) concludeMerge(ctx context.Context, t *turnCtx, before string, files []string, r agent.MergeResult) (resolved bool, pushed, reason string, err error) {
	n := t.issue.Number
	reason = r.Reason
	keepNotes := true
	if r.Result == mergeResolved {
		changed, err := f.ws.MergeChanges(ctx, n, t.devSHA)
		if err != nil {
			return false, "", "", err
		}
		if bad := forbidden(agent.Merge, t.folder, changed); len(bad) > 0 {
			// Se tira todo, también notas.md, que cuenta una solución que no vale.
			keepNotes, t.blocks = false, files
			reason = "ficheros prohibidos: " + strings.Join(bad, ", ")
		} else {
			updated, err := f.ws.Continue(ctx, n)
			conflict, blocked := errors.AsType[*workspace.ConflictError](err)
			switch {
			case blocked:
				t.blocks = conflict.Files
				reason = "quedan bloques de conflicto en " + strings.Join(conflict.Files, ", ")
			case err != nil:
				return false, "", "", pushFailure(err)
			default:
				return true, updated.SHA, reason, nil
			}
		}
		t.log.Warn("fusionar dice que lo ha resuelto y el merge no se puede cerrar", "motivo", reason)
	}
	pushed, err = f.cancelMerge(ctx, t, before, files, keepNotes)
	return false, pushed, reason, err
}

// checkMerge mira que fusionar haya dejado el worktree como lo recibió: en la rama del issue, en
// before y con el merge de t.devSHA a medias.
func (f *factory) checkMerge(ctx context.Context, t *turnCtx, before string) (landCheck, error) {
	var c landCheck
	wt, onBranch, inProgress, err := f.worktreeState(ctx, t)
	if err != nil {
		return c, err
	}
	merging, err := wt.MergeInProgress(ctx)
	if err != nil {
		return c, fmt.Errorf("mirar si el merge sigue a medias: %w", err)
	}
	if !onBranch || inProgress != "" && !merging {
		t.log.Warn("el worktree ha quedado con un estado de git inválido", "en la rama del issue", onBranch, "a medias", inProgress)
		c.badGitState = true
		return c, nil
	}
	sha, err := wt.RevParse(ctx, "HEAD")
	if err != nil {
		return c, fmt.Errorf("leer el HEAD del worktree: %w", err)
	}
	c.hasCommits = sha != before
	if merging {
		merged, err := wt.RevParse(ctx, "MERGE_HEAD")
		if err != nil {
			return c, fmt.Errorf("leer MERGE_HEAD: %w", err)
		}
		merging = merged == t.devSHA
	}
	if c.rewritten = c.hasCommits || !merging; c.rewritten {
		t.log.Warn("fusionar ha hecho commits o ha cancelado el merge", "commits", c.hasCommits, "a medias", merging)
	}
	return c, nil
}

// cancelMerge deshace el merge a medias, con conflictos en files, y devuelve el HEAD subido de la
// rama del issue, que era before. Con keepNotes guarda antes en un commit lo que fusionar haya dejado
// en la carpeta del issue (notas.md) y lo sube. Lo demás que quede sin commit se tira.
func (f *factory) cancelMerge(ctx context.Context, t *turnCtx, before string, files []string, keepNotes bool) (string, error) {
	n := t.issue.Number
	if err := f.ws.Abort(ctx, n); err != nil {
		return "", fmt.Errorf("cancelar el merge: %w", err)
	}
	wt, err := f.ws.Worktree(ctx, n)
	if err != nil {
		return "", err
	}
	pushed := before
	if keepNotes {
		msg := "[" + phaseMerging + "] conflicto sin resolver: " + strings.Join(files, ", ")
		sha, err := wt.CommitDir(ctx, msg, t.folder)
		if err != nil {
			return "", fmt.Errorf("guardar las notas de fusionar: %w", err)
		}
		if sha != "" {
			if err := f.push(ctx, t, before); err != nil {
				return "", err
			}
			pushed = sha
		}
	}
	if err := wt.Clean(ctx); err != nil {
		return "", fmt.Errorf("limpiar el worktree tras cancelar el merge: %w", err)
	}
	return pushed, nil
}

// mergeCommits son los commits que enseña el informe de Fusionando, subidos desde before hasta
// pushed: el del merge si se ha cerrado (resolved), sin los que llegan con la rama de desarrollo, y
// si no el de las notas.
func (f *factory) mergeCommits(ctx context.Context, t *turnCtx, before, pushed string, resolved bool) ([]workspace.Commit, error) {
	wt, err := f.ws.Worktree(ctx, t.issue.Number)
	if err != nil {
		return nil, err
	}
	rng := before + ".." + pushed
	if resolved {
		rng = pushed + "^!"
	}
	commits, err := wt.Log(ctx, rng)
	if err != nil {
		return nil, fmt.Errorf("leer los commits de Fusionando: %w", err)
	}
	return commits, nil
}

// devInput es el campo desarrollo de la entrada de fusionar: el commit de la rama de desarrollo que
// se trae y los issues M de los commits feat(#M) que trae, del más antiguo al más nuevo, solo si su
// autor tiene permiso de escritura: el texto de los demás no puede llegar al agente. Un M que
// GitHub no da (borrado, o un número que no es un issue) se salta: no es algo del issue de la
// vuelta.
func (f *factory) devInput(ctx context.Context, t *turnCtx) (*agent.DevInput, error) {
	wt, err := f.ws.Worktree(ctx, t.issue.Number)
	if err != nil {
		return nil, err
	}
	// Con el merge a medias, HEAD es todavía la rama del issue.
	commits, err := wt.Log(ctx, "HEAD.."+t.devSHA)
	if err != nil {
		return nil, fmt.Errorf("leer los commits que trae la rama de desarrollo: %w", err)
	}
	in := &agent.DevInput{Commit: t.devSHA, Issues: []agent.Issue{}}
	seen := map[int]bool{}
	for i := len(commits) - 1; i >= 0; i-- {
		m := featIssue(commits[i].Subject)
		if m == 0 || seen[m] {
			continue
		}
		seen[m] = true
		issue, found, err := f.issues.Issue(ctx, m)
		if err != nil {
			return nil, err
		}
		if !found {
			t.log.Warn("no se puede leer el issue de un commit de la rama de desarrollo", "commit", commits[i].SHA, "issue", m)
			continue
		}
		ok, err := f.issues.CanWrite(ctx, t.perms, issue.Author)
		if err != nil {
			return nil, err
		}
		if ok {
			in.Issues = append(in.Issues, agent.Issue{Repo: f.cfg.Repo.String(), Number: m, Title: issue.Title, Body: issue.Body, URL: issue.URL})
		}
	}
	return in, nil
}

// featIssue es el issue M de subject, el asunto de un commit «feat(#M): ...», el que deja en la rama
// de desarrollo el cierre de un issue; 0 si no es de esa forma. El espacio tras los dos puntos es
// opcional: los commits de do-git-issue-close de la persona van sin él.
func featIssue(subject string) int {
	rest, ok := strings.CutPrefix(subject, "feat(#")
	if !ok {
		return 0
	}
	num, _, ok := strings.Cut(rest, "):")
	m, err := strconv.Atoi(num)
	if !ok || err != nil || m <= 0 {
		return 0
	}
	return m
}

// askConflict abre la ronda conflictos con la marca del HEAD head de la rama del issue, ya subido, y
// el commit de la rama de desarrollo que se quería traer, y mueve el issue a Humano. La ronda lista
// los ficheros de t.blocks; sin ellos, remite a notas.md.
func (f *factory) askConflict(ctx context.Context, t *turnCtx, head string) error {
	branch, err := f.ws.Branch(ctx, t.issue.Number)
	if err != nil {
		return err
	}
	round := f.texts.ConflictRound(comment.ConflictData{
		Marker:    comment.Marker{Kind: comment.RoundConflicts, Issue: t.issue.Number, SHA: head, DevSHA: t.devSHA},
		Person:    f.cfg.Person,
		DevBranch: f.cfg.DevBranch,
		Branch:    branch,
		Folder:    t.folder,
		Files:     t.blocks,
	})
	return f.openRound(ctx, t, round)
}
