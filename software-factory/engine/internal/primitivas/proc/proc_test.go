package proc_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// sh lanza script con sh -c.
func sh(ctx context.Context, c proc.Cmd, script string) (proc.Result, error) {
	c.Name, c.Args = "sh", []string{"-c", script}
	return proc.New().Run(ctx, c)
}

// groupPID lee el PID que el script escribe con "echo $$" en su primera línea: es el pgid de su
// grupo.
func groupPID(t *testing.T, stdout []byte) string {
	t.Helper()
	pid, _, _ := strings.Cut(string(stdout), "\n")
	if pid == "" {
		t.Fatalf("el script no ha escrito su PID: %q", stdout)
	}
	return pid
}

// cancelWriter guarda lo que escribe la orden y cancela su ctx en cuanto escribe algo: así se
// cancela cuando el script ya ha llegado a su primer echo, y no tras un tiempo que puede no bastar.
type cancelWriter struct {
	cancel context.CancelFunc
	out    bytes.Buffer
}

func (w *cancelWriter) Write(p []byte) (int, error) {
	w.cancel()
	return w.out.Write(p)
}

// shCanceled lanza script y cancela su ctx en cuanto escribe en stdout. Devuelve lo escrito.
func shCanceled(t *testing.T, c proc.Cmd, script string) ([]byte, proc.Result, error) {
	t.Helper()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	w := &cancelWriter{cancel: cancel}
	c.Stdout = w
	res, err := sh(ctx, c, script)
	return w.out.Bytes(), res, err
}

// requireGroupGone falla si en el grupo pgid queda algún proceso. Espera un poco: un hijo ya
// matado puede seguir unos milisegundos como zombi hasta que lo recoge init.
func requireGroupGone(t *testing.T, pgid string) {
	t.Helper()
	deadline := time.After(5 * time.Second)
	for {
		res, err := proc.New().Run(t.Context(), proc.Cmd{Name: "pgrep", Args: []string{"-g", pgid}})
		var exitErr *proc.ExitError
		if errors.As(err, &exitErr) && exitErr.Code == 1 {
			return
		}
		if err != nil {
			t.Fatal(err)
		}
		select {
		case <-deadline:
			t.Fatalf("siguen vivos en el grupo %s: %s", pgid, res.Stdout)
		case <-time.After(20 * time.Millisecond):
		}
	}
}

// requireLimitError falla si err no es el de Limit vencido: ni *ExitError, sea cual sea el código,
// ni context.DeadlineExceeded, que es del ctx de quien llama.
func requireLimitError(t *testing.T, err error, limit string) {
	t.Helper()
	var exitErr *proc.ExitError
	if err == nil || errors.As(err, &exitErr) || errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("err = %#v, se esperaba el error de Limit", err)
	}
	if want := "sh pasó el límite de " + limit; err.Error() != want {
		t.Errorf("err = %q, se esperaba %q", err, want)
	}
}

func TestLimitKillsGrandchildren(t *testing.T) {
	// Los sleep se quedan las tuberías: si SIGTERM no llegara a todo el grupo, Wait esperaría
	// WaitDelay (Grace) y Elapsed lo delataría; si nada los matara, requireGroupGone.
	res, err := sh(t.Context(), proc.Cmd{Limit: time.Second, Grace: 5 * time.Second},
		`sleep 100 & sleep 100 & echo $$; wait`)
	requireLimitError(t, err, "1s")
	if !res.LimitHit || res.ExitCode != 143 {
		t.Errorf("LimitHit = %v, ExitCode = %d; se esperaba true y 143 (SIGTERM)", res.LimitHit, res.ExitCode)
	}
	if res.Elapsed < time.Second || res.Elapsed > 5*time.Second {
		t.Errorf("Elapsed = %v, se esperaba poco más de 1 s: SIGTERM debía bastar", res.Elapsed)
	}
	requireGroupGone(t, groupPID(t, res.Stdout))
}

