package git

import (
	"regexp"
	"slices"
	"strings"
	"testing"
)

// shortOptions es un grupo de opciones cortas, como -q o -fd.
var shortOptions = regexp.MustCompile(`^-[A-Za-z]+$`)

// forced dice por qué la orden git con args fuerza algo: -f o una
// opción que empiece por --force en cualquier subcomando, un refspec que empiece por +, branch -D o
// switch -C. Si no fuerza nada, "".
func forced(args []string) string {
	sub, rest := subcommand(args)
	for _, a := range rest {
		if a == "--" {
			break
		}
		short := shortOptions.MatchString(a)
		switch {
		case strings.HasPrefix(a, "--force"), short && strings.Contains(a, "f"):
			return "opción " + a
		case strings.HasPrefix(a, "+"):
			return "refspec " + a
		case sub == "branch" && short && strings.Contains(a, "D"), sub == "switch" && short && strings.Contains(a, "C"):
			return sub + " " + a
		}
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
		{[]string{"branch", "-D", issueBranch}, "branch -D"},
		{[]string{"switch", "-qC", issueBranch}, "switch -qC"},
		{[]string{"fetch", "--prune", "origin"}, ""},
		{[]string{"push", "origin", "--delete", "refs/heads/" + issueBranch}, ""},
		{[]string{"switch", "-c", issueBranch}, ""},
		{[]string{"branch", "-d", issueBranch}, ""},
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

// El registro de TestMain ve las órdenes de Local con sus argumentos tal cual, también los que
// llevan espacios o saltos de línea, y no ve las que preparan la prueba.
func TestLocalCommandsAreRecorded(t *testing.T) {
	origin, _ := newOrigin(t)
	l, _ := cloneOrigin(t, origin)
	msg := "commit de prueba\n\ncon varias líneas"
	if _, err := l.CommitAll(t.Context(), msg, true); err != nil {
		t.Fatal(err)
	}
	commands, err := recordedCommands()
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"commit", "-q", "-m", msg, "--allow-empty"}
	if !slices.ContainsFunc(commands, func(args []string) bool { return slices.Equal(args, want) }) {
		t.Errorf("no se ha registrado git %q", want)
	}
	if slices.ContainsFunc(commands, func(args []string) bool { return slices.Contains(args, "--bare") }) {
		t.Error("se han registrado las órdenes que preparan la prueba")
	}
}
