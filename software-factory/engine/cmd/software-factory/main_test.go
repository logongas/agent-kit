package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path"
	"path/filepath"
	"strings"
	"testing"

	softwarefactory "github.com/logongas/agent-kit/software-factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

func TestRunExitCodes(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "no-existe.json")
	tests := []struct {
		name string
		args []string
		code int
		out  string
	}{
		{"sin --config muestra el uso", nil, 2, "Uso: software-factory"},
		{"-h muestra el uso", []string{"-h"}, 2, "Uso: software-factory"},
		{"opción desconocida", []string{"--config", "x.json", "--nope"}, 2, "Uso: software-factory"},
		{"argumentos de más", []string{"--config", "x.json", "sobra"}, 2, "argumentos de más"},
		{"configuración que no se puede leer", []string{"--config", missing}, 1, "leer configuración"},
		{"todas las opciones", []string{"--config", missing, "--brain", "b", "--run-once", "-i", "7"}, 1, "leer configuración"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			code, msg := run(tt.args, nil)
			if code != tt.code {
				t.Errorf("código %d, se esperaba %d; salida:\n%s", code, tt.code, msg)
			}
			if !strings.Contains(msg, tt.out) {
				t.Errorf("la salida no contiene %q:\n%s", tt.out, msg)
			}
		})
	}
}

func TestUsageListsEveryOption(t *testing.T) {
	_, msg := run(nil, nil)
	for _, opt := range []string{"--config", "--brain", "--run-once", "-i, --issue-filter"} {
		if !strings.Contains(msg, opt) {
			t.Errorf("el uso no menciona %q:\n%s", opt, msg)
		}
	}
}

func TestParseFlagsReadsEveryOption(t *testing.T) {
	for _, filter := range []string{"-i", "--issue-filter"} {
		opts, err := parseFlags([]string{"--config", "c.json", "--brain", "b", "--run-once", filter, "octocat"})
		if err != nil {
			t.Fatalf("%s: %v", filter, err)
		}
		want := options{config: "c.json", brain: "b", runOnce: true, issueFilter: "octocat"}
		if opts != want {
			t.Errorf("%s: %+v, se esperaba %+v", filter, opts, want)
		}
	}
}

const testToken = "ghp_secreto123"

// writeConfig escribe con permisos mode la configuración de una factoría de duena/repo con el Brain
// brain y devuelve su ruta y su carpeta de trabajo.
func writeConfig(t *testing.T, brain string, mode os.FileMode) (file, dir string) {
	t.Helper()
	root := t.TempDir()
	dir = filepath.Join(root, "factoria")
	file = filepath.Join(root, "factoria.json")
	data := fmt.Sprintf(`{"repositorio": "duena/repo", "token": %q, "brain": %q, "rama": "develop",
		"wiki": "agents_wiki", "planes": "agents_plans", "carpeta_trabajo": %q}`, testToken, brain, dir)
	if err := os.WriteFile(file, []byte(data), mode); err != nil {
		t.Fatal(err)
	}
	return file, dir
}

// brainWithout copia en una carpeta el Brain java-angular embebido sin el fichero skip y devuelve la
// carpeta.
func brainWithout(t *testing.T, skip string) string {
	t.Helper()
	src, err := fs.Sub(softwarefactory.Brains, "brain/java-angular")
	if err != nil {
		t.Fatal(err)
	}
	dst := t.TempDir()
	err = fs.WalkDir(src, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || name == skip {
			return err
		}
		data, err := fs.ReadFile(src, name)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Join(dst, path.Dir(name)), 0o750); err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(dst, name), data, 0o600)
	})
	if err != nil {
		t.Fatal(err)
	}
	return dst
}

