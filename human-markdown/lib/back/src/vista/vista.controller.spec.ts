import { VistaController } from './vista.controller.js';
import type { CambiosVistaDto } from './vista.schema.js';
import type { VistaService } from './vista.service.js';

describe('VistaController', () => {
  it('delega en VistaService.aplicar con los cambios y devuelve su resultado', async () => {
    const aplicar = vi.fn().mockResolvedValue({ version: '123-456' });
    const controller = new VistaController({
      aplicar,
    } as unknown as VistaService);
    const cambios: CambiosVistaDto = {
      revisado: { 'R-01': { huella: 'aaaaaaaa' }, 'R-02': null },
    };

    const resultado = await controller.aplicar(cambios);

    expect(aplicar).toHaveBeenCalledExactlyOnceWith(cambios);
    expect(resultado).toEqual({ version: '123-456' });
  });

  it('propaga el error de VistaService sin tragárselo', async () => {
    const aplicar = vi.fn().mockRejectedValue(new Error('no es un JSON'));
    const controller = new VistaController({
      aplicar,
    } as unknown as VistaService);

    await expect(
      controller.aplicar({ revisado: { 'R-01': null } }),
    ).rejects.toThrow('no es un JSON');
  });
});
