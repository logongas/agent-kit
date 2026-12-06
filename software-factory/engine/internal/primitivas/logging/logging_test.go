package logging

import (
	"bytes"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/google/go-cmp/cmp"
)

const token = "ghp_secreto123"

// newLog crea el log en dir/logs y lo cierra al acabar la prueba.
func newLog(t *testing.T, dir string, stdout io.Writer, redact ...string) *slog.Logger {
	t.Helper()
	log, closer, err := New(filepath.Join(dir, "logs"), stdout, "factory", "issue", redact...)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := closer.Close(); err != nil {
			t.Error(err)
		}
	})
	return log
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Clean(path))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// nextDay mueve el reloj falso de synctest un día: time.After bloquea y el reloj salta hasta que
// vence.
func nextDay() { <-time.After(24 * time.Hour) }

type hidden string

func (hidden) LogValue() slog.Value { return slog.StringValue("oculto") }

func TestLineFormat(t *testing.T) {
	tests := []struct {
		name string
		log  func(*slog.Logger)
		want string
	}{
		{
			name: "sin issue",
			log:  func(l *slog.Logger) { l.Info("arranque", "motivo", "primera vez", "rc", 0) },
			want: `[factory] arranque motivo="primera vez" rc=0`,
		},
		{
			name: "issue con With",
			log:  func(l *slog.Logger) { l.With("issue", 12).Info("agente lanzado", "fase", "implementando") },
			want: `[issue-12] agente lanzado fase=implementando`,
		},
		{
			name: "issue en la línea",
			log:  func(l *slog.Logger) { l.Info("elegido", "issue", 7, "columna", "Pendiente") },
			want: `[issue-7] elegido columna=Pendiente`,
		},
		{
			name: "grupos",
			log: func(l *slog.Logger) {
				l.With("issue", 3).WithGroup("sesion").Info("fin", "issue", 4, slog.Group("git", "rc", 1))
			},
			want: `[issue-3] fin sesion.issue=4 sesion.git.rc=1`,
		},
		{
			name: "valores vacíos, con comillas o con saltos de línea",
			log:  func(l *slog.Logger) { l.Info("fallo", "a", "", "b", `di "no"`, "err", "uno\ndos") },
			want: `[factory] fallo a="" b="di \"no\"" err="uno\ndos"`,
		},
		{
			name: "mensaje con saltos de línea",
			log:  func(l *slog.Logger) { l.Info("fallo: uno\ndos\tfin") },
			want: `[factory] fallo: uno\ndos\tfin`,
		},
		{
			name: "LogValuer suelto y en un grupo",
			log:  func(l *slog.Logger) { l.Info("x", "token", hidden("t"), slog.Group("git", "token", hidden("t"))) },
			want: `[factory] x token=oculto git.token=oculto`,
		},
		{
			// slog.Logger.WithGroup("") no llega al handler: se le llama directamente.
			name: "WithGroup vacío no abre grupo",
			log:  func(l *slog.Logger) { slog.New(l.Handler().WithGroup("")).Info("x", "issue", 9, "rc", 1) },
			want: `[issue-9] x rc=1`,
		},
		{
			name: "With y WithGroup con otros atributos",
			log:  func(l *slog.Logger) { l.With("rc", 1).WithGroup("g").With("x", 2).Info("m", "y", 3) },
			want: `[factory] m rc=1 g.x=2 g.y=3`,
		},
		{
			name: "Debug no sale",
			log:  func(l *slog.Logger) { l.Debug("detalle"); l.Info("sí") },
			want: `[factory] sí`,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				dir := t.TempDir()
				var stdout bytes.Buffer
				tt.log(newLog(t, dir, &stdout))
				want := time.Now().Format("2006-01-02 15:04:05") + " " + tt.want + "\n"
				if diff := cmp.Diff(want, stdout.String()); diff != "" {
					t.Errorf("stdout (-quiere +sale):\n%s", diff)
				}
				if diff := cmp.Diff(want, readFile(t, filepath.Join(dir, "logs", "engine.log"))); diff != "" {
					t.Errorf("engine.log (-quiere +sale):\n%s", diff)
				}
			})
		})
	}
}

