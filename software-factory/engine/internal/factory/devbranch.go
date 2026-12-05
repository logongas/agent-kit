package factory

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
)

// mergeResolved es el resultado de fusionar que dice que ha terminado el merge (especificación §4.6).
const mergeResolved = "resuelto"

// bringDevBranch trae la rama de desarrollo a issue-N (especificación §6.2, paso 8): nada si ya está
// dentro; si se fusiona sin conflictos, el merge se hace en el host; si no, lo intenta fusionar en
// el sandbox de la vuelta. before es entonces el HEAD que deja en el sandbox, ya subido, del que parte
// decidir-fase; "" si no lo ha preparado. stop dice que la vuelta acaba: fusionar no ha resuelto el
// conflicto y el issue ha pasado a Humano con la ronda conflictos.
func (f *factory) bringDevBranch(ctx context.Context, t *turnCtx) (before string, stop bool, err error) {
	inside, files, err := f.devConflicts(ctx, t)
	switch {
	case err != nil || inside:
		return "", false, err
	case len(files) == 0:
		return "", false, f.mergeOnHost(ctx, t)
	}
	return f.mergeInBox(ctx, t, files)
}

// devConflicts mira, en el clon ya traído, si origin/<rama> ya está dentro de origin/issue-N y, si no
// lo está, qué ficheros chocarían al traerla; ninguno si se fusiona limpia.
func (f *factory) devConflicts(ctx context.Context, t *turnCtx) (inside bool, files []string, err error) {
	dev, branch := "origin/"+f.cfg.DevBranch, "origin/"+issueBranch(t.issue.Number)
	if inside, err = f.repo.IsAncestor(ctx, dev, branch); err != nil {
		return false, nil, fmt.Errorf("mirar si %s está dentro de %s: %w", dev, branch, err)
	}
	if inside {
		return true, nil, nil
	}
	if files, err = f.repo.MergeConflicts(ctx, branch, dev); err != nil {
		return false, nil, fmt.Errorf("mirar si %s choca con %s: %w", dev, branch, err)
	}
	return false, files, nil
}

// mergeOnHost fusiona la rama de desarrollo en issue-N en el clon del Engine, con HEAD separado en
// origin/issue-N porque el clon no tiene ramas issue-N (arquitectura §3.9), lo sube y vuelve a la
// rama de desarrollo, donde se deja siempre el clon. Si GitHub rechaza el push, el merge se tira al
// volver y es el *failure de pushIssue: nada se fuerza, y la vuelta siguiente (o, al cerrar, el
// intento siguiente) lo intenta otra vez sobre lo que haya. Un merge que falla aunque MergeConflicts
// lo daba por limpio se deshace y es un error sin clase, un fallo de la vuelta (decisión 41).
func (f *factory) mergeOnHost(ctx context.Context, t *turnCtx) (err error) {
	branch := issueBranch(t.issue.Number)
	if err := f.repo.Detach(ctx, "origin/"+branch); err != nil {
		return fmt.Errorf("separar HEAD en origin/%s: %w", branch, err)
	}
	defer func() {
		if switchErr := f.repo.SwitchDev(ctx); switchErr != nil {
			err = joinCleanup(err, fmt.Errorf("volver a la rama de desarrollo: %w", switchErr))
		}
	}()
	msg := fmt.Sprintf("Merge branch '%s' into %s", f.cfg.DevBranch, branch)
	if err := f.repo.Merge(ctx, "origin/"+f.cfg.DevBranch, msg); err != nil {
		err = fmt.Errorf("fusionar origin/%s en %s: %w", f.cfg.DevBranch, branch, err)
		if f.repo.MergeInProgress() {
			if abortErr := f.repo.MergeAbort(ctx); abortErr != nil {
				err = errors.Join(err, fmt.Errorf("deshacer el merge: %w", abortErr))
			}
		}
		return err
	}
	sha, err := f.repo.RevParse(ctx, "HEAD")
	if err != nil {
		return fmt.Errorf("leer el merge de %s: %w", branch, err)
	}
	if err := f.pushIssue(ctx, t.issue.Number, sha); err != nil {
		return err
	}
	t.log.Info("rama de desarrollo fusionada en el host", "rama", branch, "commit", sha)
	// Si la respuesta del push se ha perdido, origin/issue-N del clon se ha quedado atrás, y de ahí
	// sale el sandbox (ADR-117).
	return f.fetchOrigin(ctx)
}