func TestGraceEndsWithSIGKILL(t *testing.T) {
	const grace = 300 * time.Millisecond
	// El trap va antes del echo: cuando llega SIGTERM ya se ignora, y el sleep lo hereda ignorado.
	// Los hijos se lanzan antes del echo, que es cuando se cancela. El sleep se queda las tuberías:
	// si el SIGKILL tras Grace no le llegara, Wait esperaría además WaitDelay (1 s).
	stdout, res, err := shCanceled(t, proc.Cmd{Grace: grace}, `trap "" TERM; sleep 100 & echo $$; wait`)
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, se esperaba context.Canceled", err)
	}
	if res.ExitCode != 137 {
		t.Errorf("ExitCode = %d, se esperaba 137 (SIGKILL)", res.ExitCode)
	}
	if res.Elapsed < grace || res.Elapsed >= grace+time.Second {
		t.Errorf("Elapsed = %v, se esperaba poco más de Grace (%v)", res.Elapsed, grace)
	}
	requireGroupGone(t, groupPID(t, stdout))
}

// Como sbx, que captura SIGTERM: aunque salga con 0, pasar el límite es un error.
func TestLimitHitWithExitZero(t *testing.T) {
	res, err := sh(t.Context(), proc.Cmd{Limit: time.Second, Grace: 5 * time.Second},
		`trap "exit 0" TERM; sleep 100 >/dev/null 2>&1 & wait`)
	requireLimitError(t, err, "1s")
	if !res.LimitHit || res.ExitCode != 0 {
		t.Errorf("LimitHit = %v, ExitCode = %d; se esperaba true y 0", res.LimitHit, res.ExitCode)
	}
}

// Un hijo que sale del grupo con las tuberías abiertas no deja Run esperando hasta que acabe.
func TestOutOfGroupChildDoesNotBlock(t *testing.T) {
	// El hijo en segundo plano de sh no es líder de su grupo, así que setsid no hace fork y se
	// convierte en el sleep: $! es el sleep.
	res, err := sh(t.Context(), proc.Cmd{}, `setsid sleep 30 & echo $!`)
	if err != nil {
		t.Fatal(err)
	}
	pid, convErr := strconv.Atoi(strings.TrimSpace(string(res.Stdout)))
	if convErr != nil {
		t.Fatalf("Stdout = %q: %v", res.Stdout, convErr)
	}
	t.Cleanup(func() {
		if err := syscall.Kill(pid, syscall.SIGKILL); err != nil && !errors.Is(err, syscall.ESRCH) {
			t.Error(err)
		}
	})
	if res.LimitHit {
		t.Error("LimitHit = true sin Limit")
	}
	if res.Elapsed > 10*time.Second {
		t.Errorf("Elapsed = %v: Run ha esperado al sleep", res.Elapsed)
	}
	// Fuera del grupo, el SIGKILL final no lo alcanza: es lo que hace un daemon para seguir vivo.
	if err := syscall.Kill(pid, 0); err != nil {
		t.Errorf("el sleep que salió del grupo ha muerto: %v", err)
	}
}

// Un hijo que sigue en el grupo al acabar la orden muere, aunque tenga las tuberías abiertas.
func TestLeftoverChildIsKilled(t *testing.T) {
	res, err := sh(t.Context(), proc.Cmd{}, `echo $$; sleep 30 & exit 3`)
	var exitErr *proc.ExitError
	if !errors.As(err, &exitErr) || exitErr.Code != 3 {
		t.Fatalf("err = %v, se esperaba *ExitError con código 3", err)
	}
	if res.Elapsed > 10*time.Second {
		t.Errorf("Elapsed = %v: Run ha esperado al sleep", res.Elapsed)
	}
	requireGroupGone(t, groupPID(t, res.Stdout))
}

// Tras SIGTERM, un hijo que limpia con las tuberías abiertas tiene Grace entero aunque el padre ya
// haya muerto, y lo que escribe llega.
func TestGraceLetsChildrenCleanUp(t *testing.T) {
	res, err := sh(t.Context(), proc.Cmd{Limit: time.Second, Grace: 5 * time.Second},
		`sh -c 'trap "sleep 1.5; echo limpio; exit 0" TERM; sleep 100 & wait' & wait`)
	requireLimitError(t, err, "1s")
	if string(res.Stdout) != "limpio\n" {
		t.Errorf("Stdout = %q, se esperaba la salida de la limpieza", res.Stdout)
	}
}

