import { Module } from '@nestjs/common';
import { MarkdownToSpecService } from './markdown-to-spec.service.js';
import { SpecSemanticaService } from './spec-semantica.service.js';
import { SpecValidatorService } from './spec-validator.service.js';

@Module({
  providers: [
    SpecValidatorService,
    SpecSemanticaService,
    MarkdownToSpecService,
  ],
  exports: [SpecValidatorService, SpecSemanticaService, MarkdownToSpecService],
})
export class ConversionModule {}
