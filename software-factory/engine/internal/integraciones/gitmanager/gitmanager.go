package gitmanager

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

// Command es el nombre de la orden, que se busca en el PATH si Config.Command no dice otra cosa.
const Command = "git-manager.sh"

const (
	// limit es el plazo de cada orden (el de close, además del de la verificación): solo está para
	// que una conexión colgada no pare la factoría.
	limit = 10 * time.Minute
	grace = 10 * time.Second
	// closeGrace deja que la verificación de close, que puede ser una VM, se pare tras SIGTERM.
	closeGrace = 90 * time.Second
	// tailBytes es lo que se guarda del final del stderr de close.
	tailBytes = 64 << 10
)

// Client es lo que el Engine hace con las ramas de issue, sobre el clon de Config. n es el número
// del issue.
//
// Sus errores son: *ConflictError, *DirtyError, *MismatchError, *PushRefusedError, ErrBaseOutside,
// ErrOriginMoved, ErrVerifyFailed, ErrNothingToMerge, ErrNotFound, ErrUsage y ErrUnavailable; un
// fallo de git sin clasificar no es ninguno. Con el ctx cancelado, el error de ctx. Ninguno lleva
// el token.
type Client interface {
	// Start crea la rama issue_<n>_<slug> (slug: [a-z0-9_]+) desde la rama base, o usa la que ya
	// existe, y su worktree en la carpeta folder (vacía: junto al clon), y la sube. Si el issue ya
	// tiene worktree no crea otro, aunque el slug sea distinto.
	Start(ctx context.Context, n int, slug, folder string) (Branch, error)

	// Status dice cómo está la rama del issue. since y wanted son SHA o vacíos; con alguno,
	// comprueba además la historia y los bloques de conflicto commiteados.
	Status(ctx context.Context, n int, since, wanted string) (Status, error)

	// Pull avanza la rama del issue con lo que haya de más en origin. Si han divergido,
	// ErrOriginMoved.
	Pull(ctx context.Context, n int) (Pulled, error)

	// Update fusiona la rama base en la del issue y la sube. Con conflictos deja el merge a medias
	// en el worktree y da *ConflictError.
	Update(ctx context.Context, n int) (Updated, error)

	// Continue hace el commit del merge a medias y lo sube. Si quedan bloques de conflicto,
	// *ConflictError; con cambios que no entrarían en el commit, *DirtyError. El merge sigue a
	// medias en los dos casos.
	Continue(ctx context.Context, n int) (Updated, error)

	// Abort deshace el merge a medias.
	Abort(ctx context.Context, n int) error

	// Push sube la rama del issue, sin forzar.
	Push(ctx context.Context, n int) (Pushed, error)

	// Close junta la rama en un commit message sobre la rama base, con los ficheros files (ruta en
	// el repositorio → fichero que se copia), lo sube y borra el worktree y las ramas. verify, si no
	// es vacía, es la orden de shell que se lanza sobre el commit antes de subirlo; si falla,
	// ErrVerifyFailed y no se sube nada. El stderr de la orden, con la salida de verify, va a
	// verifyLog (nil: se descarta). Se puede repetir con el mismo message y los mismos files.
	Close(ctx context.Context, n int, message string, files map[string]string, verify string, verifyLog io.Writer) (Closed, error)

	// Remove borra el worktree y la rama local del issue y, sin keepRemote, la de origin.
	Remove(ctx context.Context, n int, keepRemote bool) (Removed, error)
}

// Author es el autor de los commits que hace la orden.
type Author struct{ Name, Email string }

// Config es con qué se lanza la orden.
type Config struct {
	Command string // un nombre que se busca en el PATH o una ruta; vacía, Command
	Repo    string // el clon (la carpeta principal), ruta absoluta
	Base    string // la rama base
	Token   secret.Secret
	Author  Author
	// VerifyTimeout es el plazo de la verificación de Close, que se suma al de la orden.
	VerifyTimeout time.Duration
}

// Branch es la rama de un issue y su worktree. Creada: la rama es nueva.
type Branch struct {
	Rama     string `json:"rama"`
	Worktree string `json:"worktree"`
	SHA      string `json:"sha"`
	Creada   bool   `json:"creada"`
}

