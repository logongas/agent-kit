// Software-factory es el Engine de la Software Factory: lleva los issues de un repositorio de GitHub
// por las fases de su Brain, con un agente de Claude Code en un sandbox de sbx por issue.
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"runtime/debug"
)

const usage = `software-factory %s

Uso: software-factory --config <fichero> [--brain <carpeta>] [--run-once] [-i|--issue-filter N|LOGIN]

  --config <fichero>            Obligatoria: la configuración de la factoría.
  --brain <carpeta>             Usa un Brain local en vez del embebido que dice la configuración.
  --run-once                    Una sola vuelta y sale.
  -i, --issue-filter N|LOGIN    Solo el issue N o los issues cuyo autor es esa cuenta.
`

type options struct {
	config      string
	brain       string
	runOnce     bool
	issueFilter string
}

func main() {
	code, msg := run(os.Args[1:])
	fmt.Fprint(os.Stderr, msg)
	os.Exit(code)
}

// run devuelve el código de salida y lo que hay que escribir en la salida de errores.
func run(args []string) (int, string) {
	if _, err := parseFlags(args); err != nil {
		msg := fmt.Sprintf(usage, version())
		if !errors.Is(err, flag.ErrHelp) {
			msg = err.Error() + "\n\n" + msg
		}
		return 2, msg
	}
	return 1, "sin implementar\n"
}

func parseFlags(args []string) (options, error) {
	var opts options
	fs := flag.NewFlagSet("software-factory", flag.ContinueOnError)
	// Los errores y el uso los escribe run: así sale el mismo uso cuando falta --config, que flag no detecta.
	fs.SetOutput(io.Discard)
	fs.StringVar(&opts.config, "config", "", "")
	fs.StringVar(&opts.brain, "brain", "", "")
	fs.BoolVar(&opts.runOnce, "run-once", false, "")
	fs.StringVar(&opts.issueFilter, "i", "", "")
	fs.StringVar(&opts.issueFilter, "issue-filter", "", "")
	if err := fs.Parse(args); err != nil {
		return options{}, err
	}
	if fs.NArg() > 0 {
		return options{}, fmt.Errorf("argumentos de más: %v", fs.Args())
	}
	if opts.config == "" {
		return options{}, errors.New("falta --config")
	}
	return opts, nil
}

// version es la revisión de git con la que se compiló; con go install @latest no hay vcs.revision
// y queda la versión del módulo, que la lleva dentro.
func version() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "(versión desconocida)"
	}
	for _, s := range info.Settings {
		if s.Key == "vcs.revision" {
			return s.Value
		}
	}
	return info.Main.Version
}
