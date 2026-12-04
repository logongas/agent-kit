// Package brain carga y valida un Brain (brain.json, skills y plantilla) desde un fs.FS: el
// embebido en el binario (softwarefactory.Brains) o una carpeta local con --brain. El mismo camino
// sirve para los dos, así que un Brain inválido se detecta igual al arrancar. Además empaqueta lo
// que se copia al home del sandbox y da el contexto y el hash de la plantilla.
package brain
