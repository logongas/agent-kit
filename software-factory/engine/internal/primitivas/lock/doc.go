// Package lock coge cerrojos flock de máquina sobre ficheros (en /run/lock): exclusivos sin espera,
// y exclusivos o compartidos con espera cancelable. No construye las rutas: lo hacen main y factory.
//
// Lo que no se ve en el código:
//
//   - flock es de la descripción de fichero abierta, no del proceso: dos aperturas del mismo
//     fichero en un mismo proceso se excluyen igual que entre procesos, y cerrar el fichero, o que
//     muera el proceso, suelta el cerrojo.
//   - os.OpenFile abre siempre con O_CLOEXEC: las órdenes que lanza proc no heredan el fichero, así
//     que un proceso que sobreviva al Engine (el daemon de sbx) no se queda con su cerrojo.
//   - flock sin LOCK_NB no se puede cancelar: la espera lo intenta con LOCK_NB cada segundo.
package lock
