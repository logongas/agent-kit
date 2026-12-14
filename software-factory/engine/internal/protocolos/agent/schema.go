package agent

import (
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

//go:embed schemas/*.v1.json
var schemas embed.FS

// phasesMarker es el hueco de la plantilla de decidir-fase donde va el enum de fase. Va entre
// comillas para que el fichero siga siendo JSON válido.
const phasesMarker = `"__FASES__"`

// Schema devuelve el esquema JSON del resultado de kind: el que se pasa a claude --json-schema y el
// que factory deja en esquemas/, junto a entrada.json. En el de decidir-fase, el enum de fase son phases
// más Humano, Terminado y Error.
func Schema(kind Kind, phases []string) ([]byte, error) {
	raw, err := schemas.ReadFile("schemas/" + string(kind) + ".v1.json")
	if err != nil {
		return nil, fmt.Errorf("sin esquema para el tipo de agente %q: %w", kind, err)
	}
	if kind != DecidePhase {
		return raw, nil
	}
	enum, err := json.Marshal(slices.Concat(phases, []string{"Humano", "Terminado", "Error"}))
	if err != nil {
		return nil, fmt.Errorf("enum de fases de %s: %w", kind, err)
	}
	return bytes.Replace(raw, []byte(phasesMarker), enum, 1), nil
}

// Decode valida raw con el esquema de kind y lo decodifica a T. El error de validación nombra el
// campo que falla.
func Decode[T any](kind Kind, phases []string, raw json.RawMessage) (T, error) {
	var out T
	sch, err := compile(kind, phases)
	if err != nil {
		return out, err
	}
	inst, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
	if err != nil {
		return out, fmt.Errorf("%s: %w", kind, err)
	}
	if err := sch.Validate(inst); err != nil {
		return out, fmt.Errorf("%s: %w", kind, err)
	}
	if kind == DecidePhase {
		if err := checkOneLineReason(inst); err != nil {
			return out, fmt.Errorf("%s: %w", kind, err)
		}
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, fmt.Errorf("%s: %w", kind, err)
	}
	return out, nil
}

func compile(kind Kind, phases []string) (*jsonschema.Schema, error) {
	raw, err := Schema(kind, phases)
	if err != nil {
		return nil, err
	}
	doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("esquema de %s: %w", kind, err)
	}
	url := "esquemas:///" + string(kind) + ".v1.json"
	c := jsonschema.NewCompiler()
	// Los esquemas no llevan $schema porque claude --json-schema lo rechaza: el draft lo fija aquí.
	c.DefaultDraft(jsonschema.Draft2020)
	if err := c.AddResource(url, doc); err != nil {
		return nil, fmt.Errorf("esquema de %s: %w", kind, err)
	}
	sch, err := c.Compile(url)
	if err != nil {
		return nil, fmt.Errorf("esquema de %s: %w", kind, err)
	}
	return sch, nil
}

// checkOneLineReason aplica la única regla de decidir-fase que no cabe en el esquema: motivo es de
// una sola línea, porque se le pasa tal cual al agente de fase. inst ya ha pasado el esquema.
func checkOneLineReason(inst any) error {
	obj, _ := inst.(map[string]any)
	reason, _ := obj["motivo"].(string)
	if strings.ContainsAny(reason, "\r\n") {
		return errors.New("'/motivo' tiene que ser de una sola línea")
	}
	return nil
}
