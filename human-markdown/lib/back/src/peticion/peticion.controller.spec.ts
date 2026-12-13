import { BadGatewayException, ConflictException } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
import type { HerdrService } from './herdr.service.js';
import { MENSAJE_SIN_PANEL } from './panel-requerido.js';
import { PeticionController } from './peticion.controller.js';

const config = new ArranqueConfig('/tmp/spec.json', 'w1:p1', 3000, 't', '/f');

function crear(
  enviar: ReturnType<typeof vi.fn>,
  configuracion: ArranqueConfig = config,
): PeticionController {
  return new PeticionController(
    { enviar } as unknown as HerdrService,
    configuracion,
  );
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

  it('sin panel (servidor arrancado sin --panel): 409 con su mensaje y sin llamar a herdr', async () => {
    const enviar = vi.fn();
    const sinPanel = new ArranqueConfig(
      '/tmp/spec.json',
      null,
      3000,
      't',
      '/f',
    );

    const resultado = crear(enviar, sinPanel).enviar({ mensaje: 'x' });

    await expect(resultado).rejects.toBeInstanceOf(ConflictException);
    await expect(resultado).rejects.toMatchObject({
      message: MENSAJE_SIN_PANEL,
    });
    expect(enviar).not.toHaveBeenCalled();
  });
});
