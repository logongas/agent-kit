// Package agentrunner es lo que la SF necesita de un programa que ejecuta a un agente (hoy claude -p,
// mañana puede ser otro): la orden que lo lanza y lo que devuelve su salida. No sabe con qué programa
// se ejecuta: cada programa es otro paquete (protocolos/claude) que implementa Runner.
//
// No lanza la orden: quien la lanza (en un sandbox, con sus límites y sus ficheros de salida) es la
// SF. No sabe nada del contrato de los agentes de la SF (protocolos/agent): el structured_output lo
// devuelve tal cual.
package agentrunner
