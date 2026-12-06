package sandboxes_test

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// testBrain es un Brain con su plantilla: java-angular con el hash testHash.
type testBrain struct{}

const testHash = "0a1b2c3d4e5f"

func (testBrain) Name() string { return "java-angular" }

func (testBrain) Template() (fs.FS, string, error) {
	return fstest.MapFS{"Dockerfile": {Data: []byte("FROM scratch\n")}}, testHash, nil
}

// testTag es la etiqueta de la plantilla de testBrain.
const testTag = "software-factory-java-angular:" + testHash

// env es lo que usa un Manager: los sandboxes de mentira, los cerrojos de la máquina en una carpeta
// temporal y el log.
type env struct {
	m       *sandboxes.Manager
	fake    *fakes.Sandboxes
	lockDir string
	logs    *strings.Builder
}

// newEnv devuelve un Manager sobre unos sandboxes sin ninguna plantilla, con infra.Retrier de
// retry: con runOnce no espera.
func newEnv(t *testing.T, runOnce bool) *env {
	t.Helper()
	repo := github.Repo{Owner: "duena", Name: "repo"}
	e := &env{
		fake:    fakes.NewSandboxes(t, repo, t.TempDir()),
		lockDir: t.TempDir(),
		logs:    &strings.Builder{},
	}
	log := slog.New(slog.NewTextHandler(e.logs, nil))
	retry := func(ctx context.Context, what string, op func(context.Context) error) error {
		return infra.NewRetrier(log, runOnce, e.m).Do(ctx, what, op)
	}
	e.m = sandboxes.NewManager(e.fake, sandboxes.Prefix(config.Slug(repo)), e.lockDir, log, retry)
	return e
}

// countCalls cuenta las llamadas de calls al método method.
func countCalls(calls []string, method string) int {
	n := 0
	for _, c := range calls {
		if c == method || strings.HasPrefix(c, method+" ") {
			n++
		}
	}
	return n
}

// failingOp es una operación que falla con errs, uno por llamada, y después sale; calls cuenta las
// llamadas.
func failingOp(calls *int, errs ...error) func(context.Context) error {
	return func(context.Context) error {
		*calls++
		if *calls <= len(errs) {
			return errs[*calls-1]
		}
		return nil
	}
}

// Una orden de sbx falla porque el daemon pide reinicio: se reinicia con el cerrojo y se repite sin
// esperar, también con --run-once.
func TestRetrierRestartsTheDaemon(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t, true)
		e.fake.Daemon = []bool{true, true}
		calls := 0
		begin := time.Now()
		err := infra.NewRetrier(slog.New(slog.DiscardHandler), true, e.m).Do(t.Context(), "preparar el sandbox", failingOp(&calls, fmt.Errorf("sbx exec: %w", sbx.ErrUnavailable)))
		if err != nil || calls != 2 || time.Since(begin) != 0 {
			t.Errorf("Do = %v tras %d llamadas y %s; se esperaba nil a la segunda, sin esperar", err, calls, time.Since(begin))
		}
		if n := countCalls(e.fake.Calls, "RestartDaemon"); n != 1 {
			t.Errorf("RestartDaemon %d veces, se esperaba 1: %q", n, e.fake.Calls)
		}
	})
}

// Si el daemon sigue pidiendo reinicio tras reiniciarlo, no se reinicia otra vez: se espera.
func TestRetrierRestartsTheDaemonOnlyOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t, false)
		e.fake.Daemon = []bool{true, true, true, true, true, true}
		calls := 0
		gone := fmt.Errorf("sbx exec: %w", sbx.ErrUnavailable)
		begin := time.Now()
		if err := infra.NewRetrier(slog.New(slog.DiscardHandler), false, e.m).Do(t.Context(), "preparar el sandbox", failingOp(&calls, gone, gone, gone)); err != nil || calls != 4 {
			t.Fatalf("Do = %v tras %d llamadas; se esperaba nil a la cuarta", err, calls)
		}
		if n := countCalls(e.fake.Calls, "RestartDaemon"); n != 1 {
			t.Errorf("RestartDaemon %d veces, se esperaba 1: %q", n, e.fake.Calls)
		}
		if waited := time.Since(begin); waited != 3*time.Minute {
			t.Errorf("ha esperado %s, se esperaban 1 y 2 min tras el reinicio", waited)
		}
	})
}

