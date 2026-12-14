// Package agent es el contrato entre el Engine y los agentes del Brain: qué reciben (entrada.json)
// y qué devuelven (un JSON tipado por tipo de agente). La lectura del result.json que deja
// agent-sandbox es del paquete agentsandbox (integraciones/agentsandbox).
//
// Los esquemas de schemas/ son el contrato: los structs se decodifican de lo que ellos aceptan, y
// no al revés. Antes de cada sesión, factory escribe los de todos los tipos (el de decidir-fase ya
// con las fases del Brain, con Schema) en esquemas/<tipo>.v1.json, en la carpeta de entrada.json,
// que la VM del agente monta; contrato.md del Brain remite ahí sin copiarlos. El Engine acepta solo la versión
// vigente: un cambio incompatible crea <tipo>.v2.json, sube la versión del struct y adapta el Brain
// en el mismo commit.
package agent