// mergeInBox prepara el sandbox de la vuelta, empieza en él el merge de la rama de desarrollo, que se
// queda a medias con los conflictos de files, y lanza fusionar (especificación §6.2, paso 8). Lo que
// deje se recoge siempre igual: un merge a medias se cancela, lo que quede sin commit va a un commit
// de restos y land trae y sube sus commits. Si la sesión ha fallado o se ha quedado sin cuota, la
// vuelta acaba con ello, sin informe. Si no, publica el informe de Fusionando y, si el conflicto
// sigue sin resolver según git, abre la ronda conflictos y para la vuelta (stop); si está resuelto,
// devuelve el HEAD subido, en el que queda el sandbox.
func (f *factory) mergeInBox(ctx context.Context, t *turnCtx, files []string) (pushed string, stop bool, err error) {
	dev := "origin/" + f.cfg.DevBranch
	if t.devSHA, err = f.repo.RevParse(ctx, dev); err != nil {
		return "", false, fmt.Errorf("leer %s: %w", dev, err)
	}
	before, err := f.prepareBox(ctx, t)
	if err != nil {
		return "", false, err
	}
	if err := f.infra(ctx, "empezar el merge en el sandbox", func(ctx context.Context) error {
		return f.boxErr(ctx, t.box, f.boxes.StartMerge(ctx, t.box, t.devSHA))
	}); err != nil {
		return "", false, err
	}
	in, err := f.devInput(ctx, t)
	if err != nil {
		return "", false, err
	}
	s, err := f.runAgent(ctx, t, agent.Merge, agent.Input{Dev: in})
	if err != nil {
		return "", false, err
	}
	pending, err := f.cancelMerge(ctx, t)
	if err != nil {
		return "", false, err
	}
	if err := f.commitLeftovers(ctx, t, phaseMerging, before, false); err != nil {
		return "", false, err
	}
	commits, err := f.land(ctx, t, agent.Merge, before, s)
	if err != nil {
		return "", false, err
	}
	if err := s.err(); err != nil {
		return "", false, err
	}
	var r agent.MergeResult
	if err := json.Unmarshal(s.result, &r); err != nil {
		return "", false, fmt.Errorf("leer la salida de fusionar: %w", err)
	}
	pushed = head(commits, before)
	// Manda git (especificación §4.6): un merge con bloques lo ha descartado land, así que lo subido
	// solo contiene devSHA si el merge se ha terminado sin ellos.
	resolved := !pending
	if resolved {
		if resolved, err = f.repo.IsAncestor(ctx, t.devSHA, pushed); err != nil {
			return "", false, fmt.Errorf("mirar si la rama de desarrollo está dentro de lo subido: %w", err)
		}
	}
	if (r.Result == mergeResolved) != resolved {
		t.log.Warn("fusionar dice otra cosa que git: vale lo que dice git", "fusionar", r.Result, "resuelto", resolved)
	}
	report := f.texts.MergeReport(comment.MergeReportData{
		Report: r.Report, Resolved: resolved, Files: files, Reason: mergeReason(r.Reason, pending, t.blocks), Commits: commentCommits(commits),
	})
	if err := f.publish(ctx, t.issue.Number, report); err != nil {
		return "", false, err
	}
	if resolved {
		return pushed, false, nil
	}
	return "", true, f.askConflict(ctx, t, pushed)
}

// mergeReason es el motivo del informe de Fusionando: el de fusionar, reason, salvo que git diga
// otra cosa; entonces el motivo es lo que ha visto git, porque el del agente es de un merge que cree
// resuelto.
func mergeReason(reason string, pending bool, blocks []string) string {
	switch {
	case pending:
		return "el merge se ha quedado a medias"
	case len(blocks) > 0:
		return "quedan bloques de conflicto en " + strings.Join(blocks, ", ")
	}
	return reason
}

// cancelMerge cancela el merge que fusionar haya dejado a medias en el sandbox, para que nunca se
// haga el commit de un merge sin resolver (arquitectura §3.11), y dice si lo había.
func (f *factory) cancelMerge(ctx context.Context, t *turnCtx) (bool, error) {
	var pending bool
	if err := f.infra(ctx, "mirar si queda el merge a medias en el sandbox", func(ctx context.Context) error {
		var err error
		pending, err = f.boxes.MergeInProgress(ctx, t.box)
		return f.boxErr(ctx, t.box, err)
	}); err != nil || !pending {
		return false, err
	}
	t.log.Warn("fusionar ha dejado el merge a medias: se cancela")
	return true, f.infra(ctx, "cancelar el merge del sandbox", func(ctx context.Context) error {
		return f.boxErr(ctx, t.box, f.boxes.AbortMerge(ctx, t.box))
	})
}

// devInput es el campo desarrollo de la entrada de fusionar (especificación §4.5): el commit de la
// rama de desarrollo que se trae y los issues M de los commits feat(#M) que trae, del más antiguo al
// más nuevo, solo si su autor tiene permiso de escritura: el texto de los demás no puede llegar al
// agente (especificación §2.2). Un M que GitHub no da (borrado, o un número que no es un issue) se
// salta: no es algo del issue de la vuelta.
func (f *factory) devInput(ctx context.Context, t *turnCtx) (*agent.DevInput, error) {
	commits, err := f.repo.Log(ctx, "origin/"+issueBranch(t.issue.Number)+".."+t.devSHA)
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
		issue, found, err := f.devIssue(ctx, m)
		if err != nil {
			return nil, err
		}
		if !found {
			t.log.Warn("no se puede leer el issue de un commit de la rama de desarrollo", "commit", commits[i].SHA, "issue", m)
			continue
		}
		ok, err := f.canWrite(ctx, t.perms, issue.Author)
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

// devIssue lee el issue m de un commit de la rama de desarrollo. found es false si GitHub dice que
// no lo puede dar (*github.PermanentError).
func (f *factory) devIssue(ctx context.Context, m int) (issue github.Issue, found bool, err error) {
	err = f.infra(ctx, fmt.Sprintf("leer el issue %d", m), func(ctx context.Context) error {
		var err error
		issue, err = f.gh.Issue(ctx, m)
		if errors.As(err, new(*github.PermanentError)) {
			return nil
		}
		found = err == nil
		return err
	})
	return issue, found, err
}

// askConflict abre la ronda conflictos con la marca del HEAD head de issue-N, ya subido, y el commit
// de la rama de desarrollo que se quería traer; mueve el issue a Humano y borra su sandbox
// (especificación §6.6). Si land ha descartado un merge con bloques de conflicto, la ronda lista esos
// ficheros; si no, remite a notas.md.
func (f *factory) askConflict(ctx context.Context, t *turnCtx, head string) error {
	round := f.texts.ConflictRound(comment.ConflictData{
		Marker:    comment.Marker{Kind: comment.RoundConflicts, Issue: t.issue.Number, SHA: head, DevSHA: t.devSHA},
		Person:    f.cfg.Person,
		DevBranch: f.cfg.DevBranch,
		Folder:    t.folder,
		Files:     t.blocks,
	})
	return f.openRound(ctx, t, round)
}
