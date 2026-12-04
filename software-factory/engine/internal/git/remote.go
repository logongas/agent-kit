package git

import (
	"context"
	"fmt"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

func (r *repo) Push(ctx context.Context, rev, branch string) error {
	args := []string{"push", "origin", rev + ":refs/heads/" + branch}
	res, err := r.runGit(ctx, r.dir, args...)
	if err != nil {
		return pushError(command(args), branch, res, err)
	}
	return nil
}

// pushError separa los rechazos de un push por el texto de git (con LC_ALL=C), mirando stderr
// entero: el mensaje de un hook de GitHub puede pasar de las líneas que guarda proc.ExitError. Las
// líneas "remote:" llegan antes que la del rechazo.
func pushError(cmd, branch string, res proc.Result, err error) error {
	if !isExitError(err) {
		return cmdError(cmd, true, res, err)
	}
	var remote []string
	for line := range strings.Lines(string(res.Stderr)) {
		line = strings.TrimSpace(line)
		if msg, ok := strings.CutPrefix(line, "remote:"); ok {
			// git rellena con espacios el final de las líneas "remote:".
			if msg = strings.TrimSpace(msg); msg != "" {
				remote = append(remote, msg)
			}
			continue
		}
		// "! [rejected]        HEAD -> issue-3 (fetch first)": las refs no llevan espacios, así que
		// el motivo es lo que va entre los primeros paréntesis.
		_, reason, _ := strings.Cut(line, " (")
		reason = strings.TrimSuffix(reason, ")")
		switch {
		case strings.HasPrefix(line, "! [remote rejected] "):
			return &PushRefusedError{Branch: branch, Msg: strings.Join(append(remote, reason), "\n")}
		case strings.HasPrefix(line, "! [rejected] ") && (reason == "non-fast-forward" || reason == "fetch first"):
			return fmt.Errorf("%s: %w", cmd, ErrRejected)
		}
	}
	return cmdError(cmd, true, res, err)
}

func (r *repo) RemoteSHA(ctx context.Context, branch string) (string, error) {
	ref := "refs/heads/" + branch
	out, err := r.remote(ctx, "ls-remote", "origin", ref)
	if err != nil {
		return "", err
	}
	// El patrón de ls-remote casa con el final de la ref: refs/heads/x/refs/heads/<rama> también sale.
	for line := range strings.Lines(string(out)) {
		sha, name, _ := strings.Cut(strings.TrimSuffix(line, "\n"), "\t")
		if name == ref {
			return sha, nil
		}
	}
	return "", nil
}

func (r *repo) DeleteRemoteBranch(ctx context.Context, branch string) error {
	args := []string{"push", "origin", "--delete", "refs/heads/" + branch}
	res, err := r.runGit(ctx, r.dir, args...)
	if err == nil || isExitError(err) && strings.Contains(string(res.Stderr), "remote ref does not exist") {
		return nil
	}
	return cmdError(command(args), true, res, err)
}

func (r *repo) FetchSandbox(ctx context.Context, sandbox, branch string) (string, error) {
	// Con --refmap= vacío lo traído solo queda en FETCH_HEAD. Sin él, git actualizaría también
	// refs/remotes/sandbox-<n>/<rama> con el refspec del remoto, que lleva + (arquitectura decisión
	// 27), y un descarte en el sandbox obligaría a forzar esa ref.
	if _, err := r.remote(ctx, "fetch", "--refmap=", "sandbox-"+sandbox, "refs/heads/"+branch); err != nil {
		return "", err
	}
	return r.RevParse(ctx, "FETCH_HEAD")
}