func TestRedact(t *testing.T) {
	dir := t.TempDir()
	var stdout bytes.Buffer
	// "ghp_secreto", prefijo del token, va antes que él.
	log := newLog(t, dir, &stdout, "", "ghp_secreto", token, "otro")
	log.Info("clonando con "+token, "url", "https://x-access-token:"+token+"@github.com", "dato", "otro")
	for name, out := range map[string]string{
		"stdout":     stdout.String(),
		"engine.log": readFile(t, filepath.Join(dir, "logs", "engine.log")),
	} {
		// La cadena vacía de redact no cuenta: si contara, habría "***" entre cada letra.
		if strings.Contains(out, "secreto") || strings.Contains(out, "123") || strings.Contains(out, "otro") ||
			strings.Count(out, "***") != 3 {
			t.Errorf("%s = %q, quiere tres *** sin nada del token ni «otro»", name, out)
		}
	}
}

func TestRotateOnNewDay(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		logs := filepath.Join(dir, "logs")
		log := newLog(t, dir, io.Discard)
		yesterday := time.Now().Format(dayLayout)
		log.Info("uno")
		log.Info("dos")
		nextDay()
		log.Info("tres")

		if got := readFile(t, filepath.Join(logs, "engine-"+yesterday+".log")); !strings.Contains(got, "uno") ||
			!strings.Contains(got, "dos") || strings.Contains(got, "tres") {
			t.Errorf("engine-%s.log = %q, quiere uno y dos", yesterday, got)
		}
		if got := readFile(t, filepath.Join(logs, "engine.log")); !strings.HasSuffix(got, " [factory] tres\n") ||
			strings.Count(got, "\n") != 1 {
			t.Errorf("engine.log = %q, quiere solo tres", got)
		}
		checkMode(t, filepath.Join(logs, "engine.log"), 0o600)
	})
}

// Un engine.log que dejó otro arranque es del día en que se escribió, no del día en que se abre.
func TestRotateLeftoverFromAnotherDay(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		logs := filepath.Join(dir, "logs")
		if err := os.MkdirAll(logs, 0o700); err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(logs, "engine.log")
		if err := os.WriteFile(path, []byte("antes\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		before := time.Now().AddDate(0, 0, -3)
		if err := os.Chtimes(path, before, before); err != nil {
			t.Fatal(err)
		}
		newLog(t, dir, io.Discard).Info("ahora")

		if got := readFile(t, filepath.Join(logs, "engine-"+before.Format(dayLayout)+".log")); got != "antes\n" {
			t.Errorf("log del día anterior = %q, quiere el de antes", got)
		}
		if got := readFile(t, path); !strings.HasSuffix(got, " [factory] ahora\n") || strings.Contains(got, "antes") {
			t.Errorf("engine.log = %q, quiere solo ahora", got)
		}
	})
}

// Sin engine.log al cambiar de día (borrado a mano, o renombrado por una rotación que no pudo abrir
// otro), no hay nada que rotar: se abre otro en cuanto se puede.
func TestRotateWithoutEngineLog(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root escribe en una carpeta sin permiso de escritura")
	}
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		logs := filepath.Join(dir, "logs")
		path := filepath.Join(logs, "engine.log")
		var stdout bytes.Buffer
		log := newLog(t, dir, &stdout)
		log.Info("uno")
		if err := os.Remove(path); err != nil {
			t.Fatal(err)
		}
		// Sin permiso de escritura en la carpeta no se puede crear el engine.log nuevo.
		info, err := os.Stat(logs)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.Chmod(logs, info.Mode().Perm()&^0o222); err != nil {
			t.Fatal(err)
		}
		nextDay()
		log.Info("dos")
		if _, err := os.Stat(path); !errors.Is(err, fs.ErrNotExist) {
			t.Fatalf("engine.log sin poder crearlo: Stat = %v", err)
		}
		if err := os.Chmod(logs, info.Mode().Perm()); err != nil {
			t.Fatal(err)
		}
		log.Info("tres")
		nextDay()
		log.Info("cuatro")

		if !strings.Contains(stdout.String(), "] dos\n") {
			t.Errorf("stdout = %q, quiere también dos", stdout.String())
		}
		yesterday := time.Now().AddDate(0, 0, -1).Format(dayLayout)
		if got := readFile(t, filepath.Join(logs, "engine-"+yesterday+".log")); !strings.HasSuffix(got, "] tres\n") ||
			strings.Count(got, "\n") != 1 {
			t.Errorf("engine-%s.log = %q, quiere solo tres", yesterday, got)
		}
		if got := readFile(t, path); !strings.HasSuffix(got, "] cuatro\n") || strings.Count(got, "\n") != 1 {
			t.Errorf("engine.log = %q, quiere solo cuatro", got)
		}
	})
}

