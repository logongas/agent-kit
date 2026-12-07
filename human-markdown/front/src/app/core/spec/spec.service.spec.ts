import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SpecJson, SpecVista } from '../../api/spec/spec.model';
import { PendienteService } from '../revision/pendiente.service';
import { RevisionService } from '../revision/revision.service';
import { PosicionesService } from '../vista/posiciones.service';
import { huella as huellaDe } from './referencias';
import { INTERVALO_VERSION_MS, SpecService } from './spec.service';

const URL_SPEC = '/api/spec.json';
const URL_VERSION = '/api/spec/version';

function jsonCon(titulo: string, vista?: SpecVista): SpecJson {
  return {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo,
    resumen: '',
    problema: '',
    actores: [],
    requisitos: [{ id: 'R-01', texto: 'Uno', prioridad: 'imprescindible' }],
    datos: { entidades: [] },
    casosUso: [],
    pantallas: { lista: [] },
    supuestos: [{ id: 'S-01', texto: 'Un supuesto' }],
    vista,
  };
}

describe('SpecService (polling de versión)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  /** Deja que se resuelvan las promesas pendientes y que Angular procese los cambios de las señales. */
  async function asentar() {
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
  }

  /** Crea el servicio (sale ya la consulta de versión y, tras el primer `tick`, la carga del spec.json). */
  function crear(): SpecService {
    const servicio = TestBed.inject(SpecService);
    TestBed.tick();
    return servicio;
  }

  /**
   * Arranque completo y estable: contesta la carga del spec.json, la primera versión conocida y la recarga única de
   * la línea base. Al acabar, el servicio conoce `version` y no queda ninguna petición pendiente.
   */
  async function cargar(json: SpecJson = jsonCon('Primera'), version = 'v1') {
    const servicio = crear();
    http.expectOne(URL_SPEC).flush(json);
    await asentar();
    http.expectOne(URL_VERSION).flush({ version });
    await asentar();
    const lineaBase = recargas();
    expect(lineaBase).toHaveLength(1);
    lineaBase[0].flush(json);
    await asentar();
    return servicio;
  }

  /** Deja pasar un intervalo y devuelve la consulta de versión que ha salido. */
  async function pasarIntervalo(): Promise<TestRequest> {
    await vi.advanceTimersByTimeAsync(INTERVALO_VERSION_MS);
    return http.expectOne(URL_VERSION);
  }

  /** Un intervalo completo: sale la consulta y se contesta con esa versión. */
  async function sondear(version: string) {
    (await pasarIntervalo()).flush({ version });
    await asentar();
  }

  /** Las peticiones de spec.json que ha lanzado una recarga (y las consume; las abortadas no cuentan). */
  function recargas(): TestRequest[] {
    TestBed.tick();
    return http.match(URL_SPEC).filter((req) => !req.cancelled);
  }

  describe('línea base: el spec.json cargado y la primera versión conocida', () => {
    it('consulta la versión nada más crearse, sin esperar un intervalo', () => {
      crear();
      const consulta = http.expectOne(URL_VERSION);
      expect(consulta.request.method).toBe('GET');
      expect(vi.getTimerCount()).toBeGreaterThan(0);
    });

    it('si el spec.json cambió entre su carga y la primera versión conocida, lo recarga y se ve el cambio', async () => {
      const servicio = crear();
      http.expectOne(URL_SPEC).flush(jsonCon('Vieja'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Vieja');
      // Cuando se conoce la versión el back ya tiene el spec.json nuevo, que lo cargado no tiene.
      http.expectOne(URL_VERSION).flush({ version: 'v2' });
      await asentar();
      const lineaBase = recargas();
      expect(lineaBase).toHaveLength(1);
      expect(lineaBase[0].request.method).toBe('GET');
      lineaBase[0].flush(jsonCon('Nueva'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Nueva');
    });

    it('la recarga de la línea base se hace una sola vez', async () => {
      await cargar(jsonCon('Primera'), 'v1');
      await sondear('v1');
      await sondear('v1');
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });

    it('durante la recarga de la línea base se conserva el modelo y no se vuelve en blanco', async () => {
      const servicio = crear();
      http.expectOne(URL_SPEC).flush(jsonCon('Vieja'));
      await asentar();
      const modelo = servicio.modelo();
      http.expectOne(URL_VERSION).flush({ version: 'v1' });
      await asentar();
      expect(recargas()).toHaveLength(1);
      expect(servicio.recurso.hasValue()).toBe(true);
      expect(servicio.modelo()).toBe(modelo);
    });

    it('si la versión llega mientras el spec.json aún carga, la recarga espera al siguiente intervalo', async () => {
      const servicio = crear();
      const carga = http.expectOne(URL_SPEC);
      http.expectOne(URL_VERSION).flush({ version: 'v1' });
      await asentar();
      // Aún cargando no se puede recargar, y la carga en vuelo salió antes de conocer la versión.
      expect(recargas()).toHaveLength(0);
      carga.flush(jsonCon('Vieja'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Vieja');
      expect(recargas()).toHaveLength(0);
      (await pasarIntervalo()).flush({ version: 'v1' });
      await asentar();
      const lineaBase = recargas();
      expect(lineaBase).toHaveLength(1);
      lineaBase[0].flush(jsonCon('Nueva'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Nueva');
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });

    it('un cambio de versión mientras la carga inicial sigue en vuelo tampoco se pierde', async () => {
      const servicio = crear();
      const carga = http.expectOne(URL_SPEC);
      http.expectOne(URL_VERSION).flush({ version: 'v1' });
      await asentar();
      (await pasarIntervalo()).flush({ version: 'v2' });
      await asentar();
      expect(recargas()).toHaveLength(0);
      carga.flush(jsonCon('Vieja'));
      await asentar();
      (await pasarIntervalo()).flush({ version: 'v2' });
      await asentar();
      const pendiente = recargas();
      expect(pendiente).toHaveLength(1);
      pendiente[0].flush(jsonCon('Nueva'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Nueva');
    });

    it('si la primera consulta de versión falla, el siguiente intervalo la repite y hace la recarga de la línea base', async () => {
      const servicio = crear();
      http.expectOne(URL_SPEC).flush(jsonCon('Vieja'));
      http.expectOne(URL_VERSION).error(new ProgressEvent('error'));
      await asentar();
      expect(recargas()).toHaveLength(0);
      (await pasarIntervalo()).flush({ version: 'v1' });
      await asentar();
      const lineaBase = recargas();
      expect(lineaBase).toHaveLength(1);
      lineaBase[0].flush(jsonCon('Nueva'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Nueva');
    });

    it('anotar una versión antes de conocer la primera no se salta la recarga de la línea base', async () => {
      const servicio = crear();
      http.expectOne(URL_SPEC).flush(jsonCon('Vieja'));
      await asentar();
      const enVuelo = http.expectOne(URL_VERSION);
      servicio.anotarVersion('v2');
      enVuelo.flush({ version: 'v1' });
      await asentar();
      expect(recargas()).toHaveLength(0);
      (await pasarIntervalo()).flush({ version: 'v2' });
      await asentar();
      const lineaBase = recargas();
      expect(lineaBase).toHaveLength(1);
      lineaBase[0].flush(jsonCon('Nueva'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Nueva');
      await sondear('v2');
      expect(recargas()).toHaveLength(0);
    });

    it('un cambio justo después de la línea base se ve en el primer intervalo', async () => {
      const servicio = await cargar(jsonCon('Primera'), 'v1');
      await sondear('v2');
      const peticiones = recargas();
      expect(peticiones).toHaveLength(1);
      peticiones[0].flush(jsonCon('Segunda'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Segunda');
    });
  });

  describe('sin cambio de versión', () => {
    it('no vuelve a consultar antes de que pase el intervalo', async () => {
      await cargar();
      await vi.advanceTimersByTimeAsync(INTERVALO_VERSION_MS - 1);
      http.expectNone(URL_VERSION);
    });

    it('tras el arranque, la misma versión en el primer intervalo no recarga', async () => {
      await cargar();
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });

    it('con la misma versión en varios intervalos no recarga nunca', async () => {
      const servicio = await cargar();
      const modelo = servicio.modelo();
      await sondear('v1');
      await sondear('v1');
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
      expect(servicio.modelo()).toBe(modelo);
    });
  });

  describe('con cambio de versión', () => {
    it('recarga el spec.json una sola vez', async () => {
      await cargar();
      await sondear('v1');
      await sondear('v2');
      const peticiones = recargas();
      expect(peticiones).toHaveLength(1);
      expect(peticiones[0].request.method).toBe('GET');
    });

    it('tras la recarga, la misma versión nueva ya no vuelve a recargar', async () => {
      await cargar();
      await sondear('v1');
      await sondear('v2');
      recargas()[0].flush(jsonCon('Segunda'));
      await asentar();
      await sondear('v2');
      await sondear('v2');
      expect(recargas()).toHaveLength(0);
    });

    it('el modelo pasa a ser el del spec.json nuevo', async () => {
      const servicio = await cargar(jsonCon('Primera'));
      expect(servicio.modelo()?.json.titulo).toBe('Primera');
      await sondear('v1');
      await sondear('v2');
      recargas()[0].flush(jsonCon('Segunda'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Segunda');
    });

    it('un segundo cambio vuelve a recargar', async () => {
      await cargar();
      await sondear('v1');
      await sondear('v2');
      recargas()[0].flush(jsonCon('Segunda'));
      await asentar();
      await sondear('v3');
      expect(recargas()).toHaveLength(1);
    });

    it('un cambio de versión con una recarga en vuelo queda pendiente y se recarga cuando ésta acaba', async () => {
      const servicio = await cargar(jsonCon('Primera'));
      await sondear('v2');
      const enVuelo = recargas();
      expect(enVuelo).toHaveLength(1);
      // Con otra recarga en vuelo no se puede recargar: el cambio no se da por visto.
      await sondear('v3');
      expect(recargas()).toHaveLength(0);
      enVuelo[0].flush(jsonCon('Segunda'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Segunda');
      await sondear('v3');
      const pendiente = recargas();
      expect(pendiente).toHaveLength(1);
      pendiente[0].flush(jsonCon('Tercera'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Tercera');
      await sondear('v3');
      expect(recargas()).toHaveLength(0);
    });

    it('durante la recarga se conserva el modelo anterior', async () => {
      const servicio = await cargar(jsonCon('Primera'));
      await sondear('v1');
      await sondear('v2');
      expect(recargas()).toHaveLength(1);
      expect(servicio.modelo()?.json.titulo).toBe('Primera');
    });

    it('si la recarga falla, se conserva el último modelo bueno', async () => {
      const servicio = await cargar(jsonCon('Primera'));
      const modelo = servicio.modelo();
      await sondear('v1');
      await sondear('v2');
      recargas()[0].flush('error', { status: 500, statusText: 'Server Error' });
      await asentar();
      expect(servicio.recurso.status()).toBe('error');
      expect(servicio.modelo()).toBe(modelo);
    });

    it('si la recarga falla, el siguiente intervalo la reintenta aunque la versión no cambie', async () => {
      const servicio = await cargar(jsonCon('Primera'));
      await sondear('v1');
      await sondear('v2');
      recargas()[0].flush('error', { status: 500, statusText: 'Server Error' });
      await asentar();
      await sondear('v2');
      const reintento = recargas();
      expect(reintento).toHaveLength(1);
      reintento[0].flush(jsonCon('Segunda'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Segunda');
    });

    it('si la primera carga falló, la primera versión conocida la reintenta', async () => {
      const servicio = crear();
      http.expectOne(URL_SPEC).flush('error', { status: 503, statusText: 'Service Unavailable' });
      await asentar();
      expect(servicio.modelo()).toBeNull();
      http.expectOne(URL_VERSION).flush({ version: 'v1' });
      await asentar();
      const reintento = recargas();
      expect(reintento).toHaveLength(1);
      reintento[0].flush(jsonCon('Primera'));
      await asentar();
      expect(servicio.modelo()?.json.titulo).toBe('Primera');
    });
  });

  describe('anotarVersion', () => {
    it('una versión anotada no provoca una recarga', async () => {
      const servicio = await cargar();
      await sondear('v1');
      servicio.anotarVersion('v2');
      await sondear('v2');
      expect(recargas()).toHaveLength(0);
    });

    it('anotar antes del primer intervalo también evita la recarga', async () => {
      const servicio = await cargar();
      servicio.anotarVersion('v1');
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });

    it('después de anotar, un cambio ajeno sí recarga', async () => {
      const servicio = await cargar();
      await sondear('v1');
      servicio.anotarVersion('v2');
      await sondear('v2');
      await sondear('v3');
      expect(recargas()).toHaveLength(1);
    });

    it('una consulta en vuelo cuando se anota se descarta y no pisa la versión anotada', async () => {
      const servicio = await cargar();
      await sondear('v1');
      const enVuelo = await pasarIntervalo();
      servicio.anotarVersion('v2');
      // Responde con la versión anterior a la escritura: se ignora.
      enVuelo.flush({ version: 'v1' });
      await asentar();
      expect(recargas()).toHaveLength(0);
      // Si se hubiera guardado «v1», este intervalo vería «v2» como un cambio ajeno.
      await sondear('v2');
      expect(recargas()).toHaveLength(0);
    });

    it('una consulta en vuelo descartada deja que el siguiente intervalo consulte otra vez', async () => {
      const servicio = await cargar();
      const enVuelo = await pasarIntervalo();
      servicio.anotarVersion('v1');
      enVuelo.flush({ version: 'v0' });
      await asentar();
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });
  });

  describe('errores de red', () => {
    it('un error al consultar la versión no recarga ni lanza excepciones', async () => {
      await cargar();
      (await pasarIntervalo()).flush('caído', { status: 503, statusText: 'Service Unavailable' });
      await asentar();
      expect(recargas()).toHaveLength(0);
    });

    it('un error de red no para el polling: el siguiente intervalo vuelve a consultar', async () => {
      await cargar();
      (await pasarIntervalo()).error(new ProgressEvent('error'));
      await asentar();
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });

    it('varios errores seguidos tampoco paran el polling', async () => {
      await cargar();
      for (let i = 0; i < 3; i++) {
        (await pasarIntervalo()).error(new ProgressEvent('error'));
        await asentar();
      }
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });

    it('al volver el back, un cambio de versión respecto a la última conocida recarga', async () => {
      await cargar();
      await sondear('v1');
      (await pasarIntervalo()).error(new ProgressEvent('error'));
      await asentar();
      (await pasarIntervalo()).error(new ProgressEvent('error'));
      await asentar();
      await sondear('v2');
      expect(recargas()).toHaveLength(1);
    });
  });

  describe('consultas sin solaparse', () => {
    it('si una consulta sigue en vuelo, el siguiente intervalo no lanza otra', async () => {
      await cargar();
      const primera = await pasarIntervalo();
      await vi.advanceTimersByTimeAsync(INTERVALO_VERSION_MS * 3);
      http.expectNone(URL_VERSION);
      primera.flush({ version: 'v1' });
      await asentar();
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });

    it('si la consulta en vuelo acaba en error, se vuelve a consultar en el intervalo siguiente', async () => {
      await cargar();
      const primera = await pasarIntervalo();
      await vi.advanceTimersByTimeAsync(INTERVALO_VERSION_MS);
      http.expectNone(URL_VERSION);
      primera.error(new ProgressEvent('error'));
      await asentar();
      await sondear('v1');
      expect(recargas()).toHaveLength(0);
    });
  });

  describe('al destruir el servicio', () => {
    it('el intervalo se para y no vuelve a consultar', async () => {
      await cargar();
      await sondear('v1');
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      TestBed.resetTestingModule();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(INTERVALO_VERSION_MS * 5);
      http.expectNone(URL_VERSION);
    });

    it('un módulo nuevo vuelve a tener su propio polling', async () => {
      await cargar();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpTestingController);
      await cargar();
      await sondear('v1');
    });
  });

  describe('las señales que cuelgan del spec toman el vista nuevo tras una recarga', () => {
    async function recargarCon(json: SpecJson) {
      await sondear('v1');
      await sondear('v2');
      recargas()[0].flush(json);
      await asentar();
    }

    it('RevisionService toma vista.revisado nuevo', async () => {
      await cargar(jsonCon('Primera'));
      const revision = TestBed.inject(RevisionService);
      expect(revision.estado('R-01')).toBe('no');
      const huella = TestBed.inject(SpecService).m.revisables.get('R-01')!.huella;

      await recargarCon(
        jsonCon('Segunda', { revisado: { 'R-01': { huella, fecha: '2026-12-07' } } }),
      );

      expect(revision.estado('R-01')).toBe('ok');
      expect(revision.fecha('R-01')).toBe('2026-12-07');
    });

    it('PendienteService toma vista.pendiente nuevo', async () => {
      await cargar(jsonCon('Primera'));
      const pendiente = TestBed.inject(PendienteService);
      const supuesto = pendiente.items()[0];
      expect(pendiente.enviado(supuesto)).toBe(false);

      await recargarCon(
        jsonCon('Segunda', {
          pendiente: { 'S-01': { huella: huellaDe(supuesto.texto), decision: 'confirmado' } },
        }),
      );

      expect(pendiente.enviado(pendiente.items()[0])).toBe(true);
      expect(pendiente.decision(pendiente.items()[0])?.decision).toBe('confirmado');
    });

    it('PosicionesService toma vista.posiciones nuevo', async () => {
      await cargar(jsonCon('Primera'));
      const posiciones = TestBed.inject(PosicionesService);
      expect(posiciones.posiciones('diagramas-entidades')).toBeNull();

      await recargarCon(
        jsonCon('Segunda', { posiciones: { 'diagramas-entidades': { Cuenta: { x: 10, y: 20 } } } }),
      );

      expect(posiciones.posiciones('diagramas-entidades')).toEqual({ Cuenta: { x: 10, y: 20 } });
    });

    it('si la recarga falla, los servicios conservan lo que tenían', async () => {
      await cargar(
        jsonCon('Primera', { posiciones: { 'diagramas-entidades': { Cuenta: { x: 1, y: 2 } } } }),
      );
      const posiciones = TestBed.inject(PosicionesService);
      expect(posiciones.posiciones('diagramas-entidades')).toEqual({ Cuenta: { x: 1, y: 2 } });
      await sondear('v1');
      await sondear('v2');
      recargas()[0].flush('error', { status: 500, statusText: 'Server Error' });
      await asentar();
      expect(posiciones.posiciones('diagramas-entidades')).toEqual({ Cuenta: { x: 1, y: 2 } });
    });
  });
});
