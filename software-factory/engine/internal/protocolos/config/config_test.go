package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

const token = "ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxx"

// example es una configuración completa de ejemplo.
func example() map[string]any {
	return map[string]any{
		"repositorio":     "logongas/prueba-bucle-ralph",
		"token":           token,
		"brain":           "java-angular",
		"rama":            "developer",
		"wiki":            "agents_wiki",
		"planes":          "agents_plans",
		"red":             []string{"**"},
		"carpeta_trabajo": "/home/logongas/factorias/prueba-bucle-ralph",
		"espera_min":      5,
	}
}

func writeFile(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "factoria.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func writeJSON(t *testing.T, fields map[string]any) string {
	t.Helper()
	data, err := json.Marshal(fields)
	if err != nil {
		t.Fatal(err)
	}
	return writeFile(t, string(data))
}

func TestLoadExample(t *testing.T) {
	cfg, err := Load(writeJSON(t, example()))
	if err != nil {
		t.Fatal(err)
	}
	want := Config{
		Repo:        github.Repo{Owner: "logongas", Name: "prueba-bucle-ralph"},
		Token:       token,
		Brain:       "java-angular",
		DevBranch:   "developer",
		Wiki:        "agents_wiki",
		Plans:       "agents_plans",
		Network:     []string{"**"},
		Dir:         "/home/logongas/factorias/prueba-bucle-ralph",
		Wait:        5 * time.Minute,
		MaxTurns:    30,
		MaxFailures: 3,
	}
	if diff := cmp.Diff(want, cfg); diff != "" {
		t.Errorf("Load (-quiere +da):\n%s", diff)
	}
}

func TestLoadOptional(t *testing.T) {
	fields := example()
	delete(fields, "espera_min")
	fields["red"] = []string{}
	fields["tope_vueltas"] = 12
	fields["fallos_max"] = 1
	fields["persona"] = "otra"
	fields["git_autor"] = map[string]string{"nombre": "Fábrica", "correo": "fabrica@example.com"}

	cfg, err := Load(writeJSON(t, fields))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Wait != 5*time.Minute {
		t.Errorf("Wait = %v, quiere el defecto 5m", cfg.Wait)
	}
	if cfg.Network == nil || len(cfg.Network) != 0 {
		t.Errorf("Network = %#v, quiere una lista vacía", cfg.Network)
	}
	if cfg.MaxTurns != 12 || cfg.MaxFailures != 1 || cfg.Person != "otra" {
		t.Errorf("MaxTurns, MaxFailures, Person = %d, %d, %q; quiere 12, 1, \"otra\"", cfg.MaxTurns, cfg.MaxFailures, cfg.Person)
	}
	if diff := cmp.Diff(&git.Author{Name: "Fábrica", Email: "fabrica@example.com"}, cfg.GitAuthor); diff != "" {
		t.Errorf("GitAuthor (-quiere +da):\n%s", diff)
	}
}

func TestLoadMissingRequired(t *testing.T) {
	for _, field := range []string{"repositorio", "token", "brain", "rama", "wiki", "planes", "red", "carpeta_trabajo"} {
		t.Run(field, func(t *testing.T) {
			fields := example()
			delete(fields, field)
			path := writeJSON(t, fields)
			_, err := Load(path)
			want := "leer configuración " + path + ": falta el campo obligatorio " + field
			if err == nil || err.Error() != want {
				t.Errorf("Load = %v, quiere %q", err, want)
			}
		})
	}
}

func TestLoadInvalid(t *testing.T) {
	tests := []struct {
		name  string
		field string
		value any
		want  string
	}{
		{"campo desconocido", "tope_vuelta", 10, `unknown field "tope_vuelta"`},
		{"repositorio sin barra", "repositorio", "a", `repositorio "a" no tiene la forma dueño/nombre`},
		{"repositorio sin nombre", "repositorio", "a/", `repositorio "a/" no tiene la forma dueño/nombre`},
		{"repositorio sin dueño", "repositorio", "/b", `repositorio "/b" no tiene la forma dueño/nombre`},
		{"repositorio con dos barras", "repositorio", "a/b/c", `repositorio "a/b/c" no tiene la forma dueño/nombre`},
		{"carpeta relativa", "carpeta_trabajo", "factorias/x", `carpeta_trabajo tiene que ser una ruta absoluta: "factorias/x"`},
		{"espera cero", "espera_min", 0, "espera_min tiene que ser mayor que 0: 0"},
		{"espera que desborda", "espera_min", 200000000, "espera_min es demasiado grande: 200000000"},
		{"tope negativo", "tope_vueltas", -1, "tope_vueltas tiene que ser mayor que 0: -1"},
		{"fallos cero", "fallos_max", 0, "fallos_max tiene que ser mayor que 0: 0"},
		{"autor sin correo", "git_autor", map[string]string{"nombre": "x"}, "git_autor necesita nombre y correo"},
		{"autor con campo desconocido", "git_autor", map[string]string{"nombre": "x", "email": "y"}, `unknown field "email"`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			fields := example()
			fields[tt.field] = tt.value
			path := writeJSON(t, fields)
			_, err := Load(path)
			if err == nil || !strings.HasPrefix(err.Error(), "leer configuración "+path+": ") || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("Load = %v, quiere un error con %q", err, tt.want)
			}
		})
	}
}

func TestLoadUnreadable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "no-existe.json")
	if _, err := Load(path); err == nil || !strings.HasPrefix(err.Error(), "leer configuración "+path+": ") {
		t.Errorf("Load = %v, quiere un error que empiece por «leer configuración %s: »", err, path)
	}
}

// Los errores de decodificación de json no arrastran el valor del token.
func TestLoadErrorsHideToken(t *testing.T) {
	tests := map[string]string{
		"token en un entero":        `{"tope_vueltas": "` + token + `"}`,
		"token en una lista":        `{"red": "` + token + `"}`,
		"token en un campo extraño": `{"clave": "` + token + `"}`,
		"token sin cerrar":          `{"token": "` + token,
		"token con escape inválido": `{"token": "` + token + `\q"}`,
		"token después del objeto":  `{} "` + token + `"`,
		"token como valor suelto":   `"` + token + `"`,
		"token sin comillas":        `{"token": ` + token + `}`,
		"token como git_autor":      `{"git_autor": "` + token + `"}`,
	}
	for name, content := range tests {
		t.Run(name, func(t *testing.T) {
			_, err := Load(writeFile(t, content))
			if err == nil {
				t.Fatal("Load no da error")
			}
			if strings.Contains(err.Error(), token) || strings.Contains(err.Error(), "ghp_") {
				t.Errorf("el error lleva el token: %v", err)
			}
		})
	}
}
