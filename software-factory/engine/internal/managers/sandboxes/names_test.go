package sandboxes

import (
	"math"
	"regexp"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// hashOf es el hash del final de github.Repo.Slug de repo.
func hashOf(repo github.Repo) string {
	slug := config.Slug(repo)
	return slug[len(slug)-config.SlugHashLen:]
}

// checkName falla si name no vale como nombre de sbx: más de maxName caracteres, algo fuera de
// [a-z0-9-] o un «-» al final.
func checkName(t *testing.T, name string) {
	t.Helper()
	if len(name) > maxName {
		t.Errorf("%q tiene %d caracteres, más de %d", name, len(name), maxName)
	}
	if !regexp.MustCompile(`^[a-z0-9-]*[a-z0-9]$`).MatchString(name) {
		t.Errorf("%q no es un nombre que sbx acepte", name)
	}
}

func TestPrefix(t *testing.T) {
	repo := github.Repo{Owner: "Logongas", Name: "Mi_Repo.x"}
	got := Prefix(config.Slug(repo))
	want := "logongas-mi-repo-x-" + hashOf(repo) + "-"
	if got != want {
		t.Errorf("Prefix = %q, quiere %q", got, want)
	}
	if !regexp.MustCompile(`^logongas-mi-repo-x-[0-9a-f]{6}-$`).MatchString(got) {
		t.Errorf("Prefix = %q, sin la forma <dueño>-<repo>-<6 hex>-", got)
	}
	if got != config.Slug(repo)+"-" {
		t.Errorf("Prefix = %q sin recortar, quiere Slug()+\"-\" = %q", got, config.Slug(repo)+"-")
	}
}

// Al sanear, estos repositorios darían el mismo prefijo: el hash los separa.
func TestPrefixDistinct(t *testing.T) {
	pairs := [][2]github.Repo{
		{{Owner: "a-b", Name: "c"}, {Owner: "a", Name: "b-c"}},
		{{Owner: "x", Name: "my.repo"}, {Owner: "x", Name: "my-repo"}},
	}
	for _, p := range pairs {
		if a, b := Prefix(config.Slug(p[0])), Prefix(config.Slug(p[1])); a == b {
			t.Errorf("%s y %s dan el mismo prefijo %q", p[0], p[1], a)
		}
	}
}

// «<dueño>-<repo>» se recorta a partir de 31 caracteres y el prefijo acaba siempre en el hash.
func TestPrefixCut(t *testing.T) {
	// Con dueño «a», la base es «a-» y el nombre.
	fits := github.Repo{Owner: "a", Name: strings.Repeat("b", 28)}
	if got := Prefix(config.Slug(fits)); got != config.Slug(fits)+"-" {
		t.Errorf("base de 30: Prefix = %q, quiere %q sin recortar", got, config.Slug(fits)+"-")
	}

	long := github.Repo{Owner: "a", Name: strings.Repeat("b", 29)}
	got := Prefix(config.Slug(long))
	want := "a-" + strings.Repeat("b", 28) + "-" + hashOf(long) + "-"
	if got != want {
		t.Errorf("base de 31: Prefix = %q, quiere %q", got, want)
	}
	if !strings.HasSuffix(got, config.Slug(long)[len(config.Slug(long))-config.SlugHashLen:]+"-") {
		t.Errorf("Prefix = %q no acaba en el hash de %q", got, config.Slug(long))
	}
	if len(got) != maxPrefix {
		t.Errorf("Prefix = %q tiene %d caracteres, quiere %d", got, len(got), maxPrefix)
	}
}

// Dos repositorios largos que solo se diferencian después del corte siguen dando prefijos y nombres
// distintos, porque el hash se queda.
func TestPrefixCutKeepsHash(t *testing.T) {
	repos := []github.Repo{
		{Owner: "organizacion-con-nombre-largo", Name: "repositorio-con-nombre-largo-uno"},
		{Owner: "organizacion-con-nombre-largo", Name: "repositorio-con-nombre-largo-dos"},
	}
	var prefixes, issues, verifies []string
	for _, repo := range repos {
		p := Prefix(config.Slug(repo))
		if !strings.HasSuffix(p, "-"+hashOf(repo)+"-") {
			t.Errorf("Prefix(%s) = %q no conserva el hash %s", repo, p, hashOf(repo))
		}
		issue := IssueName(p, math.MaxInt64)
		verify := VerifyName(p, strings.Repeat("rama-larga/", 10))
		checkName(t, issue)
		checkName(t, verify)
		prefixes, issues, verifies = append(prefixes, p), append(issues, issue), append(verifies, verify)
	}
	for _, names := range [][]string{prefixes, issues, verifies} {
		if names[0] == names[1] {
			t.Errorf("%s y %s dan el mismo nombre %q", repos[0], repos[1], names[0])
		}
	}
	// Los dos se cortan en el mismo sitio: solo el hash los separa.
	if prefixes[0][:len(prefixes[0])-config.SlugHashLen-1] != prefixes[1][:len(prefixes[1])-config.SlugHashLen-1] {
		t.Errorf("%q y %q tendrían que diferir solo en el hash", prefixes[0], prefixes[1])
	}
}

func TestIssueName(t *testing.T) {
	prefix := Prefix(config.Slug(github.Repo{Owner: "Logongas", Name: "Mi_Repo.x"}))
	if got, want := IssueName(prefix, 7), prefix+"issue-7"; got != want {
		t.Errorf("IssueName = %q, quiere %q", got, want)
	}

	// El prefijo más largo con el número más largo cabe justo.
	longest := Prefix(config.Slug(github.Repo{Owner: "dueno", Name: strings.Repeat("r", 60)}))
	if len(longest) != maxPrefix {
		t.Fatalf("prefijo %q de %d caracteres, quiere %d", longest, len(longest), maxPrefix)
	}
	got := IssueName(longest, math.MaxInt64)
	if len(got) != maxName {
		t.Errorf("IssueName(%q, MaxInt64) = %q de %d caracteres, quiere %d", longest, got, len(got), maxName)
	}
	checkName(t, got)
}

func TestVerifyName(t *testing.T) {
	prefix := Prefix(config.Slug(github.Repo{Owner: "Logongas", Name: "Mi_Repo.x"}))
	room := maxName - len(prefix+"verificar-") // lo que cabe de la rama
	cases := []struct{ branch, want string }{
		{"feature/X_y", prefix + "verificar-feature-x-y"},
		{strings.Repeat("a", room+10), prefix + "verificar-" + strings.Repeat("a", room)},
		// El corte cae justo detrás de un «-», que se quita.
		{strings.Repeat("a", room-1) + "/bbbb", prefix + "verificar-" + strings.Repeat("a", room-1)},
		{"fix-", prefix + "verificar-fix"},
		{"fix_", prefix + "verificar-fix"},
		{"___", prefix + "verificar"},
		{"", prefix + "verificar"},
	}
	for _, c := range cases {
		got := VerifyName(prefix, c.branch)
		if got != c.want {
			t.Errorf("VerifyName(%q) = %q, quiere %q", c.branch, got, c.want)
		}
		checkName(t, got)
	}
}

func TestParseName(t *testing.T) {
	prefix := Prefix(config.Slug(github.Repo{Owner: "Logongas", Name: "Mi_Repo.x"}))
	for _, n := range []int{0, 7, 1234, math.MaxInt64} {
		kind, got, ok := ParseName(prefix, IssueName(prefix, n))
		if !ok || kind != KindIssue || got != n {
			t.Errorf("ParseName(IssueName(%d)) = %v, %d, %v; quiere KindIssue, %d, true", n, kind, got, ok, n)
		}
	}
	for _, branch := range []string{"main", "feature/X_y", strings.Repeat("a", 80), "___"} {
		name := VerifyName(prefix, branch)
		kind, n, ok := ParseName(prefix, name)
		if !ok || kind != KindVerify || n != 0 {
			t.Errorf("ParseName(%q) = %v, %d, %v; quiere KindVerify, 0, true", name, kind, n, ok)
		}
	}

	other := Prefix(config.Slug(github.Repo{Owner: "otro", Name: "repo"}))
	for _, name := range []string{
		prefix + "issue-007",
		prefix + "issue-+7",
		prefix + "issue-",
		prefix + "issue-x",
		prefix + "otra-cosa",
		prefix + "verificarx",
		IssueName(other, 7),
		VerifyName(other, "main"),
		"claude-ejemplo",
	} {
		if kind, n, ok := ParseName(prefix, name); ok {
			t.Errorf("ParseName(%q) = %v, %d, true; quiere false", name, kind, n)
		}
	}
}