func TestStdinIsNotTerminal(t *testing.T) {
	// La entrada de go test puede ser ya /dev/null: con una tubería en os.Stdin se ve si Run la
	// hereda en vez de abrir /dev/null.
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	stdin := os.Stdin
	os.Stdin = r
	t.Cleanup(func() {
		os.Stdin = stdin
		if err := errors.Join(r.Close(), w.Close()); err != nil {
			t.Error(err)
		}
	})
	res, err := sh(t.Context(), proc.Cmd{Limit: 10 * time.Second},
		`[ -t 0 ] && echo tty || echo notty; readlink /proc/$$/fd/0; read x; echo "read=$?"`)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := string(res.Stdout), "notty\n/dev/null\nread=1\n"; got != want {
		t.Errorf("Stdout = %q, se esperaba %q (read devuelve 1 con EOF)", got, want)
	}
}

func TestExitCode(t *testing.T) {
	res, err := sh(t.Context(), proc.Cmd{Env: []string{"SF_TOKEN=ghp_secreto"}},
		`for i in $(seq 1 30); do echo linea$i >&2; done; echo $SF_TOKEN >/dev/null; exit 3`)
	var exitErr *proc.ExitError
	if !errors.As(err, &exitErr) {
		t.Fatalf("err = %v, se esperaba *ExitError", err)
	}
	if exitErr.Code != 3 || res.ExitCode != 3 {
		t.Errorf("Code = %d, ExitCode = %d; se esperaba 3", exitErr.Code, res.ExitCode)
	}
	if res.LimitHit {
		t.Error("LimitHit = true")
	}
	msg := err.Error()
	if !strings.HasPrefix(msg, "sh salió con 3: ") {
		t.Errorf("el error no empieza por la orden y el código: %q", msg)
	}
	if !strings.Contains(msg, ": linea11\n") || !strings.HasSuffix(msg, "\nlinea30") {
		t.Errorf("el error no lleva las 20 últimas líneas de stderr: %q", msg)
	}
	for _, hidden := range []string{"linea10\n", "SF_TOKEN", "ghp_secreto", "seq"} {
		if strings.Contains(msg, hidden) {
			t.Errorf("el error lleva %q: %q", hidden, msg)
		}
	}
	if !strings.HasPrefix(string(res.Stderr), "linea1\n") {
		t.Errorf("Result.Stderr no lleva la salida de error entera: %q", res.Stderr)
	}
}

func TestCancelKillsGroup(t *testing.T) {
	const grace = 5 * time.Second
	// Como en TestLimitKillsGrandchildren, los sleep se quedan las tuberías. Se lanzan antes del
	// echo, que es cuando se cancela.
	stdout, res, err := shCanceled(t, proc.Cmd{Grace: grace}, `sleep 100 & sleep 100 & echo $$; wait`)
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, se esperaba context.Canceled", err)
	}
	if !strings.Contains(err.Error(), "sh cortado") {
		t.Errorf("el error no dice que se ha cortado la orden: %v", err)
	}
	if res.LimitHit {
		t.Error("LimitHit = true con la cancelación de ctx")
	}
	if res.Elapsed >= grace {
		t.Errorf("Elapsed = %v, se esperaba menos que Grace: SIGTERM debía bastar", res.Elapsed)
	}
	requireGroupGone(t, groupPID(t, stdout))
}

func TestCanceledBeforeStartDoesNotRun(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	file := filepath.Join(t.TempDir(), "f")
	res, err := proc.New().Run(ctx, proc.Cmd{Name: "touch", Args: []string{file}})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, se esperaba context.Canceled", err)
	}
	// Si se hubiera lanzado y matado enseguida, quizá no habría fichero, pero sí código y tiempo.
	if res.ExitCode != 0 || res.Elapsed != 0 {
		t.Errorf("ExitCode = %d, Elapsed = %v: la orden se ha lanzado", res.ExitCode, res.Elapsed)
	}
	if _, err := os.Stat(file); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("la orden se ha lanzado con ctx ya cancelado: %v", err)
	}
}

