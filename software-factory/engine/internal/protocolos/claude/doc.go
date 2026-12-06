// Package claude es la implementación de agentrunner.Runner para claude -p: monta los argumentos de la
// orden y lee su salida (--output-format json): la sesión, los datos de telemetría y si se agotó la
// cuota.
//
// No lanza la orden: quien la lanza (en un sandbox, con sus límites y sus ficheros de salida) es la
// SF. No sabe nada del contrato de los agentes de la SF: el structured_output lo devuelve tal cual.
package claude
