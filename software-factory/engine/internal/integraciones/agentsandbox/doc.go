// Package agentsandbox lanza un agente, o una orden, en una VM aislada: lanza la orden del kit
// agent-sandbox.sh con proc, lee el result.json de su carpeta de resultados y traduce su código de
// salida a los errores del paquete.
//
// Lo que no se ve en el código:
//
//   - La carpeta de resultados es el contrato de la orden (agents_wiki/agent-sandbox/contrato.md):
//     tiene que no existir o estar vacía, así que cada ejecución lleva la suya.
//   - El agente puede hacer commits (--git rw) y no ve nada de la configuración de Claude de la
//     persona (--no-user-config): solo los skills que se le dan.
//   - Al vencer el plazo o cancelarse el contexto, la orden recibe SIGTERM y tiene un tiempo para
//     parar y borrar su VM.
//   - La verificación de una rama la lanza Exec. La del cierre, no: VerifyCommand da la orden de
//     shell, que lanza git-manager.sh close en su worktree temporal, y ReadExecResult lee cómo ha
//     ido.
package agentsandbox
