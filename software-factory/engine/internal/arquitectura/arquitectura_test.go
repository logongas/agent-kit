package arquitectura

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

const module = "github.com/logongas/agent-kit/software-factory/engine/"

// layers es la capa de cada paquete de engine/internal, con la ruta que sigue a engine/internal/.
// Una capa importa de las de debajo y nunca de las de encima. Un paquete nuevo va aquí y en la
// carpeta de su capa.
var layers = map[string]int{
	"primitivas/proc":    1,
	"primitivas/lock":    1,
	"primitivas/logging": 1,
	"primitivas/secret":  1,

	"integraciones/git":    2,
	"integraciones/github": 2,
	"integraciones/sbx":    2,
	"integraciones/claude": 2,

	"protocolos/config":    3,
	"protocolos/brain":     3,
	"protocolos/comment":   3,
	"protocolos/telemetry": 3,
	"protocolos/agent":     3,

	"managers/infra":     4,
	"managers/issues":    4,
	"managers/sandboxes": 4,
	"managers/workspace": 4,

	"factory": 5,
}

// folders es la capa que dice la carpeta de un paquete.
var folders = map[string]int{"primitivas": 1, "integraciones": 2, "protocolos": 3, "managers": 4, "factory": 5}

const (
	cmdPath   = "cmd/"
	fakesPath = "internal/fakes"
	archPath  = "internal/arquitectura"
)

// pkg es un paquete del Engine y lo que importa de él mismo (dentro de engine/), con sus pruebas.
type pkg struct {
	path    string // relativa a engine/
	imports []string
	tests   []string // lo que importan sus pruebas
}

// check devuelve las violaciones de la regla de capas.
func check(pkgs []pkg) []string {
	var bad []string
	for _, p := range pkgs {
		bad = append(bad, checkPackage(p)...)
		// Nadie importa cmd, tampoco otro cmd.
		for _, imp := range slices.Concat(p.imports, p.tests) {
			if strings.HasPrefix(imp, cmdPath) {
				bad = append(bad, p.path+": importa "+imp+": nadie importa cmd")
			}
		}
	}
	return bad
}

// checkPackage mira la capa de p y lo que importa.
func checkPackage(p pkg) []string {
	if strings.HasPrefix(p.path, cmdPath) || p.path == archPath || p.path == fakesPath {
		return nil
	}
	inner, ok := strings.CutPrefix(p.path, "internal/")
	if !ok {
		return []string{p.path + ": no está en internal/"}
	}
	layer, known := layers[inner]
	if !known {
		return []string{p.path + ": no tiene capa en la tabla layers"}
	}
	var bad []string
	if folder, _, _ := strings.Cut(inner, "/"); folders[folder] != layer {
		bad = append(bad, fmt.Sprintf("%s: está en la carpeta %s (capa %d) pero la tabla dice capa %d", p.path, folder, folders[folder], layer))
	}
	for _, imp := range slices.Concat(p.imports, p.tests) {
		bad = append(bad, checkImport(p.path, layer, imp, !slices.Contains(p.imports, imp))...)
	}
	return bad
}

// checkImport mira un import de from (de la capa layer). inTest es que solo lo importan sus pruebas.
func checkImport(from string, layer int, imp string, inTest bool) []string {
	switch {
	case imp == fakesPath:
		if !inTest {
			return []string{from + ": importa " + imp + " fuera de sus pruebas"}
		}
	case strings.HasPrefix(imp, "internal/"):
		to, known := layers[strings.TrimPrefix(imp, "internal/")]
		if !known {
			return []string{from + ": importa " + imp + ", que no tiene capa en la tabla layers"}
		}
		if to > layer {
			return []string{fmt.Sprintf("%s (capa %d) importa %s (capa %d): una capa no importa de las de encima", from, layer, imp, to)}
		}
	}
	return nil
}

