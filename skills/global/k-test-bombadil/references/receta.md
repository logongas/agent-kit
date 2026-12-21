# La receta `test-online-long-running`

Lo lee quien implementa la receta en un proyecto o la cambia. Carga también `k-just`: el contrato de
las recetas (sin argumentos, nunca arranca la app, códigos de salida) está ahí.

## Instalación

En el proyecto (en el front si es un proyecto aparte), como dependencia de desarrollo con la versión
exacta:

```bash
npm install --save-dev --save-exact @antithesishq/bombadil
```

Se lanza con `npx bombadil ...`; el paquete trae el binario y los tipos para la spec. Necesita Chrome
o Chromium en la máquina. Si no lo encuentra, se dice y se para: no se instala nada a mano.

## Los scripts

La plantilla está en [`../plantilla/`](../plantilla/). Para implementar la receta:

1. Copia `plantilla/scripts/test-online-long-running.sh` y `plantilla/scripts/bombadil.sh` a
   `scripts/` del proyecto (con `cp`, que el primero ya existe con `sin_implementar`: se sustituye)
   y deja los dos ejecutables.
2. Copia `plantilla/src/test/bombadil/spec.ts` a `src/test/bombadil/` (o la carpeta de tests del
   front) y ajusta la ruta de las specs en `test-online-long-running.sh` si es otra.
3. Ajusta `spec.ts` a la app con [`explorar.md`](explorar.md): el login, los clics que no ve, los
   errores esperados. Las `spec-<rol>.ts` solo si la tarea lo pide.
4. Compruébalo con una vuelta corta: `just start` si no está arrancada y
   `VUELTAS=1 MINUTOS=1 just test-online-long-running`.

Qué hacen:

- **`test-online-long-running.sh`**: da `VUELTAS` vueltas (por defecto 10) de `MINUTOS` minutos (por
  defecto 3). En cada una elige al azar una de las specs (`src/test/bombadil/spec*.ts`, o las de
  `SPECS`) y lanza `bombadil.sh`. **No para en la primera vuelta que falla**: sigue hasta el final,
  da el resumen y sale con 1 si alguna tuvo violaciones.
- **`bombadil.sh <minutos> <spec> <prefijo>`**: una exploración con `--headless` y
  `--exit-on-violation` contra la URL de la app (`front_url`; si el proyecto no tiene front,
  `back_url`). Deja el log en `<prefijo>.log` y la traza en `<prefijo>-trace.bin`, e imprime solo los
  bloques de cada violación y cuántas hay. Sale con el código de Bombadil: 0 si acaba bien (también al
  llegar al tiempo límite), 2 si hay alguna violación, 1 si hay otro error.

Todo va a `.run/bombadil/vuelta-NN-<spec>.log` y `-trace.bin`, que se sobrescriben en cada ejecución.

## Variables

La receta no tiene argumentos. Las variables de entorno son para la persona (o para una receta suya
de `justfile.extension`); los agentes y la Software Factory la lanzan sin ellas.

| Variable | Por defecto | Para qué |
|---|---|---|
| `VUELTAS` | 10 | Cuántas exploraciones |
| `MINUTOS` | 3 | Cuánto dura cada una |
| `SPECS` | `src/test/bombadil/spec*.ts` | Las specs entre las que elige, separadas por espacios |

```bash
SPECS=src/test/bombadil/spec-alumno.ts VUELTAS=1 MINUTOS=1 just test-online-long-running
```

Varias vueltas cortas mejor que una larga: con specs por rol, el orden al azar hace que unos roles
dejen trabajo a otros, y una spec que se atasca solo pierde su vuelta.