// La segunda mirada al daemon se hace ya con el cerrojo exclusivo: mientras lo tiene otro, solo ha
// habido una.
func TestRestartIfNeededLooksAgainWithTheLock(t *testing.T) {
	for _, tc := range []struct {
		name            string
		daemon          []bool
		looks, restarts int
		restarted       bool
	}{
		{"lo pide y, con el cerrojo, ya no", []bool{true, false}, 2, 0, false},
		{"lo sigue pidiendo con el cerrojo", []bool{true, true}, 2, 1, true},
		{"no lo pide", nil, 1, 0, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				e := newEnv(t, false)
				e.fake.Daemon = tc.daemon
				restarted := restartWithTheDaemonLockHeld(t, e)
				if restarted != tc.restarted {
					t.Errorf("RestartIfNeeded = %v; se esperaba %v", restarted, tc.restarted)
				}
				if n := countCalls(e.fake.Calls, "DaemonNeedsRestart"); n != tc.looks {
					t.Errorf("DaemonNeedsRestart %d veces, se esperaban %d: %q", n, tc.looks, e.fake.Calls)
				}
				if n := countCalls(e.fake.Calls, "RestartDaemon"); n != tc.restarts {
					t.Errorf("RestartDaemon %d veces, se esperaban %d: %q", n, tc.restarts, e.fake.Calls)
				}
			})
		})
	}
}

// restartWithTheDaemonLockHeld lanza RestartIfNeeded mientras otro tiene el cerrojo del daemon,
// comprueba que entretanto solo se ha mirado el daemon una vez, suelta el cerrojo y devuelve si
// ha reiniciado. Va dentro de synctest.Test.
func restartWithTheDaemonLockHeld(t *testing.T, e *env) (restarted bool) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
	defer cancel()
	other, err := lock.Exclusive(ctx, filepath.Join(e.lockDir, "software-factory-sbx-daemon.lock"))
	if err != nil {
		t.Fatal(err)
	}
	type result struct {
		restarted bool
		err       error
	}
	done := make(chan result, 1)
	go func() {
		restarted, err := e.m.RestartIfNeeded(ctx)
		done <- result{restarted, err}
	}()

	synctest.Wait()
	e.fake.Mu.Lock()
	looks := countCalls(e.fake.Calls, "DaemonNeedsRestart")
	e.fake.Mu.Unlock()
	if looks != 1 {
		t.Errorf("DaemonNeedsRestart %d veces sin el cerrojo, se esperaba 1", looks)
	}
	if err := other.Release(); err != nil {
		t.Fatal(err)
	}
	got := <-done
	if got.err != nil {
		t.Fatal(got.err)
	}
	return got.restarted
}

// HoldDaemon reinicia el daemon si lo pide y deja el cerrojo compartido cogido hasta Release.
func TestHoldDaemonRestartsAndHoldsTheSharedLock(t *testing.T) {
	e := newEnv(t, true)
	e.fake.Daemon = []bool{true, true}
	if e.m.Held() {
		t.Fatal("Held antes de coger el cerrojo")
	}
	if err := e.m.HoldDaemon(t.Context()); err != nil {
		t.Fatal(err)
	}
	if !e.m.Held() {
		t.Error("tras HoldDaemon no se tiene el cerrojo compartido")
	}
	if n := countCalls(e.fake.Calls, "RestartDaemon"); n != 1 {
		t.Errorf("RestartDaemon %d veces, se esperaba 1: %q", n, e.fake.Calls)
	}
	if err := e.m.Release(); err != nil || e.m.Held() {
		t.Errorf("tras Release: error %v y Held %v", err, e.m.Held())
	}
	if err := e.m.Release(); err != nil {
		t.Errorf("Release sin el cerrojo: %v", err)
	}
}

// BoxErr: con sbx respondiendo es un fallo del issue; si Exists falla o hay parada, el error es el
// mismo.
func TestBoxErr(t *testing.T) {
	cause := fmt.Errorf("sbx exec: %w", sbx.ErrUnavailable)
	for _, tc := range []struct {
		name    string
		err     error
		exists  error
		stopped bool
		want    string // "" si es el mismo error
	}{
		{"sin error", nil, nil, false, ""},
		{"sbx responde", cause, nil, false, "sandbox: " + cause.Error()},
		{"sbx no responde", cause, cause, false, ""},
		{"parada", cause, nil, true, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, true)
			if tc.exists != nil {
				e.fake.Errs["Exists"] = []error{tc.exists}
			}
			ctx := t.Context()
			if tc.stopped {
				var cancel context.CancelFunc
				ctx, cancel = context.WithCancel(ctx)
				cancel()
			}
			got := e.m.BoxErr(ctx, "sandbox", tc.err)
			if tc.want == "" {
				if !errors.Is(got, tc.err) {
					t.Errorf("BoxErr = %v; se esperaba %v", got, tc.err)
				}
				return
			}
			fail, ok := errors.AsType[*infra.Failure](got)
			if !ok || fail.Reason != tc.want {
				t.Errorf("BoxErr = %v; se esperaba un *infra.Failure %q", got, tc.want)
			}
		})
	}
}

