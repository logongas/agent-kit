// Package brain carga y valida un Brain (brain.json y skills) desde un fs.FS: el embebido en el
// binario (softwarefactory.Brains) o una carpeta local con --brain. El mismo camino sirve para los
// dos, así que un Brain inválido se detecta igual al arrancar. Además da su carpeta, de la que
// salen los skills de los agentes.
package brain
