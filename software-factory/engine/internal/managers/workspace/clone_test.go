package workspace

import (
	"errors"
	"fmt"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
)

func TestClassifyClone(t *testing.T) {
	remote := &git.RemoteError{Cmd: "git fetch", Err: errors.New("unable to access")}
	for _, tc := range []struct {
		name     string
		err      error
		stopping bool
		want     cloneClass
	}{
		{"sin error", nil, false, cloneReady},
		{"sin error y con la parada", nil, true, cloneReady},
		{"con la parada", remote, true, cloneStopped},
		{"--run-once que tendría que esperar", fmt.Errorf("%w: preparar el clon: %w", infra.ErrWouldWait, remote), false, cloneStopped},
		{"fatal", &fatalError{errors.New("de otro repositorio")}, false, cloneFatal},
		{"sin clase", errors.New("git status: exit status 128"), false, cloneBroken},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := classifyClone(tc.err, tc.stopping); got != tc.want {
				t.Errorf("classifyClone = %d, se esperaba %d", got, tc.want)
			}
		})
	}
}
