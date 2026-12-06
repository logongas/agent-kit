---
description: Por qué el log escribe, escapa y rota como lo hace y qué se descartó.
---

# Decisiones del log

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · En el `io.MultiWriter` del log va primero `stdout` y después el fichero

**Contexto:** el log se escribe con un `io.MultiWriter` del fichero y `stdout`.
`io.MultiWriter` se para en el primer writer que falla, y `slog.Logger` descarta el error que
devuelve el handler: lo que no llegue al segundo writer se pierde sin aviso. El fallo persistente
probable es el del fichero (disco lleno, demasiados ficheros abiertos, rotación imposible, o un
error al cerrar el viejo o al borrar los antiguos con la línea ya escrita). Que falle `stdout` con
el proceso vivo es raro: SIGHUP lo mata, `nohup` lo redirige a un fichero y una tubería rota da
SIGPIPE.
**Decisión:** `io.MultiWriter(stdout, file)`
(`/software-factory/engine/internal/primitivas/logging/logging.go`). Tomada por consenso en un debate.
**Alternativas descartadas:** el fichero primero, que parece lo natural: protege del caso raro y
pierde la línea en la consola en el probable. Un writer propio que escriba en los dos aunque falle
uno: sería una capa más para un caso raro.
**Consecuencias:** si falla `stdout`, el fichero pierde esa línea. El orden parece estar al revés
al leerlo, pero no se cambia.

## ADR-02 · El handler escapa los caracteres no imprimibles del mensaje

**Contexto:** el log escribe una línea por suceso. Un mensaje con un salto de línea
(un error de otra biblioteca, un texto de GitHub) partiría la línea, y los valores de los
atributos ya van entre comillas si llevan algo así.
**Decisión:** el `lineHandler` escapa los no imprimibles del mensaje al estilo de Go
(`strconv.Quote`) pero sin las comillas
(`/software-factory/engine/internal/primitivas/logging/handler.go`). Un mensaje normal sale tal cual.
**Alternativas descartadas:** confiar en que quien registra ponga el texto variable en atributos y
no en el mensaje: una regla que nadie vigila no garantiza la línea única.
**Consecuencias:** un `\n` en un mensaje sale como los dos caracteres `\n`. Lo de una línea por
suceso lo garantiza el handler, no quien llama.

## ADR-03 · El día de un log rotado sale de su nombre, no de la fecha del fichero

**Contexto:** al rotar hay que saber de qué día es cada `engine-AAAA-MM-DD.log` para borrar los de
más de 30 días. La fecha de modificación cambia con solo tocar el fichero, y dentro de
`testing/synctest` es la del reloj real, no la del falso, así que no se podría probar.
**Decisión:** la edad de un log viejo sale de la fecha de su nombre; los ficheros con un nombre que
no casa no se tocan. La fecha de modificación solo se usa para el `engine.log` que deja otro
arranque, que no lleva fecha en el nombre: es del día en que se escribió por última vez.
**Alternativas descartadas:** la fecha de modificación para todos.
**Consecuencias:** renombrar a mano un log viejo cambia cuándo se borra. Un `engine.log` de otro
arranque tocado a mano se rota con el día en que se tocó.

## ADR-04 · La rotación del log nunca se queda atascada

**Contexto:** `dailyFile` rota en el primer `Write` de un día nuevo: renombra `engine.log`, cierra
el viejo, borra los antiguos y abre otro. Cualquiera de esos pasos puede fallar, y si el siguiente
`Write` vuelve a intentar la rotación entera puede machacar un log o no volver a escribir nunca.
**Decisión** (`/software-factory/engine/internal/primitivas/logging/daily.go`):
- Si `engine.log` no existe al renombrar (`ENOENT`), no hay nada que rotar: se sigue y se abre
  otro. Pasa si alguien lo borra con el Engine en marcha, o si una rotación anterior lo renombró y
  no pudo abrir el nuevo.
- En cuanto `engine.log` está renombrado se apunta el día nuevo; los fallos de después (cerrar el
  viejo, borrar los antiguos) se devuelven, pero la línea se escribe.
- Si no se puede abrir el fichero nuevo, se vuelve a intentar en cada `Write`.
**Alternativas descartadas:** tratar `ENOENT` como error: el log del fichero se perdería para
siempre (o hasta el día siguiente, si la causa del fallo al abrir dura). Apuntar el día solo si
todo va bien: el `Write` siguiente volvería a renombrar y machacaría el log del día anterior.
**Consecuencias:** no se tratan, por raros: renombrar sobre un `engine-<día>.log` que ya existe
(reloj hacia atrás: se sobrescribe), un `Rename` que falla siempre por otra causa (se reintenta en
cada `Write` y el fichero no recibe líneas), borrar la carpeta de logs (se recupera si vuelve) y un
`Close` a la vez que se escribe.