func TestStdoutAndStderrApart(t *testing.T) {
	res, err := sh(t.Context(), proc.Cmd{}, `echo out; echo err >&2`)
	if err != nil {
		t.Fatal(err)
	}
	if string(res.Stdout) != "out\n" || string(res.Stderr) != "err\n" {
		t.Errorf("Stdout = %q, Stderr = %q", res.Stdout, res.Stderr)
	}
}

// notifyWriter avisa por got de cada escritura.
type notifyWriter struct{ got chan string }

func (w notifyWriter) Write(p []byte) (int, error) {
	w.got <- string(p)
	return len(p), nil
}

func TestGivenStdoutGetsOutputAsItComes(t *testing.T) {
	out := notifyWriter{got: make(chan string, 10)}
	stdin, writeStdin := io.Pipe()
	// Si la prueba falla antes de cerrarlo, Run se quedaría esperando a leer stdin.
	t.Cleanup(func() {
		if err := writeStdin.Close(); err != nil {
			t.Error(err)
		}
	})
	type ran struct {
		res proc.Result
		err error
	}
	done := make(chan ran, 1)
	go func() {
		res, err := sh(t.Context(), proc.Cmd{Stdin: stdin, Stdout: out, Limit: 10 * time.Second},
			`echo uno; read x; echo dos`)
		done <- ran{res, err}
	}()

	// La orden sigue esperando en read: "uno" tiene que haber llegado antes de que acabe.
	select {
	case got := <-out.got:
		if got != "uno\n" {
			t.Fatalf("primera escritura = %q", got)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("la salida no llega hasta que acaba la orden")
	}
	if _, err := io.WriteString(writeStdin, "seguir\n"); err != nil {
		t.Fatal(err)
	}
	if err := writeStdin.Close(); err != nil {
		t.Fatal(err)
	}
	r := <-done
	if r.err != nil {
		t.Fatal(r.err)
	}
	// Run ya ha vuelto: si "dos" ha llegado, está en el canal.
	select {
	case got := <-out.got:
		if got != "dos\n" {
			t.Errorf("segunda escritura = %q", got)
		}
	default:
		t.Error("falta la segunda escritura")
	}
	if r.res.Stdout != nil {
		t.Errorf("Result.Stdout = %q con un Stdout dado", r.res.Stdout)
	}
}

func TestEnvIsAddedToInherited(t *testing.T) {
	t.Setenv("SF_PROC_HEREDADA", "heredada")
	var stdout bytes.Buffer
	_, err := sh(t.Context(), proc.Cmd{Env: []string{"SF_PROC_PROPIA=propia"}, Stdout: &stdout},
		`echo "$SF_PROC_HEREDADA $SF_PROC_PROPIA"`)
	if err != nil {
		t.Fatal(err)
	}
	if got := stdout.String(); got != "heredada propia\n" {
		t.Errorf("Stdout = %q", got)
	}
}

func TestDir(t *testing.T) {
	dir := t.TempDir()
	res, err := proc.New().Run(t.Context(), proc.Cmd{Name: "pwd", Dir: dir})
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.TrimSpace(string(res.Stdout)); got != dir {
		t.Errorf("pwd = %q, se esperaba %q", got, dir)
	}
}

func TestNotFound(t *testing.T) {
	const name = "sf-orden-que-no-existe"
	_, err := proc.New().Run(t.Context(), proc.Cmd{Name: name})
	var exitErr *proc.ExitError
	if err == nil || errors.As(err, &exitErr) {
		t.Fatalf("err = %v, se esperaba un error al lanzar", err)
	}
	if _, err := proc.New().LookPath(name); err == nil {
		t.Errorf("LookPath(%q) no falla", name)
	}
	path, err := proc.New().LookPath("sh")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Errorf("LookPath(sh) = %q: %v", path, err)
	}
}