// Status es cómo está la rama de un issue.
type Status struct {
	Rama         string `json:"rama"`
	Worktree     string `json:"worktree"`
	Limpio       bool   `json:"limpio"`
	MergeEnCurso bool   `json:"merge_en_curso"`
	// PorDelante y PorDetras son nil si la rama no está en origin.
	PorDelante *int     `json:"por_delante"`
	PorDetras  *int     `json:"por_detras"`
	BaseDentro bool     `json:"base_dentro"`
	Conflictos []string `json:"conflictos"`
	// DesciendeDe solo se rellena si se ha preguntado con since, y Contiene, con wanted.
	DesciendeDe bool `json:"desciende_de"`
	Contiene    bool `json:"contiene"`
	// Bloques es "fichero:línea" de cada bloque de conflicto; solo con since o wanted.
	Bloques []string `json:"bloques"`
}

// Pulled es el resultado de Pull: el HEAD del worktree y si la rama se ha movido.
type Pulled struct {
	SHA      string `json:"sha"`
	Avanzada bool   `json:"avanzada"`
}

// Updated es el resultado de Update y Continue: si se ha fusionado la rama base y el HEAD del
// worktree.
type Updated struct {
	Fusionada bool   `json:"fusionada"`
	SHA       string `json:"sha"`
}

// Pushed es el resultado de Push: el último commit de la rama y si se ha enviado.
type Pushed struct {
	SHA    string `json:"sha"`
	Subida bool   `json:"subida"`
}

// Closed es el resultado de Close.
type Closed struct {
	Squash               string `json:"squash"`
	Rama                 string `json:"rama"`
	RamaRemotaBorrada    bool   `json:"rama_remota_borrada"`
	BaseLocalActualizada bool   `json:"base_local_actualizada"`
}

// Removed es el resultado de Remove: la rama, el commit en el que estaba (para recuperarla) y si
// se ha borrado la de origin.
type Removed struct {
	Rama              string `json:"rama"`
	SHA               string `json:"sha"`
	RamaRemotaBorrada bool   `json:"rama_remota_borrada"`
}

type client struct {
	run proc.Runner
	cfg Config
}

var _ Client = (*client)(nil)

// New devuelve el Client del clon de cfg, que lanza la orden con run.
func New(run proc.Runner, cfg Config) Client {
	if cfg.Command == "" {
		cfg.Command = Command
	}
	return &client{run: run, cfg: cfg}
}

func (c *client) Start(ctx context.Context, n int, slug, folder string) (Branch, error) {
	args := []string{slug}
	if folder != "" {
		args = append(args, "--carpeta", folder)
	}
	var out Branch
	err := c.call(ctx, &out, "start", n, args...)
	return out, err
}

func (c *client) Status(ctx context.Context, n int, since, wanted string) (Status, error) {
	var args []string
	if since != "" {
		args = append(args, "--desde", since)
	}
	if wanted != "" {
		args = append(args, "--contiene", wanted)
	}
	var out Status
	err := c.call(ctx, &out, "status", n, args...)
	return out, err
}

func (c *client) Pull(ctx context.Context, n int) (Pulled, error) {
	var out Pulled
	err := c.call(ctx, &out, "pull", n)
	return out, err
}

func (c *client) Update(ctx context.Context, n int) (Updated, error) {
	var out Updated
	err := c.call(ctx, &out, "update", n)
	return out, err
}

func (c *client) Continue(ctx context.Context, n int) (Updated, error) {
	var out Updated
	err := c.call(ctx, &out, "update", n, "--continue")
	return out, err
}

func (c *client) Abort(ctx context.Context, n int) error {
	return c.call(ctx, &Updated{}, "update", n, "--abort")
}

func (c *client) Push(ctx context.Context, n int) (Pushed, error) {
	var out Pushed
	err := c.call(ctx, &out, "push", n)
	return out, err
}

func (c *client) Close(ctx context.Context, n int, message string, files map[string]string, verify string, verifyLog io.Writer) (Closed, error) {
	args := []string{"-m", message}
	for _, dest := range slices.Sorted(maps.Keys(files)) {
		// La orden parte DEST=ORIGEN por el primer «=».
		if strings.Contains(dest, "=") {
			return Closed{}, fmt.Errorf("git-manager close %d: %w: el destino de un fichero no puede llevar «=»: %s",
				n, ErrUsage, dest)
		}
		args = append(args, "--fichero", dest+"="+files[dest])
	}
	if verify != "" {
		args = append(args, "--verificar", verify)
	}
	stderr := &tailWriter{out: verifyLog}
	cmd := c.command("close", n, args...)
	cmd.Stderr = stderr
	cmd.Limit, cmd.Grace = limit+c.cfg.VerifyTimeout, closeGrace

	var out Closed
	res, err := c.run.Run(ctx, cmd)
	// Con Stderr puesto, el Result no lo trae.
	res.Stderr = stderr.tail
	return out, c.result(ctx, &out, "close", n, res, err)
}

