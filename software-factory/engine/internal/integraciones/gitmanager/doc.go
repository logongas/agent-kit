// Package gitmanager es el git de las ramas de issue que toca el remoto, la rama base o hace
// merges: lanza la orden del kit git-manager.sh con proc, lee su --json y traduce su código de
// salida a los errores del paquete.
//
// Cada método de Client es el subcomando que se llama igual; Continue y Abort son
// «update --continue» y «update --abort».
//
// Lo que no se ve en el código:
//
//   - El token va en el entorno (GIT_MANAGER_TOKEN), nunca en los argumentos.
//   - Como el resto del git del Engine, no lee la configuración de git de la persona (ADR-02 de
//     agents_wiki/software-factory/integraciones/git/ADR.md), ni hereda cabeceras ni opciones: la
//     orden no lo hace por sí sola.
//   - La lista de ficheros de los códigos 10 y 16 llega en el JSON; la del 15, solo en el mensaje
//     de error, que es parte del contrato de la orden.
//   - close y la verificación que lanza escriben en el mismo stderr: los mensajes de la orden se
//     reconocen por su prefijo «git-manager.sh: error: ».
package gitmanager
