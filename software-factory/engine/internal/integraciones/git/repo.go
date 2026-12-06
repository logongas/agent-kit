package git

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

// Límites de cada orden git: las órdenes son cortas, y git limpia sus ficheros
// de bloqueo enseguida tras SIGTERM.
const (
	cmdLimit = 5 * time.Minute
	cmdGrace = 10 * time.Second
)

type repo struct {
	run proc.Runner
	dir string
	dev string
	env []string
}

var _ Repo = (*repo)(nil)

// Runner es el proc.Runner con el que git lanza sus órdenes: quien abre o clona un repositorio con
// Open y Clone no necesita importar proc solo para pasarlo.
type Runner = proc.Runner

// Token es el secret.Secret con el que git habla con GitHub: quien abre o clona un repositorio con
// Open y Clone no necesita importar secret solo para pasarlo.
type Token = secret.Secret

// Commit es un commit de Log.
type Commit struct{ SHA, Subject string }

// Open devuelve el Repo del clon que ya hay en dir, una ruta absoluta. dev es la rama de desarrollo
// ("rama"): la única rama local del clon.
func Open(run Runner, dir, dev string, token Token, author Author) Repo {
	return newRepo(run, dir, dev, token, author)
}

// Clone clona url en dir, una ruta absoluta, dejando dev como única rama local (las demás quedan
// como origin/*) y devuelve su Repo. La URL queda tal cual como la de origin: no puede llevar
// credenciales. Un fallo de red o de autenticación es *RemoteError.
func Clone(ctx context.Context, run Runner, url, dir, dev string, token Token, author Author) (Repo, error) {
	r := newRepo(run, dir, dev, token, author)
	// Sin --single-branch: el refspec de origin sigue trayendo todas las ramas, y la rama por
	// defecto de GitHub no queda como rama local.
	if _, err := r.exec(ctx, "", true, "clone", "--branch", dev, "--", url, dir); err != nil {
		return nil, err
	}
	return r, nil
}

func newRepo(run proc.Runner, dir, dev string, token secret.Secret, author Author) *repo {
	// Con el techo en la carpeta de dir, git no sale del clon a buscar un repositorio: con un .git
	// roto (sin HEAD, a medio borrar) seguiría subiendo, y si la carpeta de trabajo está dentro de
	// otro repositorio, las órdenes irían a ese.
	env := append(environment(token, author), "GIT_CEILING_DIRECTORIES="+filepath.Dir(dir))
	return &repo{run: run, dir: dir, dev: dev, env: env}
}

// environment es el entorno de cada orden:
//   - el token, como cabecera solo para github.com (ver doc.go);
//   - no se lee la configuración de la persona, con la que corre el Engine: solo cuentan el
//     .git/config del clon y este entorno. Su credential.helper (o un GIT_ASKPASS heredado, como
//     el de la terminal de VS Code) subiría como la persona cuando GitHub rechaza el token, y sus
//     ganchos, firma, autocrlf o insteadOf cambiarían lo que hace git. ~/.config/git/ignore y
//     attributes no son configuración, sino el valor por defecto de core.excludesFile y
//     core.attributesFile: se apagan aparte. Con GIT_ASKPASS vacía git no prueba core.askPass ni
//     SSH_ASKPASS. GIT_CONFIG_PARAMETERS vacía quita la configuración que pasa un git -c que
//     lance el Engine. El proxy y la CA solo llegan por el entorno (https_proxy, GIT_SSL_CAINFO);
//   - sin terminal a la que preguntar;
//   - con los mensajes en inglés, porque los errores se clasifican por su texto.
func environment(token secret.Secret, author Author) []string {
	auth := base64.StdEncoding.EncodeToString([]byte("x-access-token:" + token.Reveal()))
	return []string{
		"LC_ALL=C",
		"GIT_CONFIG_GLOBAL=/dev/null",
		"GIT_CONFIG_NOSYSTEM=1",
		"GIT_CONFIG_PARAMETERS=",
		"GIT_CONFIG_COUNT=3",
		"GIT_CONFIG_KEY_0=http.https://github.com/.extraheader",
		"GIT_CONFIG_VALUE_0=Authorization: Basic " + auth,
		"GIT_CONFIG_KEY_1=core.excludesFile",
		"GIT_CONFIG_VALUE_1=/dev/null",
		"GIT_CONFIG_KEY_2=core.attributesFile",
		"GIT_CONFIG_VALUE_2=/dev/null",
		"GIT_TERMINAL_PROMPT=0",
		"GIT_ASKPASS=",
		"GIT_AUTHOR_NAME=" + author.Name,
		"GIT_AUTHOR_EMAIL=" + author.Email,
		"GIT_COMMITTER_NAME=" + author.Name,
		"GIT_COMMITTER_EMAIL=" + author.Email,
	}
}

// git lanza una orden git local en el clon y devuelve su salida.
func (r *repo) git(ctx context.Context, args ...string) ([]byte, error) {
	return r.exec(ctx, r.dir, false, args...)
}

// remote lanza en el clon una orden git que habla con un remoto: sus fallos de red o de
// autenticación son *RemoteError.
func (r *repo) remote(ctx context.Context, args ...string) ([]byte, error) {
	return r.exec(ctx, r.dir, true, args...)
}

func (r *repo) exec(ctx context.Context, dir string, talksToRemote bool, args ...string) ([]byte, error) {
	res, err := r.runGit(ctx, dir, args...)
	if err != nil {
		return nil, cmdError(command(args), talksToRemote, res, err)
	}
	return res.Stdout, nil
}

