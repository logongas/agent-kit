package sandboxes

import (
	"fmt"

	"golang.org/x/sys/unix"
)

// KVM es el dispositivo que sbx necesita poder leer y escribir.
const KVM = "/dev/kvm"

// CheckMachine comprueba que la máquina sirve para los sandboxes: que kvm (KVM) se puede leer y
// escribir y que sbx, docker y git están instalados, que lo mira con lookPath (proc.Runner.LookPath).
// Devuelve el primer error, que para el Engine: no es de ningún issue.
func CheckMachine(kvm string, lookPath func(name string) (string, error)) error {
	if err := unix.Access(kvm, unix.R_OK|unix.W_OK); err != nil {
		return fmt.Errorf("sbx necesita leer y escribir %s: %w", kvm, err)
	}
	for _, name := range []string{"sbx", "docker", "git"} {
		if _, err := lookPath(name); err != nil {
			return fmt.Errorf("%s no está instalado: %w", name, err)
		}
	}
	return nil
}
