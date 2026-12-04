package git

import (
	"regexp"
	"slices"
	"strings"
	"testing"
)

// shortOptions es un grupo de opciones cortas, como -q o -fd.
var shortOptions = regexp.MustCompile(`^-[A-Za-z]+$`)

// forced dice por qué la orden git con args fuerza algo (arquitectura principio 12): -f o una
// opción que empiece por --force en cualquier subcomando, un refspec que empiece por +, branch -D,
// switch -C, o traer de un sandbox sin --refmap=. Si no fuerza nada, "".
func forced(args []string) string {
	sub, rest := subcommand(args)
	refmap := false
	for _, a := range rest {
		if a == "--" {
			break
		}
		short := shortOptions.MatchString(a)
		switch {
		case a == "--refmap=":
			refmap = true
		case strings.HasPrefix(a, "--force"), short && strings.Contains(a, "f"):
			return "opción " + a
		case strings.HasPrefix(a, "+"):
			return "refspec " + a
		case sub == "branch" && short && strings.Contains(a, "D"), sub == "switch" && short && strings.Contains(a, "C"):
			return sub + " " + a
		}
	}
	fromSandbox := slices.ContainsFunc(rest, func(a string) bool { return strings.HasPrefix(a, "sandbox-") })
	if sub == "fetch" && fromSandbox && !refmap {
		return "fetch de un sandbox sin --refmap="
	}
	return ""
}

// subcommand separa el subcomando de args de lo que va detrás, saltando las opciones de git que van
// delante (-c y -C llevan un valor).
func subcommand(args []string) (string, []string) {
	for i := 0; i < len(args); i++ {
		switch a := args[i]; {
		case a == "-c" || a == "-C":
			i++
		case !strings.HasPrefix(a, "-"):
			return a, args[i+1:]
		}
	}
	return "", nil
}

func TestForced(t *testing.T) {
	for _, c := range []struct {
		args []string
		want string
	}{
		{[]string{"push", "-f", "origin", "HEAD:refs/heads/x"}, "opción -f"},
		{[]string{"push", "--force-with-lease", "origin", "HEAD:refs/heads/x"}, "opción --force-with-lease"},
		{[]string{"clean", "-fdx"}, "opción -fdx"},
		{[]string{"-c", "a=b", "checkout", "--force", "x"}, "opción --force"},
		{[]string{"fetch", "origin", "+refs/heads/*:refs/remotes/origin/*"}, "refspec +refs/heads/*:refs/remotes/origin/*"},
		{[]string{"branch", "-D", "issue-3"}, "branch -D"},
		{[]string{"switch", "-qC", "issue-3"}, "switch -qC"},
		{[]string{"fetch", "sandbox-x", "refs/heads/issue-3"}, "fetch de un sandbox sin --refmap="},
		{[]string{"fetch", "--refmap=", "sandbox-x", "refs/heads/issue-3"}, ""},
		{[]string{"fetch", "--prune", "origin"}, ""},
		{[]string{"push", "origin", "--delete", "refs/heads/issue-3"}, ""},
		{[]string{"switch", "-c", "issue-3"}, ""},
		{[]string{"branch", "-d", "issue-3"}, ""},
		{[]string{"-c", "core.quotePath=false", "diff", "--stat=200", "a...b", "--"}, ""},
		{[]string{"log", "--format=%H %s", "a..b", "--"}, ""},
		{[]string{"merge", "--ff-only", "origin/develop"}, ""},
		{[]string{"add", "--", "-f", "+x"}, ""},
	} {
		if got := forced(c.args); got != c.want {
			t.Errorf("forced(%q) = %q, se esperaba %q", c.args, got, c.want)
		}
	}
}

// El registro de TestMain ve las órdenes de Repo con sus argumentos tal cual, también los que
// llevan espacios o saltos de línea, y no ve las que preparan la prueba.
func TestRepoCommandsAreRecorded(t *testing.T) {
	origin, _ := newOrigin(t)
	r, _ := cloneOrigin(t, origin)
	if err := r.Detach(t.Context(), "origin/issue-3"); err != nil {
		t.Fatal(err)
	}
	msg := "merge de prueba\n\ncon varias líneas"
	if err := r.Merge(t.Context(), "origin/"+dev, msg); err != nil {
		t.Fatal(err)
	}
	commands, err := recordedCommands()
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"merge", "--no-ff", "-m", msg, "origin/" + dev}
	if !slices.ContainsFunc(commands, func(args []string) bool { return slices.Equal(args, want) }) {
		t.Errorf("no se ha registrado git %q", want)
	}
	if slices.ContainsFunc(commands, func(args []string) bool { return slices.Contains(args, "--bare") }) {
		t.Error("se han registrado las órdenes que preparan la prueba")
	}
}
