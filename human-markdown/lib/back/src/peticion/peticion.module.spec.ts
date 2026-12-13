import { Test } from '@nestjs/testing';
import { ArranqueConfig } from '../config/arranque.config.js';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { EJECUTAR_PROCESO, type EjecutarProceso } from './ejecutar-proceso.js';
import { HerdrService } from './herdr.service.js';
import { AgenteController } from './agente.controller.js';
import { PeticionController } from './peticion.controller.js';
import { PeticionModule } from './peticion.module.js';

const config = new ArranqueConfig('/tmp/spec.json', 'w1:p1', 3000, 't', '/f');

describe('PeticionModule', () => {
  it('exporta HerdrService, que usa la ejecución de procesos inyectada', async () => {
    const ejecutar = vi
      .fn<EjecutarProceso>()
      .mockResolvedValue({ stdout: 'ok\n', stderr: '' });
    const modulo = await Test.createTestingModule({
      imports: [PeticionModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(config)
      .overrideProvider(EJECUTAR_PROCESO)
      .useValue(ejecutar)
      .compile();

    const herdr = modulo.get(HerdrService);

    await expect(herdr.enviar('w1:p1', 'hola')).resolves.toEqual({
      aviso: 'ok',
    });
    expect(ejecutar).toHaveBeenCalledWith('herdr', [
      'agent',
      'prompt',
      'w1:p1',
      'hola',
    ]);
  });

  it('se puede sustituir HerdrService entero con overrideProvider', async () => {
    const falso = { enviar: vi.fn(), agente: vi.fn() };
    const modulo = await Test.createTestingModule({
      imports: [PeticionModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(config)
      .overrideProvider(HerdrService)
      .useValue(falso)
      .compile();

    expect(modulo.get(HerdrService)).toBe(falso);
  });

  it('declara PeticionController, importa ArranqueConfigModule y sigue exportando HerdrService', async () => {
    const enviar = vi.fn().mockResolvedValue({});
    const modulo = await Test.createTestingModule({
      imports: [PeticionModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(config)
      .overrideProvider(HerdrService)
      .useValue({ enviar, agente: vi.fn() })
      .compile();

    // El controller recibe el HerdrService del módulo y la ArranqueConfig.
    await modulo.get(PeticionController).enviar({ mensaje: 'hola' });

    expect(enviar).toHaveBeenCalledExactlyOnceWith('w1:p1', 'hola');
    expect(Reflect.getMetadata('controllers', PeticionModule)).toContain(
      PeticionController,
    );
    expect(Reflect.getMetadata('controllers', PeticionModule)).toContain(
      AgenteController,
    );
    expect(modulo.get(AgenteController).obtener()).toEqual({ panel: 'w1:p1' });
    expect(Reflect.getMetadata('imports', PeticionModule)).toContain(
      ArranqueConfigModule,
    );
    expect(Reflect.getMetadata('exports', PeticionModule)).toContain(
      HerdrService,
    );
  });
});
