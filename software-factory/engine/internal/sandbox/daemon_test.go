package sandbox

import (
	"errors"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// notFound es la salida de error real de sbx con un sandbox que no existe: un fallo que no es del
// daemon.
const notFound = "error: sandbox 'x' not found\n"

// testdata/sbx-daemon-restart.stderr no es una salida capturada: para verla habría que actualizar
// sbx. Está reconstruida con los dos textos que lleva el binario de sbx 0.55: «Docker Sandboxes
// has been updated and needs to restart; all running sandboxes will be stopped», la pregunta, y
// «daemon restart declined by user» con el sufijo «%w; run sbx daemon restart», que es lo que
// queda con --no-input, que no deja contestar.
func TestNeedsRestart(t *testing.T) {
	for _, c := range []struct {
		name, out string
		want      bool
	}{
		{"vacío", "", false},
		{"otro fallo", notFound, false},
		{"reinicio", string(readTestdata(t, "sbx-daemon-restart.stderr")), true},
		{"solo la orden", "Please run SBX Daemon Restart\n", true},
		{"solo needs to restart", "the daemon Needs To Restart\n", true},
	} {
		if got := needsRestart([]byte(c.out)); got != c.want {
			t.Errorf("needsRestart(%s) = %v, quiere %v", c.name, got, c.want)
		}
	}
}

func TestDaemonNeedsRestart(t *testing.T) {
	for _, c := range []struct {
		name, stdout, stderr string
		fails                bool // sbx sale con 1, stdout y stderr
		want                 bool
		unavailable          bool
	}{
		{name: "bien"},
		{name: "reinicio", stderr: string(readTestdata(t, "sbx-daemon-restart.stderr")), fails: true, want: true},
		{name: "reinicio en stdout", stdout: string(readTestdata(t, "sbx-daemon-restart.stderr")), stderr: notFound, fails: true, want: true},
		{name: "otro fallo", stderr: notFound, fails: true, unavailable: true},
		{name: "fallo sin salida", fails: true, unavailable: true},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := newFakeBins(t)
			if c.fails {
				f.fail(t, "sbx", c.stderr)
			}
			if c.stdout != "" {
				f.write(t, "sbx.stdout", c.stdout)
			}
			got, err := fakeSandboxes().DaemonNeedsRestart(t.Context())
			if c.unavailable != errors.Is(err, ErrUnavailable) || (!c.unavailable && err != nil) {
				t.Errorf("error %v, quiere ErrUnavailable %v", err, c.unavailable)
			}
			if got != c.want {
				t.Errorf("DaemonNeedsRestart = %v, quiere %v", got, c.want)
			}
			if diff := cmp.Diff([]string{"sbx --no-input ls --json"}, f.calls(t)); diff != "" {
				t.Errorf("órdenes (-quiere +hay):\n%s", diff)
			}
		})
	}
}

// RestartDaemon solo se prueba con el sbx falso: el reinicio de verdad para todos los sandboxes de
// la máquina.
func TestRestartDaemon(t *testing.T) {
	f := newFakeBins(t)
	if err := fakeSandboxes().RestartDaemon(t.Context()); err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]string{"sbx --no-input daemon restart"}, f.calls(t)); diff != "" {
		t.Errorf("órdenes (-quiere +hay):\n%s", diff)
	}

	f.fail(t, "sbx", "error: no se puede reiniciar\n")
	if err := fakeSandboxes().RestartDaemon(t.Context()); !errors.Is(err, ErrUnavailable) {
		t.Errorf("RestartDaemon con sbx fallando: %v, quiere ErrUnavailable", err)
	}
}
