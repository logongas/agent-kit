import { ArranqueConfig } from '../config/arranque.config.js';
import { HerdrService, type PeticionEnviada } from './herdr.service.js';
import { type PeticionDto } from './peticion.schema.js';
export declare class PeticionController {
    private readonly herdr;
    private readonly config;
    constructor(herdr: HerdrService, config: ArranqueConfig);
    enviar({ mensaje }: PeticionDto): Promise<PeticionEnviada>;
}
