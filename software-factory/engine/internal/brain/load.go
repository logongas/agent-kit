package brain

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"slices"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
)

// Spec es cómo se lanza un tipo de agente: su skill, su modelo (--model) y su tiempo máximo.
type Spec struct {
	Skill   string
	Model   string
	Timeout time.Duration
}

type brain struct {
	name          string
	phases        []string
	agents        map[agent.Kind]Spec
	verifyTimeout time.Duration
	fsys          fs.FS
}

var _ Brain = (*brain)(nil)

// phaseMarker es el hueco del skill que se sustituye por el Slug de la fase
// (do-factory-fase-{fase}).
const phaseMarker = "{fase}"

// manifest es brain.json tal como viene (especificación §4.2).
type manifest struct {
	Name           string                    `json:"nombre"`
	Phases         []string                  `json:"fases"`
	Agents         map[agent.Kind]agentEntry `json:"agentes"`
	VerifyTimeoutS int                       `json:"verificar_timeout_s"`
}

type agentEntry struct {
	Skill    string `json:"skill"`
	Model    string `json:"modelo"`
	TimeoutS int    `json:"timeout_s"`
}

// Load lee brain.json de fsys y comprueba que el Brain se puede usar: sus fases, sus cinco tipos de
// agente, que sus skills existen y que tiene plantilla/Dockerfile. El error dice qué falla.
func Load(fsys fs.FS) (Brain, error) {
	b, err := load(fsys)
	if err != nil {
		return nil, fmt.Errorf("cargar el Brain: %w", err)
	}
	return b, nil
}

func load(fsys fs.FS) (*brain, error) {
	data, err := fs.ReadFile(fsys, "brain.json")
	if err != nil {
		return nil, err
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	var m manifest
	if err := dec.Decode(&m); err != nil {
		return nil, fmt.Errorf("brain.json: %w", err)
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return nil, errors.New("brain.json: hay contenido después del objeto")
	}
	if m.Name == "" {
		return nil, errors.New("brain.json no tiene nombre")
	}
	if err := checkPhases(m.Phases); err != nil {
		return nil, err
	}
	agents, err := agentSpecs(m.Agents)
	if err != nil {
		return nil, err
	}
	if m.VerifyTimeoutS <= 0 {
		return nil, errors.New("verificar_timeout_s tiene que ser mayor que 0")
	}
	b := &brain{
		name:          m.Name,
		phases:        m.Phases,
		agents:        agents,
		verifyTimeout: time.Duration(m.VerifyTimeoutS) * time.Second,
		fsys:          fsys,
	}
	if err := b.checkSkills(); err != nil {
		return nil, err
	}
	if _, err := fs.Stat(fsys, "plantilla/Dockerfile"); err != nil {
		return nil, fmt.Errorf("falta plantilla/Dockerfile: %w", err)
	}
	return b, nil
}

// checkPhases compara las fases por su Slug, que da su skill: dos fases que solo cambian en
// mayúsculas, acentos o signos chocarían en el skill, y con una columna reservada confundirían a
// quien mira el tablero.
func checkPhases(phases []string) error {
	if len(phases) == 0 {
		return errors.New("no hay fases")
	}
	reserved := map[string]string{}
	for _, r := range []string{"Backlog", "Pendiente", "Humano", "Respondido", "Hecho", "Terminado", "Error", "Fusionando"} {
		reserved[Slug(r)] = r
	}
	seen := map[string]string{}
	for _, p := range phases {
		slug := Slug(p)
		switch {
		case slug == "":
			return fmt.Errorf("la fase %q no tiene letras ni cifras para su nombre", p)
		case reserved[slug] != "":
			return fmt.Errorf("la fase %q usa el nombre reservado %q", p, reserved[slug])
		case seen[slug] != "":
			return fmt.Errorf("las fases %q y %q dan el mismo nombre %q", seen[slug], p, slug)
		}
		seen[slug] = p
	}
	return nil
}

func agentSpecs(entries map[agent.Kind]agentEntry) (map[agent.Kind]Spec, error) {
	for kind := range entries {
		if !slices.Contains(agent.Kinds(), kind) {
			return nil, fmt.Errorf("el agente %s no es de ningún tipo conocido", kind)
		}
	}
	specs := make(map[agent.Kind]Spec, len(entries))
	for _, kind := range agent.Kinds() {
		e, ok := entries[kind]
		switch {
		case !ok:
			return nil, fmt.Errorf("falta el agente %s", kind)
		case e.Skill == "":
			return nil, fmt.Errorf("el agente %s no tiene skill", kind)
		case e.Model == "":
			return nil, fmt.Errorf("el agente %s no tiene modelo", kind)
		case e.TimeoutS <= 0:
			return nil, fmt.Errorf("el timeout_s del agente %s tiene que ser mayor que 0", kind)
		}
		specs[kind] = Spec{Skill: e.Skill, Model: e.Model, Timeout: time.Duration(e.TimeoutS) * time.Second}
	}
	return specs, nil
}

// checkSkills comprueba que existe el SKILL.md de cada agente; si el skill lleva {fase}, el de
// cada fase. Solo el agente fase recibe una fase: en los demás, {fase} daría un skill sin ella.
func (b *brain) checkSkills() error {
	for _, kind := range agent.Kinds() {
		phases := []string{""}
		if strings.Contains(b.agents[kind].Skill, phaseMarker) {
			if kind != agent.Phase {
				return fmt.Errorf("el skill del agente %s lleva %s y solo lo puede llevar el de %s", kind, phaseMarker, agent.Phase)
			}
			phases = b.phases
		}
		for _, p := range phases {
			skill := b.Agent(kind, p).Skill
			// Sin path.Join: un skill con .. no es una ruta válida de fs.FS y falla aquí, en vez de
			// salir de skills/.
			if _, err := fs.Stat(b.fsys, "skills/"+skill+"/SKILL.md"); err != nil {
				return fmt.Errorf("el skill %s del agente %s: %w", skill, kind, err)
			}
		}
	}
	return nil
}

func (b *brain) Name() string { return b.name }

func (b *brain) Phases() []string { return slices.Clone(b.phases) }

func (b *brain) VerifyTimeout() time.Duration { return b.verifyTimeout }

func (b *brain) Agent(kind agent.Kind, phase string) Spec {
	spec := b.agents[kind]
	spec.Skill = strings.ReplaceAll(spec.Skill, phaseMarker, Slug(phase))
	return spec
}

func (b *brain) IsPhase(name string) bool { return slices.Contains(b.phases, name) }
