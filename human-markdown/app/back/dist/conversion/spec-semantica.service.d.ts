import { ErrorConversion } from './parser/helpers.js';
import type { ModeloIntermedio } from './parser/parse-spec.js';
export declare class SpecSemanticaService {
    validar(m: ModeloIntermedio): ErrorConversion[];
}
