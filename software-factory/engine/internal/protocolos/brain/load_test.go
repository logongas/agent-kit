package brain

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
)

// validManifest es un brain.json válido; cada caso inválido lo cambia.
func validManifest() map[string]any {
	entry := func(skill, model string, timeout int) map[string]any {
		return map[string]any{"skill": skill, "modelo": model, "timeout_s": timeout}
	}
	return map[string]any{
		"nombre": "prueba",
		"fases":  []any{"Planeando", "Creando tests"},
		"agentes": map[string]any{
			"decidir-fase":      entry("do-factory-siguiente-fase", "sonnet", 900),
			"fase":              entry("do-factory-fase-{fase}", "opus", 7200),
			"fusionar":          entry("do-factory-fusionar", "opus", 3600),
			"respuestas-dudas":  entry("do-factory-dudas", "opus", 1800),
			"respuestas-cerrar": entry("do-factory-cerrar", "opus", 1800),
		},
		"verificar_timeout_s": 3600,
	}
}

// brainFS monta un Brain con manifest y los skills que pide validManifest.
func brainFS(t *testing.T, manifest map[string]any) fstest.MapFS {
	t.Helper()
	data, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	fsys := fstest.MapFS{"brain.json": {Data: data}}
	for _, skill := range []string{
		"do-factory-siguiente-fase", "do-factory-fase-planeando", "do-factory-fase-creando-tests",
		"do-factory-fusionar", "do-factory-dudas", "do-factory-cerrar",
	} {
		fsys["skills/"+skill+"/SKILL.md"] = &fstest.MapFile{Data: []byte("# " + skill + "\n")}
	}
	return fsys
}

func agentOf(m map[string]any, kind agent.Kind) map[string]any {
	return m["agentes"].(map[string]any)[string(kind)].(map[string]any)
}

func TestLoadValid(t *testing.T) {
	b, err := Load(brainFS(t, validManifest()))
	if err != nil {
		t.Fatal(err)
	}
	if b.Name() != "prueba" {
		t.Errorf("Name = %q", b.Name())
	}
	if want := []string{"Planeando", "Creando tests"}; !slices.Equal(b.Phases(), want) {
		t.Errorf("Phases = %q, quiero %q", b.Phases(), want)
	}
	if b.VerifyTimeout() != time.Hour {
		t.Errorf("VerifyTimeout = %v", b.VerifyTimeout())
	}
	want := Spec{Skill: "do-factory-fase-creando-tests", Model: "opus", Timeout: 2 * time.Hour}
	if got := b.Agent(agent.Phase, "Creando tests"); got != want {
		t.Errorf("Agent(fase, Creando tests) = %+v, quiero %+v", got, want)
	}
	want = Spec{Skill: "do-factory-siguiente-fase", Model: "sonnet", Timeout: 15 * time.Minute}
	if got := b.Agent(agent.DecidePhase, ""); got != want {
		t.Errorf("Agent(decidir-fase) = %+v, quiero %+v", got, want)
	}
	for name, want := range map[string]bool{"Planeando": true, "Creando tests": true, "planeando": false, "Hecho": false} {
		if got := b.IsPhase(name); got != want {
			t.Errorf("IsPhase(%q) = %v", name, got)
		}
	}
	b.Phases()[0] = "Cambiada"
	if b.Phases()[0] != "Planeando" {
		t.Error("cambiar lo que devuelve Phases cambia el Brain")
	}
}

// FS es la carpeta entera del Brain, con los subagentes: de ella salen los skills de los agentes.
func TestFS(t *testing.T) {
	fsys := brainFS(t, validManifest())
	fsys["agents/revisor.md"] = &fstest.MapFile{Data: []byte("# revisor\n")}
	b, err := Load(fsys)
	if err != nil {
		t.Fatal(err)
	}
	if err := fstest.TestFS(b.FS(), "brain.json", "skills/do-factory-fusionar/SKILL.md", "agents/revisor.md"); err != nil {
		t.Error(err)
	}
}

type invalidCase struct {
	name     string
	manifest func(m map[string]any)
	files    func(fsys fstest.MapFS)
	want     string // parte del error
}