// readLog devuelve lo que hay en el log de la carpeta de trabajo dir.
func readLog(t *testing.T, dir string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(filepath.Join(dir, "logs", "engine.log")))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// Hasta el Brain, el montaje no habla con fuera: un Brain inválido para el Engine antes de lanzar
// ninguna orden.
func TestEngineStopsOnAnInvalidBrain(t *testing.T) {
	for _, tc := range []struct {
		name, brain, dir, want string
	}{
		{"local sin un skill", "java-angular", brainWithout(t, "skills/do-factory-fusionar/SKILL.md"), "do-factory-fusionar del agente fusionar"},
		{"embebido que no existe", "no-existe", "", "brain.json"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			file, dir := writeConfig(t, tc.brain, 0o600)
			var stdout bytes.Buffer
			code, msg := engine(t.Context(), options{config: file, brain: tc.dir}, nil, t.TempDir(), &stdout)
			if code != 1 || msg != "" {
				t.Errorf("engine = %d, %q; se esperaba 1 y el motivo en el log", code, msg)
			}
			log := readLog(t, dir)
			if !strings.Contains(log, "Brain inválido") || !strings.Contains(log, tc.want) {
				t.Errorf("el log no dice que el Brain es inválido por %q:\n%s", tc.want, log)
			}
			if stdout.String() != log {
				t.Errorf("stdout no es el log:\n%s", stdout.String())
			}
		})
	}
}

func TestEngineLogsWhatItFoundAtStartup(t *testing.T) {
	invalid := brainWithout(t, "brain.json")
	for _, tc := range []struct {
		name     string
		mode     os.FileMode
		modeWarn bool
	}{
		{"con permisos 600", 0o600, false},
		{"con permisos 644", 0o644, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			file, dir := writeConfig(t, "java-angular", tc.mode)
			var stdout bytes.Buffer
			engine(t.Context(), options{config: file, brain: invalid}, []string{"GIT_DIR", "GIT_INDEX_FILE"}, t.TempDir(), &stdout)
			log := readLog(t, dir)
			if !strings.Contains(log, "GIT_DIR,GIT_INDEX_FILE") {
				t.Errorf("el log no nombra las variables de git quitadas:\n%s", log)
			}
			if got := strings.Contains(log, "permisos 600"); got != tc.modeWarn {
				t.Errorf("aviso de permisos = %v, se esperaba %v:\n%s", got, tc.modeWarn, log)
			}
			if strings.Contains(log, testToken) || strings.Contains(stdout.String(), testToken) {
				t.Errorf("el log lleva el token:\n%s", log)
			}
		})
	}
}

func TestEngineStopsIfAnotherFactoryHasTheRepo(t *testing.T) {
	file, dir := writeConfig(t, "java-angular", 0o600)
	locks := t.TempDir()
	repo := github.Repo{Owner: "duena", Name: "repo"}
	other, err := lock.TryExclusive(filepath.Join(locks, "software-factory-"+config.Slug(repo)+".lock"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := other.Release(); err != nil {
			t.Error(err)
		}
	})
	code, msg := engine(t.Context(), options{config: file}, nil, locks, &bytes.Buffer{})
	if code != 1 || !strings.Contains(msg, "cerrojo ocupado") {
		t.Errorf("engine = %d, %q; se esperaba 1 y «cerrojo ocupado»", code, msg)
	}
	if _, err := os.Stat(dir); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("con el cerrojo ocupado se ha tocado la carpeta de trabajo: %v", err)
	}
}

// funcFactory es una factoría cuyo Start y Run son las funciones.
type funcFactory struct{ start, run func(context.Context) error }

func (f funcFactory) Start(ctx context.Context) error { return f.start(ctx) }

func (f funcFactory) Run(ctx context.Context) error { return f.run(ctx) }

func TestServeExitCodes(t *testing.T) {
	cancelled, cancel := context.WithCancel(t.Context())
	cancel()
	for _, tc := range []struct {
		name       string
		ctx        context.Context
		start, run error
		code       int
	}{
		{"se para por una señal o acaba la vuelta de --run-once", t.Context(), nil, nil, 0},
		{"error fatal del arranque o --run-once que tendría que esperar", t.Context(), errors.New("token no clásico"), nil, 1},
		{"parada por una señal durante el arranque", cancelled, context.Canceled, nil, 0},
		{"--run-once con una vuelta que tendría que esperar", t.Context(), nil, errors.New("con --run-once no se espera"), 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ran := false
			f := funcFactory{
				start: func(context.Context) error { return tc.start },
				run:   func(context.Context) error { ran = true; return tc.run },
			}
			if code := serve(tc.ctx, f, slog.New(slog.DiscardHandler)); code != tc.code {
				t.Errorf("código %d, se esperaba %d", code, tc.code)
			}
			if want := tc.start == nil; ran != want {
				t.Errorf("Run lanzado = %v, se esperaba %v", ran, want)
			}
		})
	}
}
