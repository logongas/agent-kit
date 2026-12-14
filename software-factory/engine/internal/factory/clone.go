package factory

import (
	"context"
)

// prepareClone prepara el clon como comprobación de waitFor: se
// espera mientras la rama de desarrollo no exista en GitHub, y con infra mientras git no llegue a
// GitHub. Un clon roto se vacía y se vuelve a clonar, una vez por Start; lo que falle después es
// fatal (ver Prepare de managers/workspace).
func (f *factory) prepareClone(ctx context.Context) error {
	return f.ws.Prepare(ctx, *f.cfg.GitAuthor, f.devOnGitHub)
}

// devOnGitHub da un *waitError si la rama de desarrollo no existe en GitHub o no se sabe.
func (f *factory) devOnGitHub(ctx context.Context) error {
	dev := f.cfg.DevBranch
	// Sin clon y sin reintentar: se mira antes de clonar, y el que espera es waitFor.
	sha, err := f.ws.RemoteSHAByURL(ctx, dev)
	switch {
	case err != nil:
		return notYet("mirar si la rama %s existe en GitHub: %v", dev, err)
	case sha == "":
		return notYet("la rama de desarrollo %s no existe en GitHub", dev)
	}
	return nil
}
