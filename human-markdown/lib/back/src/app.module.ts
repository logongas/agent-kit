import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ErroresFilter } from './common/errores.filter.js';
import { ArranqueConfigModule } from './config/arranque-config.module.js';
import { FrontModule } from './front/front.module.js';
import { PeticionModule } from './peticion/peticion.module.js';
import { SeguridadModule } from './seguridad/seguridad.module.js';
import { SpecModule } from './spec/spec.module.js';
import { VistaModule } from './vista/vista.module.js';

@Module({
  imports: [
    ArranqueConfigModule,
    SeguridadModule,
    SpecModule,
    VistaModule,
    PeticionModule,
    // El último: su ruta recoge todo lo que no tiene otra.
    FrontModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ErroresFilter },
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
  ],
})
export class AppModule {}
