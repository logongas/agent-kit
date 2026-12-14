//go:build integration

package agentsandbox_test

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// La prueba de integración lanza agent-sandbox.sh de verdad, con Haiku (gasta cuota). Se lanza con
//
//	SF_IT_AGENTSANDBOX=1 go test -tags integration -run Integration ./engine/internal/integraciones/agentsandbox/...
//
// y necesita que «agent-sandbox.sh setup --check» salga con 0.
const (
	itSkill = `---
name: sf-it-prueba
description: Skill de la prueba de integración de la Software Factory.
---

Lee el fichero JSON $ARGUMENTS, que tiene el campo «palabra». Haz exactamente esto, sin preguntar nada:

1. Crea en la carpeta actual el fichero resultado.txt con esa palabra y un salto de línea.
2. Lanza «git add resultado.txt» y «git commit -m "prueba: escribe resultado"». No hagas push ni más commits.
3. Entrega la salida estructurada con «palabra» (la que has leído) y «fichero» («resultado.txt»).
`
	itSchema = `{"type": "object", "properties": {"palabra": {"type": "string"}, "fichero": {"type": "string"}},
"required": ["palabra", "fichero"], "additionalProperties": false}`
	itWord    = "girasol-4821"
	itSubject = "prueba: escribe resultado"
	itAuthor  = "Fábrica de pruebas"
	itEmail   = "fabrica@example.com"
)

// Las pruebas lanzan git real: sin quitar antes las variables heredadas, un go test lanzado desde
// un gancho de git haría commits en ese repositorio.
func TestMain(m *testing.M) {
	if _, err := git.ClearInheritedRepo(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	os.Exit(m.Run())
}

// itIdentity es la identidad de git de los commits, los de la prueba y los del agente.
func itIdentity() []string {
	return []string{
		"GIT_AUTHOR_NAME=" + itAuthor, "GIT_AUTHOR_EMAIL=" + itEmail,
		"GIT_COMMITTER_NAME=" + itAuthor, "GIT_COMMITTER_EMAIL=" + itEmail,
	}
}

// itGit lanza git en dir, sin la configuración de la persona, y devuelve su salida.
func itGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	res, err := proc.New().Run(t.Context(), proc.Cmd{
		Name: "git", Args: args, Dir: dir, Limit: time.Minute,
		Env: append(itIdentity(), "GIT_CONFIG_GLOBAL=/dev/null", "GIT_CONFIG_NOSYSTEM=1"),
	})
	if err != nil {
		t.Fatalf("git %v: %v: %s", args, err, res.Stderr)
	}
	return strings.TrimSpace(string(res.Stdout))
}

func itWrite(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

// itSpec prepara en root un worktree de git con un commit, el skill de prueba, su entrada y el
// esquema.
func itSpec(t *testing.T, root string) agentsandbox.RunSpec {
	t.Helper()
	repo, worktree := filepath.Join(root, "repo"), filepath.Join(root, "worktree")
	itWrite(t, filepath.Join(repo, "README.md"), "prueba\n")
	itGit(t, repo, "init", "-q", "-b", "main")
	itGit(t, repo, "add", "-A")
	itGit(t, repo, "commit", "-q", "-m", "inicio")
	itGit(t, repo, "worktree", "add", "-q", "-b", "prueba", worktree)

	skills, input := filepath.Join(root, "skills"), filepath.Join(root, "entrada")
	itWrite(t, filepath.Join(skills, "sf-it-prueba", "SKILL.md"), itSkill)
	itWrite(t, filepath.Join(input, "entrada.json"), `{"palabra": "`+itWord+`"}`)
	itWrite(t, filepath.Join(input, "esquema.json"), itSchema)
	return agentsandbox.RunSpec{
		Project:    worktree,
		Output:     filepath.Join(root, "salida"),
		Log:        t.Output(),
		Prompt:     "/sf-it-prueba " + filepath.Join(input, "entrada.json"),
		Model:      "haiku",
		Timeout:    4 * time.Minute,
		Skills:     []string{skills},
		Mounts:     []string{input},
		JSONSchema: filepath.Join(input, "esquema.json"),
		Env:        itIdentity(),
	}
}

func TestIntegrationRun(t *testing.T) {
	if os.Getenv("SF_IT_AGENTSANDBOX") != "1" {
		t.Skip("sin SF_IT_AGENTSANDBOX=1")
	}
	// git da las rutas de los worktrees sin enlaces simbólicos.
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s := itSpec(t, root)
	base := itGit(t, s.Project, "rev-parse", "HEAD")
	c := agentsandbox.New(proc.New(), agentsandbox.Config{})
	if err := c.CheckSetup(t.Context()); err != nil {
		t.Fatal(err)
	}

	got, err := c.Run(t.Context(), s)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != agentsandbox.StatusCompleted || got.IsError {
		t.Fatalf("Status = %q, IsError = %v: %s %s", got.Status, got.IsError, got.Error, got.FinalMessage)
	}
	wantStructuredOutput(t, got)
	wantCommit(t, s.Project, base, got)
}

func wantStructuredOutput(t *testing.T, got agentsandbox.RunResult) {
	t.Helper()
	var out struct {
		Palabra string `json:"palabra"`
		Fichero string `json:"fichero"`
	}
	if err := json.Unmarshal(got.StructuredOutput, &out); err != nil {
		t.Fatalf("StructuredOutput = %q: %v", got.StructuredOutput, err)
	}
	if out.Palabra != itWord || out.Fichero != "resultado.txt" {
		t.Errorf("StructuredOutput = %s", got.StructuredOutput)
	}
}

// wantCommit comprueba que el agente ha hecho en worktree, sobre base, el commit del skill, con la
// identidad de RunSpec.Env, y que got lo cuenta.
func wantCommit(t *testing.T, worktree, base string, got agentsandbox.RunResult) {
	t.Helper()
	head := itGit(t, worktree, "rev-parse", "HEAD")
	if got.GitCommit != base || got.GitCommitEnd != head {
		t.Errorf("git = %s..%s; quiere %s..%s", got.GitCommit, got.GitCommitEnd, base, head)
	}
	if len(got.Commits) != 1 || got.Commits[0] != (agentsandbox.Commit{SHA: head, Subject: itSubject}) {
		t.Errorf("Commits = %v; quiere el %s %q", got.Commits, head, itSubject)
	}
	identity := itAuthor + " <" + itEmail + ">"
	if who := itGit(t, worktree, "log", "-1", "--format=%an <%ae>"); who != identity {
		t.Errorf("autor = %q; quiere %q", who, identity)
	}
	if content := itGit(t, worktree, "show", "HEAD:resultado.txt"); content != itWord {
		t.Errorf("resultado.txt = %q; quiere %q", content, itWord)
	}
}
