package sandbox

import (
	"context"
	"fmt"
	"strings"
)

// GitState es cómo está el clon de un sandbox.
type GitState struct {
	Branch     string // la rama sacada; "" con HEAD separado
	InProgress string // la operación a medias: "", "rebase" (también git am), "merge" o "cherry-pick" (también un revert o una secuencia de cherry-pick)
}

// Los guiones de git que se lanzan en la raíz del clon del sandbox. Los datos llegan siempre como
// argumentos ("$1"...), nunca dentro del texto. Ninguno fuerza nada (arquitectura principio 12):
// sin -f (tampoco el de test), --force*, + en un refspec, branch -D ni switch -C; por eso clean va
// con clean.requireForce=false.
const (
	// gitPrelude falla si no hay repositorio y define has, que dice si existe un fichero de estado
	// de git (MERGE_HEAD, rebase-merge…).
	gitPrelude = `set -e
git rev-parse --git-dir >/dev/null
has() { test -e "$(git rev-parse --git-path "$1")"; }
`
	setUpScript = `set -e
git config --global user.name factory
git config --global user.email factory@localhost
git fetch -q /run/sandbox/source "$1"
`
	headScript     = `git rev-parse HEAD`
	gitStateScript = gitPrelude + `branch=$(git symbolic-ref --short -q HEAD) || branch=
op=
if has rebase-merge || has rebase-apply; then op=rebase
elif has MERGE_HEAD; then op=merge
elif has CHERRY_PICK_HEAD || has REVERT_HEAD || has sequencer; then op=cherry-pick
fi
printf '%s\n%s\n' "$branch" "$op"
`
	commitLeftoversScript = `set -e
changes=$(git status --porcelain)
if test -n "$changes"; then git add -A; git commit -q --no-verify -m "$1"; fi
since=$(git rev-list --count "$3..HEAD")
if test -n "$2" && test "$since" = 0; then git commit -q --no-verify --allow-empty -m "$2"; fi
`
	// Un rebase-apply puede ser de un git am, que rebase --abort no cancela. merge --abort y
	// cherry-pick --abort fallan si se ha cambiado un fichero que el merge trajo sin conflicto; el
	// reset --hard que sigue quita MERGE_HEAD y CHERRY_PICK_HEAD, pero no la carpeta sequencer de
	// una secuencia de cherry-pick o revert, que no deja hacer switch: esa la olvida --quit.
	resetToScript = gitPrelude + `if has rebase-merge || has rebase-apply; then git rebase --abort || git am --abort; fi
if has MERGE_HEAD; then git merge --abort || true; fi
if has CHERRY_PICK_HEAD || has REVERT_HEAD || has sequencer; then git cherry-pick --abort || git cherry-pick --quit; fi
git reset -q --hard
git -c clean.requireForce=false clean -q -dx
if git show-ref --verify -q "refs/heads/$1"; then git switch -q "$1"; else git switch -q -c "$1" "$2"; fi
git reset -q --hard "$2" --
`
	// Un merge con conflicto sale con 1 y deja MERGE_HEAD: no es error. Sin MERGE_HEAD, sí.
	startMergeScript = gitPrelude + `git fetch -q /run/sandbox/source "$1"
git merge --no-ff --no-edit --no-verify "$1" || has MERGE_HEAD
`
	mergeInProgressScript = gitPrelude + `if has MERGE_HEAD; then echo merge; fi
`
	// merge --abort falla si se ha cambiado un fichero que el merge trajo sin conflicto: entonces
	// reset --hard, que tira esos cambios y MERGE_HEAD.
	abortMergeScript = gitPrelude + `if has MERGE_HEAD; then git merge --abort || git reset -q --hard; fi
`
)

func (s *sandboxes) Head(ctx context.Context, name string) (string, error) {
	out, err := s.gitScript(ctx, name, "leer HEAD", headScript)
	return strings.TrimSpace(string(out)), err
}

func (s *sandboxes) GitState(ctx context.Context, name string) (GitState, error) {
	out, err := s.gitScript(ctx, name, "leer el estado de git", gitStateScript)
	if err != nil {
		return GitState{}, err
	}
	branch, op, ok := strings.Cut(strings.TrimSuffix(string(out), "\n"), "\n")
	if !ok {
		return GitState{}, fmt.Errorf("estado de git del sandbox %s: %w: salida inesperada %q", name, ErrUnavailable, out)
	}
	return GitState{Branch: branch, InProgress: op}, nil
}

func (s *sandboxes) CommitLeftovers(ctx context.Context, name, msg, emptyMsg, since string) error {
	_, err := s.gitScript(ctx, name, "commit de los restos", commitLeftoversScript, msg, emptyMsg, since)
	return err
}

func (s *sandboxes) ResetTo(ctx context.Context, name, branch, sha string) error {
	_, err := s.gitScript(ctx, name, "dejar "+branch+" en "+sha, resetToScript, branch, sha)
	return err
}

func (s *sandboxes) StartMerge(ctx context.Context, name, devSHA string) error {
	_, err := s.gitScript(ctx, name, "empezar el merge de "+devSHA, startMergeScript, devSHA)
	return err
}

func (s *sandboxes) MergeInProgress(ctx context.Context, name string) (bool, error) {
	out, err := s.gitScript(ctx, name, "mirar si hay un merge a medias", mergeInProgressScript)
	return strings.TrimSpace(string(out)) == "merge", err
}

func (s *sandboxes) AbortMerge(ctx context.Context, name string) error {
	_, err := s.gitScript(ctx, name, "cancelar el merge", abortMergeScript)
	return err
}

// gitScript lanza script con args en la raíz del clon del sandbox name y devuelve su salida. op
// dice en el error qué se hacía.
func (s *sandboxes) gitScript(ctx context.Context, name, op, script string, args ...string) ([]byte, error) {
	out, err := s.exec(ctx, name, nil, append([]string{"-w", s.workspace, name, "sh", "-c", script, "sh"}, args...)...)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return out, nil
}
