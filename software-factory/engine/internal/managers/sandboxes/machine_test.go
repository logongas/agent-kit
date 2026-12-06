package sandboxes

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckMachine(t *testing.T) {
	kvm := filepath.Join(t.TempDir(), "kvm")
	if err := os.WriteFile(kvm, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	lookPath := func(missing string) func(string) (string, error) {
		return func(name string) (string, error) {
			if name == missing {
				return "", errors.New("no está en el PATH")
			}
			return "/usr/bin/" + name, nil
		}
	}
	if err := CheckMachine(kvm, lookPath("")); err != nil {
		t.Errorf("CheckMachine con todo = %v; se esperaba nil", err)
	}
	if err := CheckMachine(kvm+"-no-existe", lookPath("")); err == nil || !strings.Contains(err.Error(), "-no-existe") {
		t.Errorf("CheckMachine sin kvm = %v; se esperaba un error que nombre el dispositivo", err)
	}
	for _, missing := range []string{"sbx", "docker", "git"} {
		if err := CheckMachine(kvm, lookPath(missing)); err == nil || !strings.Contains(err.Error(), missing+" no está instalado") {
			t.Errorf("CheckMachine sin %s = %v; se esperaba %q", missing, err, missing+" no está instalado")
		}
	}
}
