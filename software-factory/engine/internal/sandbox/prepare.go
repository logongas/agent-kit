package sandbox

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
)

// githubHosts son los que se deniegan en cada sandbox aunque la red los permita (especificación
// §8.2): el agente no puede leer el issue sin filtrar ni traer del remoto.
func githubHosts() []string {
	return []string{"github.com", "*.github.com", "*.githubusercontent.com", "api.github.com"}
}

func (s *sandboxes) SetTemplate(tag string) {
	s.template = tag
}

func (s *sandboxes) Prepare(ctx context.Context, name, branch, ref string) error {
	exists, err := s.Exists(ctx, name)
	if err != nil {
		return fmt.Errorf("preparar el sandbox %s: %w", name, err)
	}
	if exists {
		err = s.checkOurs(ctx, name)
	} else {
		err = s.create(ctx, name)
	}
	if err != nil {
		return fmt.Errorf("preparar el sandbox %s: %w", name, err)
	}
	err = s.setUp(ctx, name, branch, ref)
	if err != nil && !exists {
		// Todo o nada: un sandbox nuevo a medias no se queda.
		err = errors.Join(err, s.Remove(ctx, name))
	}
	if err != nil {
		return fmt.Errorf("preparar el sandbox %s: %w", name, err)
	}
	return nil
}

// checkOurs falla si el sandbox name, que existe, no es de la factoría: lleva su prefijo pero
// trabaja sobre otro clon (otro clon del mismo repositorio). No se toca.
func (s *sandboxes) checkOurs(ctx context.Context, name string) error {
	infos, err := s.Ours(ctx)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(infos, func(info Info) bool { return info.Name == name }) {
		return fmt.Errorf("existe un sandbox %s que no es de esta factoría: no se toca", name)
	}
	return nil
}

func (s *sandboxes) create(ctx context.Context, name string) error {
	if s.template == "" {
		return errors.New("crear el sandbox: no hay plantilla (falta SetTemplate)")
	}
	// --skills off: sbx monta por defecto en ~/.claude/skills un almacén de skills compartido de solo
	// lectura, donde Copy no podría poner los del Brain y se verían los de la persona.
	_, err := s.sbx(ctx, "create", "--clone", "--skills", "off", "--name", name, "-t", s.template,
		"--pull", "never", "--no-progress", "claude", s.workspace)
	return err
}

// setUp pone al sandbox name la red, las denegaciones de GitHub y la identidad que le falten, y
// deja su clon en branch, exactamente en ref.
func (s *sandboxes) setUp(ctx context.Context, name, branch, ref string) error {
	if err := s.network(ctx, name); err != nil {
		return err
	}
	if _, err := s.gitScript(ctx, name, "identidad y fetch de "+ref, setUpScript, ref); err != nil {
		return err
	}
	return s.ResetTo(ctx, name, branch, "FETCH_HEAD")
}

// network añade al sandbox name los hosts de la red y las denegaciones de GitHub que le falten.
func (s *sandboxes) network(ctx context.Context, name string) error {
	data, err := s.sbx(ctx, "policy", "ls", name, "--json")
	if err != nil {
		return err
	}
	rules, err := networkRules(data, name)
	if err != nil {
		return err
	}
	has := map[string][]string{} // por decisión, los recursos que ya tiene
	for _, r := range rules {
		has[r.Decision] = append(has[r.Decision], r.Resources...)
	}
	for _, host := range s.hosts {
		host = strings.ToLower(host)
		// sbx rechaza un allow del mismo recurso que un deny del mismo sandbox, y GitHub queda fuera
		// aunque la red lo pida.
		if slices.Contains(githubHosts(), host) || slices.Contains(has["allow"], host) {
			continue
		}
		if _, err := s.sbx(ctx, "policy", "allow", "network", "--sandbox", name, host); err != nil {
			return err
		}
	}
	for _, host := range githubHosts() {
		if slices.Contains(has["deny"], host) {
			continue
		}
		if _, err := s.sbx(ctx, "policy", "deny", "network", "--sandbox", name, host); err != nil {
			return err
		}
	}
	return nil
}