// runGit lanza git y devuelve el Result y el error de proc tal cual, para quien tiene que mirar el
// código de salida o stderr entero antes de dar contexto al error.
func (r *repo) runGit(ctx context.Context, dir string, args ...string) (proc.Result, error) {
	if err := checkNotInherited(); err != nil {
		return proc.Result{}, err
	}
	return r.run.Run(ctx, proc.Cmd{
		Name: "git", Args: args, Dir: dir, Env: r.env, Limit: cmdLimit, Grace: cmdGrace,
	})
}

// command es la orden para los errores, sin el entorno.
func command(args []string) string {
	return "git " + strings.Join(args, " ")
}

func (r *repo) Fetch(ctx context.Context, remote string, refspecs ...string) error {
	_, err := r.remote(ctx, append([]string{"fetch", "--prune", remote}, refspecs...)...)
	return err
}

func (r *repo) OriginURL(ctx context.Context) (string, error) {
	// Con --local, fuera de un repositorio da 128 y no 1: el 1 es solo la clave que no está.
	out, err := r.git(ctx, "config", "--local", "--get", "remote.origin.url")
	if isExit1(err) {
		return "", fmt.Errorf("el clon no tiene remoto origin: %w", err)
	}
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

func (r *repo) RevParse(ctx context.Context, rev string) (string, error) {
	out, err := r.git(ctx, "rev-parse", "--verify", rev+"^{commit}")
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

func (r *repo) IsAncestor(ctx context.Context, a, b string) (bool, error) {
	_, err := r.git(ctx, "merge-base", "--is-ancestor", a, b)
	if isExit1(err) {
		return false, nil
	}
	return err == nil, err
}

func (r *repo) HasCommit(ctx context.Context, rev string) (bool, error) {
	_, err := r.git(ctx, "rev-parse", "--verify", "--quiet", rev+"^{commit}")
	if isExit1(err) {
		return false, nil
	}
	return err == nil, err
}

func (r *repo) SwitchDev(ctx context.Context) error {
	if _, err := r.git(ctx, "switch", r.dev); err != nil {
		return err
	}
	_, err := r.git(ctx, "merge", "--ff-only", "origin/"+r.dev)
	return err
}

func (r *repo) Detach(ctx context.Context, rev string) error {
	_, err := r.git(ctx, "switch", "--detach", rev)
	return err
}

func (r *repo) ResetHard(ctx context.Context, rev string) error {
	if err := r.requireDev(ctx, "deshacer hasta "+rev); err != nil {
		return err
	}
	_, err := r.git(ctx, "reset", "--hard", rev, "--")
	return err
}

func (r *repo) OnDev(ctx context.Context) (bool, error) {
	// Con HEAD separado, symbolic-ref sale con 1.
	out, err := r.git(ctx, "symbolic-ref", "--quiet", "HEAD")
	if err != nil && !isExit1(err) {
		return false, err
	}
	return strings.TrimSpace(string(out)) == "refs/heads/"+r.dev, nil
}

// requireDev da un error que empieza por what si HEAD no está en la rama de desarrollo.
func (r *repo) requireDev(ctx context.Context, what string) error {
	onDev, err := r.OnDev(ctx)
	if err != nil {
		return err
	}
	if !onDev {
		return fmt.Errorf("%s: HEAD no está en la rama %s", what, r.dev)
	}
	return nil
}

func (r *repo) Log(ctx context.Context, rng string) ([]Commit, error) {
	out, err := r.git(ctx, "log", "--format=%H %s", rng, "--")
	if err != nil {
		return nil, err
	}
	var commits []Commit
	for line := range strings.Lines(string(out)) {
		sha, subject, _ := strings.Cut(strings.TrimSuffix(line, "\n"), " ")
		commits = append(commits, Commit{SHA: sha, Subject: subject})
	}
	return commits, nil
}

func (r *repo) DiffStat(ctx context.Context, rng string) (string, error) {
	// --stat=200 es el ancho: con el de por defecto (80) git abrevia con ... las rutas largas. Va a
	// un comentario: las rutas con letras que no son ASCII salen tal cual, no entre comillas y con
	// escapes octales.
	out, err := r.git(ctx, "-c", "core.quotePath=false", "diff", "--stat=200", rng, "--")
	return string(out), err
}

func (r *repo) ChangedFiles(ctx context.Context, from, to string) ([]string, error) {
	// Sin renombrados: con ellos, un fichero que se mueve solo sale con su ruta nueva, y quien
	// mira los ficheros prohibidos no vería que sale de su sitio.
	out, err := r.git(ctx, "diff", "--name-only", "--no-renames", "-z", from, to, "--")
	if err != nil {
		return nil, err
	}
	return splitNUL(out), nil
}

func (r *repo) HasFile(ctx context.Context, rev, path string) (bool, error) {
	// cat-file -e sale con 128 tanto si falta el fichero como si falta rev: rev se mira antes.
	commit, err := r.RevParse(ctx, rev)
	if err != nil {
		return false, err
	}
	_, err = r.git(ctx, "cat-file", "-e", commit+":"+path)
	if isExitError(err) {
		return false, nil
	}
	return err == nil, err
}

func (r *repo) Dirs(ctx context.Context, rev, path string) ([]string, error) {
	// Con la barra final, ls-tree lista lo que hay dentro de path; sin ella, path mismo.
	out, err := r.git(ctx, "ls-tree", "-d", "--name-only", "-z", rev, "--", strings.TrimSuffix(path, "/")+"/")
	if err != nil {
		return nil, err
	}
	return splitNUL(out), nil
}

// splitNUL parte la salida de una orden con -z.
func splitNUL(out []byte) []string {
	var parts []string
	for part := range bytes.SplitSeq(out, []byte{0}) {
		if len(part) > 0 {
			parts = append(parts, string(part))
		}
	}
	return parts
}