// moduleDir es la carpeta del módulo.
func moduleDir(t *testing.T) string {
	t.Helper()
	res, err := proc.New().Run(t.Context(), proc.Cmd{Name: "go", Args: []string{"list", "-m", "-f", "{{.Dir}}"}})
	if err != nil {
		t.Fatalf("go list -m: %v", err)
	}
	return filepath.Clean(strings.TrimSpace(string(res.Stdout)))
}

// goList lee los paquetes de engine/ con go list.
func goList(t *testing.T) []pkg {
	t.Helper()
	run := proc.New()
	res, err := run.Run(t.Context(), proc.Cmd{
		Name: "go",
		Args: []string{"list", "-f", "{{.ImportPath}}|{{join .Imports \" \"}}|{{join .TestImports \" \"}} {{join .XTestImports \" \"}}", "./engine/..."},
		Dir:  moduleDir(t),
	})
	if err != nil {
		t.Fatalf("go list ./engine/...: %v", err)
	}
	var pkgs []pkg
	for line := range strings.SplitSeq(strings.TrimSpace(string(res.Stdout)), "\n") {
		parts := strings.Split(line, "|")
		if len(parts) != 3 {
			t.Fatalf("línea de go list inesperada: %q", line)
		}
		p := pkg{path: strings.TrimPrefix(parts[0], module)}
		for imp := range strings.FieldsSeq(parts[1]) {
			if rel, ok := strings.CutPrefix(imp, module); ok {
				p.imports = append(p.imports, rel)
			}
		}
		for imp := range strings.FieldsSeq(parts[2]) {
			if rel, ok := strings.CutPrefix(imp, module); ok && !slices.Contains(p.tests, rel) {
				p.tests = append(p.tests, rel)
			}
		}
		pkgs = append(pkgs, p)
	}
	return pkgs
}

func TestLayers(t *testing.T) {
	pkgs := goList(t)
	if len(pkgs) < len(layers) {
		t.Fatalf("go list da %d paquetes y la tabla tiene %d: ¿falta uno en el disco?", len(pkgs), len(layers))
	}
	for _, msg := range check(pkgs) {
		t.Error(msg)
	}
	// Todo lo que está en la tabla existe.
	for inner := range layers {
		if !slices.ContainsFunc(pkgs, func(p pkg) bool { return p.path == "internal/"+inner }) {
			t.Errorf("la tabla layers tiene %s, que no existe", inner)
		}
	}
}

// factoryPath es el paquete de la SF, que no habla con las herramientas: lo que necesita de ellas lo
// hacen los managers, que main crea.
const factoryPath = "internal/factory"

// factoryDenied son los paquetes que factory (sin sus pruebas) no importa: lanzar órdenes y los
// cerrojos de la máquina son de los managers.
var factoryDenied = []string{"internal/primitivas/proc", "internal/primitivas/lock"}

// factoryTools son los paquetes de integraciones de los que factory usa solo tipos y errores
// (github.Issue, sbx.Exit, github.ErrUnauthorized...) y, de lo que lanza algo, nada: cada uno con lo
// que no puede usar, que es lo que construye las herramientas (New) y lo que se les pide (Client).
var factoryTools = map[string][]string{
	"github": {"New", "Client"},
	"sbx":    {"New", "Client"},
}

// checkFactory devuelve las violaciones de las reglas de factory sobre lo que importa.
func checkFactory(pkgs []pkg) []string {
	var bad []string
	for _, p := range pkgs {
		if p.path != factoryPath {
			continue
		}
		for _, imp := range p.imports {
			if slices.Contains(factoryDenied, imp) {
				bad = append(bad, p.path+": importa "+imp+": lo usan los managers, no factory")
			}
		}
	}
	return bad
}

