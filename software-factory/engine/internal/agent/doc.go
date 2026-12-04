// Package agent es el contrato entre el Engine y los agentes del Brain: qué reciben (entrada.json)
// y qué devuelven (un JSON tipado por tipo de agente), y la lectura de la salida de claude -p, de
// la que salen ese JSON, los datos de telemetría y si se agotó la cuota.
//
// Los esquemas de schemas/ son el contrato: los structs se decodifican de lo que ellos aceptan, y
// no al revés. Antes de cada sesión, factory copia los de todos los tipos (el de decidir-fase ya
// con las fases del Brain, con Schema) a ~/factory/esquemas/<tipo>.v1.json del sandbox, junto a
// entrada.json; contrato.md del Brain remite ahí sin copiarlos. El Engine acepta solo la versión
// vigente: un cambio incompatible crea <tipo>.v2.json, sube la versión del struct y adapta el Brain
// en el mismo commit.
package agent