// Lo que falla después de abrir el engine.log nuevo no quita la línea. Se prueba sobre dailyFile
// porque slog descarta el error del handler.
func TestRotateErrorAfterOpen(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		d, err := openDailyFile(dir)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if err := d.Close(); err != nil {
				t.Error(err)
			}
		})
		if _, err := d.Write([]byte("uno\n")); err != nil {
			t.Fatal(err)
		}
		nextDay()
		// Una carpeta con algo dentro con nombre de log viejo: removeOld no puede borrarla.
		old := filepath.Join(dir, "engine-"+time.Now().AddDate(0, 0, -31).Format(dayLayout)+".log")
		if err := os.MkdirAll(filepath.Join(old, "x"), 0o700); err != nil {
			t.Fatal(err)
		}
		if n, err := d.Write([]byte("dos\n")); n != 4 || err == nil || !strings.Contains(err.Error(), "borrar el log viejo") {
			t.Errorf("Write = %d, %v; quiere 4 y el error de borrar el log viejo", n, err)
		}
		if got := readFile(t, filepath.Join(dir, "engine.log")); got != "dos\n" {
			t.Errorf("engine.log = %q, quiere dos", got)
		}
	})
}

func TestRemoveOld(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		logs := filepath.Join(dir, "logs")
		log := newLog(t, dir, io.Discard)
		log.Info("uno")
		nextDay()

		day := func(days int) string { return "engine-" + time.Now().AddDate(0, 0, -days).Format(dayLayout) + ".log" }
		keep := []string{day(1), day(30), "engine-raro.log", "otro.log"}
		for _, name := range []string{day(31), day(400), day(30), "engine-raro.log", "otro.log"} {
			if err := os.WriteFile(filepath.Join(logs, name), nil, 0o600); err != nil {
				t.Fatal(err)
			}
		}
		log.Info("dos")

		entries, err := os.ReadDir(logs)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, e := range entries {
			got = append(got, e.Name())
		}
		want := append([]string{"engine.log"}, keep...)
		slices.Sort(want)
		if diff := cmp.Diff(want, got); diff != "" {
			t.Errorf("ficheros (-quiere +hay):\n%s", diff)
		}
	})
}

// recorder guarda cada Write por separado. No lleva cerrojo a propósito: si el handler no
// serializa, go test -race lo ve.
type recorder struct{ writes []string }

func (r *recorder) Write(p []byte) (int, error) {
	r.writes = append(r.writes, string(p))
	return len(p), nil
}

func TestOneWritePerLine(t *testing.T) {
	// En la burbuja de synctest el día no cambia a mitad aunque la prueba pase la medianoche.
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		var rec recorder
		// Con algo que tachar: strings.Replacer.WriteString escribiría la línea a trozos.
		log := newLog(t, dir, &rec, token)
		const goroutines, lines = 8, 50
		var wg sync.WaitGroup
		for g := range goroutines {
			wg.Go(func() {
				l := log.With("issue", g)
				for i := range lines {
					l.Info("línea con "+token, "i", i, "texto", "a b c")
				}
			})
		}
		wg.Wait()

		if len(rec.writes) != goroutines*lines {
			t.Fatalf("%d Write, quiere %d", len(rec.writes), goroutines*lines)
		}
		for _, w := range rec.writes {
			if strings.Count(w, "\n") != 1 || !strings.Contains(w, "] línea con *** i=") || !strings.HasSuffix(w, " texto=\"a b c\"\n") {
				t.Fatalf("Write = %q, quiere una línea entera", w)
			}
		}
		if diff := cmp.Diff(strings.Join(rec.writes, ""), readFile(t, filepath.Join(dir, "logs", "engine.log"))); diff != "" {
			t.Errorf("engine.log distinto de stdout (-stdout +engine.log):\n%s", diff)
		}
	})
}

func TestPermissions(t *testing.T) {
	dir := t.TempDir()
	newLog(t, dir, io.Discard).Info("uno")
	checkMode(t, filepath.Join(dir, "logs"), os.ModeDir|0o700)
	checkMode(t, filepath.Join(dir, "logs", "engine.log"), 0o600)
}

func checkMode(t *testing.T, path string, want os.FileMode) {
	t.Helper()
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode() != want {
		t.Errorf("permisos de %s = %v, quiere %v", path, info.Mode(), want)
	}
}