// invalidCases son Brains que Load tiene que rechazar: cada uno cambia el manifiesto o los ficheros
// del Brain válido.
func invalidCases() []invalidCase {
	return []invalidCase{
		{name: "sin brain.json", files: func(fsys fstest.MapFS) { delete(fsys, "brain.json") }, want: "brain.json"},
		{name: "contenido después del objeto", files: func(fsys fstest.MapFS) {
			fsys["brain.json"].Data = append(fsys["brain.json"].Data, " {}"...)
		}, want: "contenido después del objeto"},
		{name: "campo desconocido", manifest: func(m map[string]any) { m["fase"] = "x" }, want: `unknown field "fase"`},
		{name: "sin nombre", manifest: func(m map[string]any) { delete(m, "nombre") }, want: "no tiene nombre"},
		{name: "sin fases", manifest: func(m map[string]any) { m["fases"] = []any{} }, want: "no hay fases"},
		{name: "fase repetida", manifest: func(m map[string]any) {
			m["fases"] = []any{"Planeando", "Creando tests", "Planeando"}
		}, want: `"Planeando" y "Planeando"`},
		{name: "fases con el mismo slug", manifest: func(m map[string]any) {
			m["fases"] = []any{"Creando tests", "Creando Tests"}
		}, want: `"Creando tests" y "Creando Tests" dan el mismo nombre "creando-tests"`},
		{name: "fase reservada", manifest: func(m map[string]any) {
			m["fases"] = []any{"Planeando", "Fusionando"}
		}, want: `"Fusionando" usa el nombre reservado`},
		{name: "fase reservada en minúsculas", manifest: func(m map[string]any) {
			m["fases"] = []any{"hecho"}
		}, want: `"hecho" usa el nombre reservado "Hecho"`},
		{name: "fase sin letras", manifest: func(m map[string]any) { m["fases"] = []any{"¿?"} }, want: "no tiene letras"},
		{name: "falta un agente", manifest: func(m map[string]any) {
			delete(m["agentes"].(map[string]any), "fusionar")
		}, want: "falta el agente fusionar"},
		{name: "agente desconocido", manifest: func(m map[string]any) {
			m["agentes"].(map[string]any)["conflictos"] = agentOf(m, agent.Merge)
		}, want: "conflictos no es de ningún tipo"},
		{name: "agente sin skill", manifest: func(m map[string]any) {
			delete(agentOf(m, agent.AnswersClose), "skill")
		}, want: "respuestas-cerrar no tiene skill"},
		{name: "agente sin modelo", manifest: func(m map[string]any) {
			agentOf(m, agent.DecidePhase)["modelo"] = ""
		}, want: "decidir-fase no tiene modelo"},
		{name: "timeout_s 0", manifest: func(m map[string]any) {
			agentOf(m, agent.AnswersDoubts)["timeout_s"] = 0
		}, want: "timeout_s del agente respuestas-dudas"},
		{name: "timeout_s negativo", manifest: func(m map[string]any) {
			agentOf(m, agent.Phase)["timeout_s"] = -1
		}, want: "timeout_s del agente fase"},
		{name: "verificar_timeout_s 0", manifest: func(m map[string]any) {
			m["verificar_timeout_s"] = 0
		}, want: "verificar_timeout_s"},
		{name: "{fase} fuera del agente fase", manifest: func(m map[string]any) {
			agentOf(m, agent.Merge)["skill"] = "do-factory-fase-{fase}"
		}, want: "fusionar lleva {fase}"},
		{name: "skill que no existe", manifest: func(m map[string]any) {
			agentOf(m, agent.Merge)["skill"] = "do-factory-conflictos"
		}, want: "do-factory-conflictos del agente fusionar"},
		{name: "skill con {fase} al que le falta una fase", manifest: func(m map[string]any) {
			m["fases"] = []any{"Planeando", "Añadir ArchUnit", "Creando tests"}
		}, want: "do-factory-fase-anadir-archunit del agente fase"},
		{
			name:     "skill fuera de skills/",
			manifest: func(m map[string]any) { agentOf(m, agent.Merge)["skill"] = "../fuera" },
			files:    func(fsys fstest.MapFS) { fsys["fuera/SKILL.md"] = &fstest.MapFile{} },
			want:     "../fuera del agente fusionar",
		},
	}
}

func TestLoadInvalid(t *testing.T) {
	for _, c := range invalidCases() {
		t.Run(c.name, func(t *testing.T) {
			m := validManifest()
			if c.manifest != nil {
				c.manifest(m)
			}
			fsys := brainFS(t, m)
			if c.files != nil {
				c.files(fsys)
			}
			b, err := Load(fsys)
			if err == nil {
				t.Fatalf("Load = %v, nil; quiero un error con %q", b, c.want)
			}
			if !strings.Contains(err.Error(), c.want) {
				t.Errorf("Load: %v; quiero un error con %q", err, c.want)
			}
		})
	}
}
