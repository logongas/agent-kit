package sandbox

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
)

// Info es un sandbox de sbx ls.
type Info struct {
	Name       string
	Workspaces []string // la ruta del clon en el host, que con --clone es también la del clon dentro del sandbox
	Running    bool
}

// parseList lee la salida de sbx ls --json.
func parseList(data []byte) ([]Info, error) {
	var listed []struct {
		Name       string   `json:"name"`
		Status     string   `json:"status"`
		Workspaces []string `json:"workspaces"`
	}
	if err := json.Unmarshal(data, &listed); err != nil {
		return nil, fmt.Errorf("leer sbx ls --json: %w: %w", ErrUnavailable, err)
	}
	infos := make([]Info, 0, len(listed))
	for _, l := range listed {
		infos = append(infos, Info{Name: l.Name, Workspaces: l.Workspaces, Running: l.Status == "running"})
	}
	return infos, nil
}

// ours devuelve, de la salida de sbx ls --json, los sandboxes con prefix y con workspace como
// primer workspace.
func ours(data []byte, prefix, workspace string) ([]Info, error) {
	all, err := parseList(data)
	if err != nil {
		return nil, err
	}
	var found []Info
	for _, info := range all {
		if strings.HasPrefix(info.Name, prefix) && len(info.Workspaces) > 0 &&
			filepath.Clean(info.Workspaces[0]) == filepath.Clean(workspace) {
			found = append(found, info)
		}
	}
	return found, nil
}

// rule es una regla de red añadida a un sandbox.
type rule struct {
	ID        string
	Decision  string   // allow o deny
	Resources []string // sbx los guarda en minúsculas
}

// networkRules devuelve, de la salida de sbx policy ls --json (la global o la de name), las reglas
// de red añadidas al sandbox name. Las que no son editables son del kit de sbx y no se tocan.
func networkRules(data []byte, name string) ([]rule, error) {
	var policy struct {
		Rules []struct {
			ID           string   `json:"id"`
			AppliesTo    string   `json:"applies_to"`
			ResourceType string   `json:"resource_type"`
			Decision     string   `json:"decision"`
			Resources    []string `json:"resources"`
			Editable     bool     `json:"editable"`
		} `json:"rules"`
	}
	if err := json.Unmarshal(data, &policy); err != nil {
		return nil, fmt.Errorf("leer sbx policy ls --json: %w: %w", ErrUnavailable, err)
	}
	var rules []rule
	for _, r := range policy.Rules {
		if r.AppliesTo == "sandbox:"+name && r.ResourceType == "network" && r.Editable {
			rules = append(rules, rule{ID: r.ID, Decision: r.Decision, Resources: r.Resources})
		}
	}
	return rules, nil
}
