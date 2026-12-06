---
description: Qué hay que respetar al tocar el paquete logging (una línea con un solo Write, el tachado del token, el orden de los writers, la rotación) y cómo se comportan slog y strings.Replacer.
---

# El log del Engine

El formato de la línea y el paquete están en
[`/software-factory/engine/internal/primitivas/logging/`](/software-factory/engine/internal/primitivas/logging/). Aquí va
lo que no se ve ahí.

`logging.New(dir, stdout, label, key, redact...)` no sabe nada de la SF: la etiqueta de las líneas
sin issue (`label`, «[factory]» para el Engine) y la clave del atributo que da el prefijo del issue
(`key`, `issue` para el Engine) son parámetros, y quien lo crea es `main`.

## Reglas al tocar el código

- **Una línea, un solo `Write`**: el handler monta la línea entera, la tacha con
  `strings.Replacer.Replace` y la escribe con un único `io.WriteString`. No se usa
  `Replacer.WriteString`: si hay algo que tachar, escribe la línea a trozos, y otra línea podría
  colarse en medio.
- **Las cadenas a tachar se ordenan de más larga a más corta**: `strings.NewReplacer` prueba los
  pares en el orden de los argumentos, y si una cadena que es prefijo de otra va antes, de la larga
  queda el resto en claro (`***123`). Las cadenas vacías se quitan: casarían en cada posición.
- **`stdout` va antes que el fichero en el `io.MultiWriter`** (ADR-01 de [ADR.md](ADR.md)): parece
  al revés, pero así un fallo del fichero no deja a la consola sin la línea.
- **El handler garantiza la línea única** (ADR-02): escapa los no imprimibles del mensaje y pone
  entre comillas los valores con espacios, comillas o no imprimibles.
- La línea no lleva nivel y `Debug` no sale, como en los handlers de `slog`.
- El atributo que se llama como `key` (para el Engine, `issue`) da el prefijo `[issue-N]` (`[key-N]`)
  solo fuera de cualquier grupo: dentro de un grupo es un atributo más. Sin él, la línea lleva
  `[label]`.

## Rotación por día

- El día de los logs viejos sale de su nombre, no de la fecha del fichero (ADR-03).
- La rotación no se queda atascada si falla a medias ni si alguien borra `engine.log` con el Engine
  en marcha (ADR-04). Los casos raros que no trata están en esa decisión.

## `slog`

- `slog.Logger` descarta el error que devuelve el handler: un fallo al escribir no le llega a nadie.
- `slog.Logger.WithGroup("")` no llama al handler. Para probar la rama de un grupo vacío del handler
  hay que llamarlo directamente: `logger.Handler().WithGroup("")`.
- `slog.Logger` deja pasar atributos con clave vacía: el handler los tiene que saltar.
- `slog.Logger` siempre pone la hora en el registro. El contrato de `slog.Handler` pide omitirla si
  es cero; el `lineHandler` no lo hace, porque solo se usa a través de `slog.Logger`.

## Pruebas

- Las pruebas que dependen de la fecha (la línea, la rotación, el borrado) van dentro de
  `synctest.Test`: con el reloj falso no fallan si se lanzan al cruzar la medianoche.
- Dentro de la burbuja de `synctest` el reloj se avanza con `<-time.After(d)` (`time.Sleep` lo
  prohíbe `forbidigo` también en los tests), y `sync.WaitGroup.Go` funciona.
- Dentro de la burbuja, la fecha de modificación de un fichero es la del reloj real, no la del
  falso.
- Para que falle la creación de `engine.log` se quita el permiso de escritura a la carpeta. Como
  root no falla, así que esas pruebas se saltan con `os.Geteuid() == 0`.
- Las pruebas se han pasado con varias `TZ` y con `-race`.