func TestEnsureTemplateBuildsIfMissingOrOld(t *testing.T) {
	for _, tc := range []struct {
		name      string
		templates map[string]time.Duration // etiqueta → edad
		builds    int
	}{
		{"no hay ninguna", nil, 1},
		{"solo la de otro hash", map[string]time.Duration{"software-factory-java-angular:0123456789ab": time.Hour}, 1},
		{"tiene más de 7 días", map[string]time.Duration{testTag: 8 * 24 * time.Hour}, 1},
		{"es reciente", map[string]time.Duration{testTag: 6 * 24 * time.Hour}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, true)
			for name, age := range tc.templates {
				e.fake.Templates[name] = time.Now().Add(-age)
			}
			if err := e.m.EnsureTemplate(t.Context(), testBrain{}, t.TempDir()); err != nil {
				t.Fatal(err)
			}
			if got := countCalls(e.fake.Calls, "BuildTemplate"); got != tc.builds {
				t.Errorf("BuildTemplate %d veces, se esperaban %d: %q", got, tc.builds, e.fake.Calls)
			}
			if e.fake.Template != testTag {
				t.Errorf("plantilla de los sandboxes = %q, se esperaba %q", e.fake.Template, testTag)
			}
		})
	}
}

// Otra factoría la construye mientras esta espera el cerrojo: con el cerrojo cogido se vuelve a
// mirar, y no se construye otra vez.
func TestEnsureTemplateLooksAgainWithTheLock(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()
		e := newEnv(t, true)
		other, err := lock.Exclusive(ctx, filepath.Join(e.lockDir, "software-factory-plantilla-java-angular.lock"))
		if err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- e.m.EnsureTemplate(ctx, testBrain{}, t.TempDir()) }()

		synctest.Wait()
		e.fake.Mu.Lock()
		e.fake.Templates[testTag] = time.Now()
		e.fake.Mu.Unlock()
		if err := other.Release(); err != nil {
			t.Fatal(err)
		}
		if err := <-done; err != nil {
			t.Fatal(err)
		}
		if got := countCalls(e.fake.Calls, "TemplateAge"); got != 2 {
			t.Errorf("TemplateAge %d veces, se esperaban 2 (antes y con el cerrojo): %q", got, e.fake.Calls)
		}
		if got := countCalls(e.fake.Calls, "BuildTemplate"); got != 0 {
			t.Errorf("se ha construido la plantilla que ya había construido otra factoría: %q", e.fake.Calls)
		}
		if e.fake.Template != testTag {
			t.Errorf("plantilla de los sandboxes = %q, se esperaba %q", e.fake.Template, testTag)
		}
	})
}

func TestEnsureTemplateKeepsTheOldOneIfTheBuildFails(t *testing.T) {
	e := newEnv(t, true)
	e.fake.Templates[testTag] = time.Now().Add(-8 * 24 * time.Hour)
	e.fake.Errs["BuildTemplate"] = []error{fmt.Errorf("docker build: %w", sbx.ErrUnavailable)}
	if err := e.m.EnsureTemplate(t.Context(), testBrain{}, t.TempDir()); err != nil {
		t.Fatal(err)
	}
	if e.fake.Template != testTag || !strings.Contains(e.logs.String(), "se sigue con la que hay") {
		t.Errorf("plantilla %q y log %q; se esperaba seguir con la vieja y decirlo", e.fake.Template, e.logs)
	}
}

func TestEnsureTemplateFailsIfTheBuildFailsAndThereIsNone(t *testing.T) {
	e := newEnv(t, true)
	e.fake.Errs["BuildTemplate"] = []error{fmt.Errorf("docker build: %w", sbx.ErrUnavailable)}
	if err := e.m.EnsureTemplate(t.Context(), testBrain{}, t.TempDir()); err == nil {
		t.Fatal("EnsureTemplate sin plantilla y sin poder construirla no ha dado error")
	}
	if e.fake.Template != "" {
		t.Errorf("se ha puesto la plantilla %q, que no existe", e.fake.Template)
	}
}

// Los tar de la imagen que dejó una construcción de la plantilla cortada se borran; lo demás de la
// carpeta se queda.
func TestRemoveTemplateTars(t *testing.T) {
	e := newEnv(t, true)
	dir := t.TempDir()
	tar, other := filepath.Join(dir, "plantilla-123.tar"), filepath.Join(dir, "plantilla.txt")
	for _, file := range []string{tar, other} {
		if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	e.m.RemoveTemplateTars(dir)
	if _, err := os.Stat(tar); err == nil {
		t.Error("queda el tar de la plantilla")
	}
	if _, err := os.Stat(other); err != nil {
		t.Errorf("se ha borrado %s: %v", other, err)
	}
	if !strings.Contains(e.logs.String(), "borrado un tar de la plantilla") {
		t.Errorf("el log no dice que se ha borrado el tar:\n%s", e.logs)
	}
}
