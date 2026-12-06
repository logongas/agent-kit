package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

// Config es la configuración de una factoría.
type Config struct {
	Repo        github.Repo
	Token       secret.Secret
	Brain       string
	DevBranch   string
	Wiki        string
	Plans       string
	Network     []string
	Dir         string
	Wait        time.Duration // sin candidatos y entre reintentos de las comprobaciones que esperan
	MaxTurns    int           // vueltas buenas desde la última respuesta antes de la ronda del tope
	MaxFailures int           // fallos seguidos antes de la ronda fallos
	Person      string        // vacío: la cuenta del token (lo completa factory al arrancar)
	GitAuthor   *git.Author   // nil: la cuenta del token
}

const (
	defaultWaitMin     = 5
	defaultMaxTurns    = 30
	defaultMaxFailures = 3
)

// file es el JSON tal como viene. Los punteros distinguen un campo que falta de uno que vale cero.
type file struct {
	Repo        string        `json:"repositorio"`
	Token       secret.Secret `json:"token"`
	Brain       string        `json:"brain"`
	DevBranch   string        `json:"rama"`
	Wiki        string        `json:"wiki"`
	Plans       string        `json:"planes"`
	Network     []string      `json:"red"`
	Dir         string        `json:"carpeta_trabajo"`
	WaitMin     *int          `json:"espera_min"`
	MaxTurns    *int          `json:"tope_vueltas"`
	MaxFailures *int          `json:"fallos_max"`
	Person      string        `json:"persona"`
	GitAuthor   *git.Author   `json:"git_autor"`
}

// Load lee la configuración de path, la valida y completa los valores por defecto.
func Load(path string) (Config, error) {
	cfg, err := load(path)
	if err != nil {
		return Config{}, fmt.Errorf("leer configuración %s: %w", path, err)
	}
	return cfg, nil
}

func load(path string) (Config, error) {
	// La ruta la da la persona con --config; Clean es lo que gosec (G304) acepta para leerla.
	data, err := os.ReadFile(filepath.Clean(path))
	if err != nil {
		return Config{}, err
	}
	// Un campo desconocido es un error: una errata en un campo opcional pasaría desapercibida
	// con el valor por defecto.
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	var f file
	if err := dec.Decode(&f); err != nil {
		return Config{}, fmt.Errorf("decodificar: %w", err)
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return Config{}, errors.New("decodificar: hay contenido después del objeto")
	}
	return f.config()
}

func (f *file) config() (Config, error) {
	if err := f.checkRequired(); err != nil {
		return Config{}, err
	}
	repo, err := parseRepo(f.Repo)
	if err != nil {
		return Config{}, err
	}
	if !filepath.IsAbs(f.Dir) {
		return Config{}, fmt.Errorf("carpeta_trabajo tiene que ser una ruta absoluta: %q", f.Dir)
	}
	cfg := Config{
		Repo:      repo,
		Token:     f.Token,
		Brain:     f.Brain,
		DevBranch: f.DevBranch,
		Wiki:      f.Wiki,
		Plans:     f.Plans,
		Network:   f.Network,
		Dir:       f.Dir,
		Person:    f.Person,
		GitAuthor: f.GitAuthor,
	}
	waitMin, err := positive("espera_min", f.WaitMin, defaultWaitMin)
	if err != nil {
		return Config{}, err
	}
	cfg.Wait = time.Duration(waitMin) * time.Minute
	if cfg.Wait/time.Minute != time.Duration(waitMin) {
		return Config{}, fmt.Errorf("espera_min es demasiado grande: %d", waitMin)
	}
	if cfg.MaxTurns, err = positive("tope_vueltas", f.MaxTurns, defaultMaxTurns); err != nil {
		return Config{}, err
	}
	if cfg.MaxFailures, err = positive("fallos_max", f.MaxFailures, defaultMaxFailures); err != nil {
		return Config{}, err
	}
	if a := f.GitAuthor; a != nil && (a.Name == "" || a.Email == "") {
		return Config{}, errors.New("git_autor necesita nombre y correo")
	}
	return cfg, nil
}

func (f *file) checkRequired() error {
	required := []struct {
		name    string
		missing bool
	}{
		{"repositorio", f.Repo == ""},
		{"token", f.Token == ""},
		{"brain", f.Brain == ""},
		{"rama", f.DevBranch == ""},
		{"wiki", f.Wiki == ""},
		{"planes", f.Plans == ""},
		// Una lista vacía vale (los sandboxes solo llegan a lo que deja sbx); lo que falta es el campo.
		{"red", f.Network == nil},
		{"carpeta_trabajo", f.Dir == ""},
	}
	for _, r := range required {
		if r.missing {
			return fmt.Errorf("falta el campo obligatorio %s", r.name)
		}
	}
	return nil
}

func parseRepo(s string) (github.Repo, error) {
	owner, name, ok := strings.Cut(s, "/")
	if !ok || owner == "" || name == "" || strings.Contains(name, "/") {
		return github.Repo{}, fmt.Errorf("repositorio %q no tiene la forma dueño/nombre", s)
	}
	return github.Repo{Owner: owner, Name: name}, nil
}

// positive devuelve def si el campo no viene; si viene, tiene que ser mayor que 0.
func positive(name string, v *int, def int) (int, error) {
	if v == nil {
		return def, nil
	}
	if *v <= 0 {
		return 0, fmt.Errorf("%s tiene que ser mayor que 0: %d", name, *v)
	}
	return *v, nil
}
