// Package proc lanza las órdenes del host (git, gh y las órdenes del kit). Es el único paquete que importa
// os/exec, también en las pruebas.
//
// Cada orden va en su propio grupo de procesos y, si no se le da otra, con /dev/null como entrada,
// por lo aprendido con la versión en bash:
//
//   - Matar solo al padre deja vivos a los hijos y a los nietos. Por eso, al vencer el límite o
//     cancelarse el contexto, las señales van al grupo entero, y no con cmd.Cancel, que solo mata
//     al padre. Al acabar, un SIGKILL al grupo mata a los que queden.
//   - Un hijo vivo que se queda las tuberías de la salida deja Wait esperando aunque la orden haya
//     acabado; si salió del grupo (setsid), ninguna señal al grupo lo alcanza. WaitDelay se usa
//     solo para dejar de esperar a esas tuberías: como el contexto de exec no se cancela, no mata
//     a nadie.
//   - Con su propio grupo, un Ctrl+C en la terminal no llega a los hijos: la parada la gestiona el
//     Engine.
//   - Un proceso de un grupo de fondo que lee la terminal recibe SIGTTIN y se queda parado para
//     siempre, sin que se vea. sbx, que lanza agent-sandbox, tras actualizarse pregunta en la
//     terminal si reinicia su daemon. Con /dev/null como entrada, leer da EOF enseguida.
//   - sbx captura SIGTERM y puede no acabar: tras Grace, SIGKILL al grupo.
//
// Las goroutines del Engine están solo aquí: la copia de las tuberías y el temporizador que mata
// el grupo.
package proc
