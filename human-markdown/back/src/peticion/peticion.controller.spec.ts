import { BadGatewayException, ConflictException } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
import type { HerdrService } from './herdr.service.js';
import { PeticionController } from './peticion.controller.js';

const config = new ArranqueConfig('/tmp/spec.json', 'w1:p1', 3000, 't', '/f');

function crear(enviar: ReturnType<typeof vi.fn>): PeticionController {
  return new PeticionController({ enviar } as unknown as HerdrService, config);
}

describe('PeticionController', () => {
  it('envía el mensaje al panel de la configuración y devuelve lo de HerdrService', async () => {
    const enviar = vi.fn().mockResolvedValue({ aviso: 'ok' });

    const resultado = await crear(enviar).enviar({ mensaje: 'Cambia R-01' });

    expect(enviar).toHaveBeenCalledExactlyOnceWith('w1:p1', 'Cambia R-01');
    expect(resultado).toEqual({ aviso: 'ok' });
  });

  it('devuelve {} si HerdrService no trae aviso', async () => {
    const enviar = vi.fn().mockResolvedValue({});

    await expect(crear(enviar).enviar({ mensaje: 'x' })).resolves.toEqual({});
  });

  it.each([
    ['409', new ConflictException('bloqueado')],
    ['502', new BadGatewayException('herdr falla')],
  ])(
    'propaga el error %s de HerdrService sin tragárselo',
    async (_n, error) => {
      const enviar = vi.fn().mockRejectedValue(error);

      await expect(crear(enviar).enviar({ mensaje: 'x' })).rejects.toBe(error);
    },
  );
});
