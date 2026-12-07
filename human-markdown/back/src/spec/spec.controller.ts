import { Controller, Get, Header } from '@nestjs/common';
import { SpecFileService, type SpecJson } from './spec-file.service.js';

/** Lectura de la especificación: solo HTTP, la lógica está en `SpecFileService`. */
@Controller()
export class SpecController {
  constructor(private readonly specFile: SpecFileService) {}

  /** La especificación completa. `no-store` para que el navegador no sirva una versión vieja tras el polling. */
  @Get('spec.json')
  @Header('Cache-Control', 'no-store')
  async leer(): Promise<SpecJson> {
    return (await this.specFile.leer()).json;
  }

  /**
   * La versión actual del fichero, para el polling del front (cada 2 s).
   * Barata: `SpecFileService` solo hace `stat` mientras el fichero no cambia.
   */
  @Get('spec/version')
  @Header('Cache-Control', 'no-store')
  async version(): Promise<{ version: string }> {
    return { version: await this.specFile.version() };
  }
}
