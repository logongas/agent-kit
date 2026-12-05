package sandbox

import (
	"regexp"
	"strings"
	"testing"
)

// gitScripts son todos los guiones de git que se lanzan dentro del sandbox. copyScript no es de
// git: su rm -rf y su tar -xf no tocan historia ni refs.
func gitScripts() map[string]string {
	return map[string]string{
		"gitPrelude":            gitPrelude,
		"setUpScript":           setUpScript,
		"headScript":            headScript,
		"gitStateScript":        gitStateScript,
		"commitLeftoversScript": commitLeftoversScript,
		"resetToScript":         resetToScript,
		"startMergeScript":      startMergeScript,
		"mergeInProgressScript": mergeInProgressScript,
		"abortMergeScript":      abortMergeScript,
	}
}

// Nada se fuerza (arquitectura principio 12 y §13): ningún guion de git lleva -f (tampoco dentro
// de un grupo como -fd, ni el de test), una opción --force*, un + al principio de una palabra
// (un refspec), branch -D ni switch -C.
func TestGitScriptsForceNothing(t *testing.T) {
	shortF := regexp.MustCompile(`^-[a-zA-Z]*f`)
	// branch -D y switch -C, también con otras opciones delante o en un grupo (-qD).
	deleteOrReset := regexp.MustCompile(`\bbranch\b[^\n]*\s-[a-zA-Z]*D|\bswitch\b[^\n]*\s-[a-zA-Z]*C`)
	for name, script := range gitScripts() {
		for _, word := range strings.Fields(script) {
			word = strings.Trim(word, `"'`)
			if shortF.MatchString(word) || strings.HasPrefix(word, "--force") || strings.HasPrefix(word, "+") {
				t.Errorf("%s lleva %q", name, word)
			}
		}
		if m := deleteOrReset.FindString(script); m != "" {
			t.Errorf("%s lleva %q", name, m)
		}
	}
}

// clean, sin -f, borra también lo ignorado dentro del clon (arquitectura decisión 28).
func TestResetToCleansIgnored(t *testing.T) {
	clean := regexp.MustCompile(`git -c clean\.requireForce=false clean( -q)? -dx\n`)
	if !clean.MatchString(resetToScript) {
		t.Errorf("resetToScript no lleva git -c clean.requireForce=false clean -dx:\n%s", resetToScript)
	}
}
