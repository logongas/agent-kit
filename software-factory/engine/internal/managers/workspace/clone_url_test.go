package workspace

import "testing"

func TestSameURL(t *testing.T) {
	const repo = "https://github.com/Logongas/Prueba.git"
	for _, tc := range []struct {
		url  string
		want bool
	}{
		{"https://github.com/Logongas/Prueba.git", true},
		{"https://github.com/logongas/prueba.git", true},
		{"https://github.com/logongas/prueba", true},
		{"https://GitHub.com/LOGONGAS/PRUEBA.GIT", true},
		{"git@github.com:logongas/prueba.git", false},
		{"https://gitlab.com/logongas/prueba.git", false},
		{"https://github.com/logongas/otro.git", false},
		{"https://github.com/otra/prueba.git", false},
		{"/tmp/prueba.git", false},
		{"", false},
	} {
		if got := sameURL(tc.url, repo); got != tc.want {
			t.Errorf("sameURL(%q, %q) = %v, quiere %v", tc.url, repo, got, tc.want)
		}
	}
}