// checkFactoryTools devuelve los usos de lo que factoryTools prohíbe en el fuente src (de file) de factory.
func checkFactoryTools(file string, src any) ([]string, error) {
	f, err := parser.ParseFile(token.NewFileSet(), file, src, 0)
	if err != nil {
		return nil, err
	}
	var bad []string
	ast.Inspect(f, func(n ast.Node) bool {
		sel, ok := n.(*ast.SelectorExpr)
		if !ok {
			return true
		}
		if id, ok := sel.X.(*ast.Ident); ok && slices.Contains(factoryTools[id.Name], sel.Sel.Name) {
			bad = append(bad, fmt.Sprintf("%s: usa %s.%s: factory solo usa tipos y errores de %s", file, id.Name, sel.Sel.Name, id.Name))
		}
		return true
	})
	return bad, nil
}

func TestFactoryDoesNotTouchTheTools(t *testing.T) {
	for _, msg := range checkFactory(goList(t)) {
		t.Error(msg)
	}
	files, err := filepath.Glob(filepath.Join(moduleDir(t), "engine", factoryPath, "*.go"))
	if err != nil || len(files) == 0 {
		t.Fatalf("los ficheros de factory: %v, %d", err, len(files))
	}
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		bad, err := checkFactoryTools(file, nil)
		if err != nil {
			t.Fatal(err)
		}
		for _, msg := range bad {
			t.Error(msg)
		}
	}
}

func TestCheckFactoryDetectsTools(t *testing.T) {
	got := checkFactory([]pkg{{path: factoryPath, imports: []string{"internal/primitivas/proc", "internal/primitivas/lock", "internal/integraciones/github"}}})
	if len(got) != 2 {
		t.Errorf("checkFactory = %q; quiere las dos importaciones de proc y lock", got)
	}
	if bad := checkFactory([]pkg{{path: "internal/managers/sandboxes", imports: []string{"internal/primitivas/lock"}}}); len(bad) != 0 {
		t.Errorf("los managers sí pueden importar lock: %q", bad)
	}
	src := "package factory\nvar _ = github.New\nvar _ github.Client\nvar _ sbx.Exit\nvar _ = github.ErrUnauthorized\nvar _ = sbx.New\n"
	bad, err := checkFactoryTools("x.go", src)
	if err != nil || len(bad) != 3 {
		t.Errorf("checkFactoryTools = %q, %v; quiere github.New, github.Client y sbx.New", bad, err)
	}
}

// El caso negativo: la prueba tiene que detectar cada tipo de violación.
func TestCheckDetectsViolations(t *testing.T) {
	cases := []struct {
		name string
		pkgs []pkg
		want string
	}{
		{"import de una capa superior", []pkg{{path: "internal/primitivas/proc", imports: []string{"internal/integraciones/git"}}}, "no importa de las de encima"},
		{"integración importa un protocolo", []pkg{{path: "internal/integraciones/git", imports: []string{"internal/protocolos/config"}}}, "no importa de las de encima"},
		{"paquete sin capa", []pkg{{path: "internal/nuevo"}}, "no tiene capa"},
		{"importa cmd", []pkg{{path: "internal/factory", imports: []string{"cmd/software-factory"}}}, "nadie importa cmd"},
		{"fakes fuera de pruebas", []pkg{{path: "internal/factory", imports: []string{"internal/fakes"}}}, "fuera de sus pruebas"},
		{"carpeta que no es la de la capa", []pkg{{path: "internal/primitivas/git"}}, "no tiene capa"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := strings.Join(check(c.pkgs), "\n"); !strings.Contains(got, c.want) {
				t.Errorf("check = %q, quiere que diga %q", got, c.want)
			}
		})
	}
	ok := []pkg{
		{path: "internal/factory", imports: []string{"internal/managers/sandboxes", "internal/integraciones/git"}, tests: []string{"internal/fakes"}},
		{path: "cmd/software-factory", imports: []string{"internal/factory"}},
	}
	if bad := check(ok); len(bad) != 0 {
		t.Errorf("imports válidos dan violaciones: %q", bad)
	}
}
