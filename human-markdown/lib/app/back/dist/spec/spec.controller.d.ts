import { SpecFileService, type SpecJson } from './spec-file.service.js';
export declare class SpecController {
    private readonly specFile;
    constructor(specFile: SpecFileService);
    leer(): Promise<SpecJson>;
    version(): Promise<{
        version: string;
    }>;
}
