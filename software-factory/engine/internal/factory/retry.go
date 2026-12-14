package factory

import "context"

// infra repite op con Retrier.Do de managers/infra: el orden de las esperas y --run-once están allí.
func (f *factory) infra(ctx context.Context, what string, op func(context.Context) error) error {
	return f.retrier.Do(ctx, what, op)
}
