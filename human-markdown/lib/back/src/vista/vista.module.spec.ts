import { Test } from '@nestjs/testing';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArranqueConfig } from '../config/arranque.config.js';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { SpecFileService } from '../spec/spec-file.service.js';
import { SpecModule } from '../spec/spec.module.js';
import { VistaModule } from './vista.module.js';
import { VistaService } from './vista.service.js';

describe('VistaModule', () => {
  let carpeta: string;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-vista-modulo-'));
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  it('exporta VistaService, que se crea con la ArranqueConfig y el SpecFileService de SpecModule', async () => {
    const ruta = join(carpeta, 'spec.json');
    await writeFile(ruta, '{"vista":{}}\n');
    const modulo = await Test.createTestingModule({ imports: [VistaModule] })
      .overrideProvider(ArranqueConfig)
      .useValue(new ArranqueConfig(ruta, 'w1:p1', 3000, 'token', '/tmp/f'))
      .compile();

    const vista = modulo.get(VistaService);
    const specFile = modulo.get(SpecFileService, { strict: false });
    await specFile.leer();
    const { version } = await vista.aplicar({
      revisado: { 'R-01': { huella: 'aaaaaaaa' } },
    });

    expect(JSON.parse(await readFile(ruta, 'utf8'))).toMatchObject({
      vista: { revisado: { 'R-01': { huella: 'aaaaaaaa' } } },
    });
    // Comparten SpecFileService: el que lee ve lo que escribió VistaService.
    expect((await specFile.leer()).version).toBe(version);
    expect(Reflect.getMetadata('exports', VistaModule)).toContain(VistaService);
    expect(Reflect.getMetadata('imports', VistaModule)).toEqual(
      expect.arrayContaining([ArranqueConfigModule, SpecModule]),
    );
    await modulo.close();
  });
});
