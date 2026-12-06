package factory

import "context"

// infra repite op con Retrier.Do de managers/infra: el orden de las esperas, el cerrojo compartido
// del daemon de sbx (el de f.boxes, que es su infra.Daemon) y --run-once están allí.
func (f *factory) infra(ctx context.Context, what string, op func(context.Context) error) error {
	return f.retrier.Do(ctx, what, op)
}
