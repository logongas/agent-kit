import { Module } from '@nestjs/common';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { FrontController } from './front.controller.js';
import { FrontService } from './front.service.js';

/**
 * Sirve el front compilado (`ArranqueConfig.front`) con el token inyectado en
 * el `index.html`. Debe ir el último en los `imports` de `AppModule`: su ruta
 * recoge todo lo que no tiene otra.
 */
@Module({
  imports: [ArranqueConfigModule],
  controllers: [FrontController],
  providers: [FrontService],
})
export class FrontModule {}
