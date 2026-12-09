import { comprobarAgente } from './comprobar-agente.js';
import type { HerdrService } from './herdr.service.js';

const herdrCon = (agente: ReturnType<typeof vi.fn>) =>
  ({ agente }) as unknown as Pick<HerdrService, 'agente'>;

describe('comprobarAgente', () => {
  it('el panel tiene un agente (cualquiera): null', async () => {
    const agente = vi.fn().mockResolvedValue({ agente: 'codex' });

    await expect(
      comprobarAgente('w1:p1', herdrCon(agente)),
    ).resolves.toBeNull();
    expect(agente).toHaveBeenCalledExactlyOnceWith('w1:p1');
  });

  it('el panel no existe o no tiene agente: mensaje con el panel', async () => {
    const agente = vi.fn().mockResolvedValue(null);

    await expect(comprobarAgente('w9:p9', herdrCon(agente))).resolves.toBe(
      'El panel w9:p9 no existe o no tiene ningún agente',
    );
  });

  it('herdr falla: mensaje con el motivo, sin lanzar', async () => {
    const agente = vi.fn().mockRejectedValue(new Error('herdr no responde'));

    await expect(comprobarAgente('w1:p1', herdrCon(agente))).resolves.toBe(
      'No se pudo consultar herdr: herdr no responde',
    );
  });
});
