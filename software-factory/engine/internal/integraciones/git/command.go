package git

import (
	"context"
	"encoding/base64"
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

// workdir lanza git en una carpeta con el entorno del Engine. Es lo que hay debajo de Local y de
// RemoteSHA.
type workdir struct {
	run proc.Runner
	dir string
	env []string
}

func newWorkdir(run proc.Runner, dir string, token secret.Secret, author Author) workdir {
	// Con el techo en la carpeta de dir, git no sale de dir a buscar un repositorio: con un .git
	// roto (sin HEAD, a medio borrar) seguiría subiendo, y si la carpeta de trabajo está dentro de
	// otro repositorio, las órdenes irían a ese.
	env := append(environment(token, author), "GIT_CEILING_DIRECTORIES="+filepath.Dir(dir))
	return workdir{run: run, dir: dir, env: env}
}

// Runner es el proc.Runner con el que git lanza sus órdenes: quien usa NewLocal o RemoteSHA no
// necesita importar proc solo para pasarlo.
type Runner = proc.Runner

// Token es el secret.Secret con el que git habla con GitHub: quien usa NewLocal o RemoteSHA no
// necesita importar secret solo para pasarlo.
type Token = secret.Secret

// Commit es un commit de Log.
type Commit struct{ SHA, Subject string }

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

// git lanza una orden git local en la carpeta y devuelve su salida.
func (w *workdir) git(ctx context.Context, args ...string) ([]byte, error) {
	return w.exec(ctx, w.dir, false, args...)
}

// remote lanza en la carpeta una orden git que habla con un remoto: sus fallos de red o de
// autenticación son *RemoteError.
func (w *workdir) remote(ctx context.Context, args ...string) ([]byte, error) {
	return w.exec(ctx, w.dir, true, args...)
}

func (w *workdir) exec(ctx context.Context, dir string, talksToRemote bool, args ...string) ([]byte, error) {
	res, err := w.runGit(ctx, dir, args...)
	if err != nil {
		return nil, cmdError(command(args), talksToRemote, res, err)
	}
	return res.Stdout, nil
}

// runGit lanza git y devuelve el Result y el error de proc tal cual, para quien tiene que mirar el
// código de salida o stderr entero antes de dar contexto al error.
func (w *workdir) runGit(ctx context.Context, dir string, args ...string) (proc.Result, error) {
	if err := checkNotInherited(); err != nil {
		return proc.Result{}, err
	}
	return w.run.Run(ctx, proc.Cmd{
		Name: "git", Args: args, Dir: dir, Env: w.env, Limit: cmdLimit, Grace: cmdGrace,
	})
}

// command es la orden para los errores, sin el entorno.
func command(args []string) string {
	return "git " + strings.Join(args, " ")
}