func (c *client) Remove(ctx context.Context, n int, keepRemote bool) (Removed, error) {
	var args []string
	if keepRemote {
		args = append(args, "--conservar-remota")
	}
	var out Removed
	err := c.call(ctx, &out, "remove", n, args...)
	return out, err
}

// command es la orden del subcomando sub sobre el issue n, con los argumentos args.
func (c *client) command(sub string, n int, args ...string) proc.Cmd {
	all := append([]string{sub, strconv.Itoa(n)}, args...)
	all = append(all, "--repo", c.cfg.Repo, "--base", c.cfg.Base, "--json")
	return proc.Cmd{Name: c.cfg.Command, Args: all, Env: c.env(), Limit: limit, Grace: grace}
}

// env es lo que se añade al entorno de la orden.
func (c *client) env() []string {
	return []string{
		"GIT_MANAGER_TOKEN=" + c.cfg.Token.Reveal(),
		"GIT_AUTHOR_NAME=" + c.cfg.Author.Name,
		"GIT_AUTHOR_EMAIL=" + c.cfg.Author.Email,
		"GIT_COMMITTER_NAME=" + c.cfg.Author.Name,
		"GIT_COMMITTER_EMAIL=" + c.cfg.Author.Email,
		// Sin las cabeceras ni las opciones heredadas, ni la configuración de la persona.
		// ~/.config/git/ignore y attributes no son configuración, sino el valor por defecto de dos
		// claves: se apagan aparte, como en integraciones/git, para que las dos ignoren lo mismo.
		// La orden pone detrás de estas las suyas.
		"GIT_CONFIG_COUNT=2",
		"GIT_CONFIG_KEY_0=core.excludesFile",
		"GIT_CONFIG_VALUE_0=/dev/null",
		"GIT_CONFIG_KEY_1=core.attributesFile",
		"GIT_CONFIG_VALUE_1=/dev/null",
		"GIT_CONFIG_PARAMETERS=",
		"GIT_CONFIG_GLOBAL=/dev/null",
		"GIT_CONFIG_NOSYSTEM=1",
		"GIT_TERMINAL_PROMPT=0",
		"GIT_ASKPASS=",
	}
}

// call lanza el subcomando y deja en out lo que escribe.
func (c *client) call(ctx context.Context, out any, sub string, n int, args ...string) error {
	res, err := c.run.Run(ctx, c.command(sub, n, args...))
	return c.result(ctx, out, sub, n, res, err)
}

// result deja en out el JSON de una orden que ha acabado bien, o da el error de Client de la que
// no.
func (c *client) result(ctx context.Context, out any, sub string, n int, res proc.Result, err error) error {
	if err == nil {
		if jsonErr := json.Unmarshal(res.Stdout, out); jsonErr != nil {
			err = fmt.Errorf("%w: no se ha entendido su JSON: %w", ErrUnavailable, jsonErr)
		}
	} else {
		err = c.runError(ctx, res, err)
	}
	if err != nil {
		return fmt.Errorf("git-manager %s %d: %w", sub, n, err)
	}
	return nil
}

// runError traduce el error de run.Run a los de Client.
func (c *client) runError(ctx context.Context, res proc.Result, err error) error {
	// La parada no es un fallo de la orden.
	if stop := ctx.Err(); stop != nil {
		if errors.Is(err, stop) {
			return err
		}
		return fmt.Errorf("%w: %w", stop, err)
	}
	if res.LimitHit {
		return fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	if exit, ok := errors.AsType[*proc.ExitError](err); ok {
		return classify(exit.Code, res.Stdout, c.redact(string(res.Stderr)))
	}
	return fmt.Errorf("%w: no se ha podido lanzar %s (lo instala agent-kit-install.sh): %w",
		ErrUnavailable, c.cfg.Command, err)
}

// redact quita el token de s. La orden ya lo tapa: esto es por si algo de lo que lanza lo escribe.
func (c *client) redact(s string) string {
	if token := c.cfg.Token.Reveal(); token != "" {
		s = strings.ReplaceAll(s, token, "***")
	}
	return s
}

// tailWriter pasa lo que recibe a out (nil: a ningún sitio) y guarda el final. Un fallo de out no
// corta la orden, que moriría al no poder escribir.
type tailWriter struct {
	out  io.Writer
	tail []byte
}

func (w *tailWriter) Write(p []byte) (int, error) {
	if w.out != nil {
		_, _ = w.out.Write(p)
	}
	w.tail = append(w.tail, p...)
	if extra := len(w.tail) - tailBytes; extra > 0 {
		w.tail = w.tail[extra:]
	}
	return len(p), nil
}
