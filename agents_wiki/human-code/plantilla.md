---
description: Cómo se llega del código de human-code a un HTML suelto con los datos dentro - qué es plantilla.html y por qué está en git, cómo la compila compilar.mjs con Angular y cuándo se niega, los tres huecos, la letra y los iconos, la política de seguridad, por qué se cambian los «<», cómo mete construir.py el grafo y las capturas y cuándo se niega, cómo se ve el ejemplo, y qué hacer si la plantilla está vieja, da un conflicto o la página dice que no puede arrancar
---

# Del código a un HTML con datos

Lo que abre la persona es un solo fichero, `human-code.html`, que funciona con `file://`, sin red ni nada arrancado. Se hace en dos pasos:

| Paso | Quién lo lanza | Con qué | Qué deja |
|---|---|---|---|
| Compilar | Quien cambia human-code, con `just build` | Node y Angular: `/human-code/lib/compilar.mjs` | `/human-code/lib/plantilla.html`: la página entera, sin datos. **Está en git** |
| Construir | Quien quiere ver una rama | Python, sin instalar nada: `/human-code/lib/escaner/construir.py` | `human-code.html`: la plantilla con el grafo y las capturas dentro |

La plantilla está en git para que usar human-code no pida Node ([ADR-08](ADR.md)).

## Ver el ejemplo

Desde la raíz del kit:

```bash
just build                                                       # solo si se ha cambiado el código
python3 -B human-code/lib/escaner/construir.py human-code/example  # dice dónde queda el HTML
```

Queda en `/human-code/example/human-code.html`, que no va a git porque se genera y pesa más de 4 MB: 1,7 de la plantilla, y el resto, los datos. **No se actualiza solo**: tras cada `just build`
hay que volver a construirlo y recargar.

## Compilar

`compilar.mjs` lanza `ng build` sobre la [app](app.md), en una carpeta temporal que después borra, y mete lo que sale en los huecos de la página
base, `app/src/index.html`:

| Hueco | Lo rellena | Con qué |
|---|---|---|
| `/*CSS*/` | `compilar.mjs` | Los estilos, con la letra dentro |
| `/*JS*/` | `compilar.mjs` | El código, con los iconos dentro |
| `/*DATOS*/` | `construir.py` | El grafo, en JSON |

- **Cada hueco tiene que estar una sola vez**, o no compila. Por eso el código de la app no puede escribir `/*DATOS*/`, ni en un texto:
  para saber si la página lleva datos, `GrafoService` mira si empiezan por `{`.
- **`<meta name="human-code" content="formato=1">` tiene que estar escrito tal cual**, porque `construir.py` lo busca así. Prettier lo cambiaría, y
  por eso lleva delante un `prettier-ignore`.
- **Los huecos se rellenan con una función, no con un texto**: en un texto, JavaScript cambiaría los `$&` que lleva el código.
- **La letra** sale de `ng build` en un fichero `.woff2` aparte, y `compilar.mjs` la mete en el CSS como `data:`. Los iconos ya salen dentro del
  código, porque `angular.json` importa los `.svg` como texto.
- **La política de seguridad** de `index.html` no deja pedir nada por la red. Las imágenes y las letras solo pueden ir dentro, como `data:`.
- **No usa la caché de Angular ni escribe en la carpeta de la app**, así que se puede lanzar a la vez que sus tests.

No compila, y dice por qué, si `ng build` deja más de un JavaScript (alguien ha usado carga diferida) o de un CSS, si los estilos piden algo que no
sea una letra `.woff2`, si queda algún fichero que la página no podría pedir o si el formato del `<meta>` no es `FORMATO`.

### Por qué se cambian los `<`

Dentro de un `<script>`, el navegador busca `</script>` sin saber si está en un texto, y `<!--` y `<script` cambian cómo sigue leyendo. Los
datos llevan código de cualquiera, así que esas secuencias pueden salir, y cortarían la página.

- **En los datos se cambian todos los `<`** por `\u003c`. En un JSON solo pueden estar dentro de un texto, y al leerlo vuelve a salir `<`. Así
  no hay que pensar en casos.
- **En el código**, donde `<` es también un operador, solo se cambia por `\x3c` delante de `!--`, `script` y `/script`.

## Construir

`construir(carpeta, salida)` lee `grafo.json` y las capturas de la carpeta y escribe el HTML, en la misma carpeta si no se dice otra salida. No
cambia `grafo.json`. No escribe en pantalla: devuelve los avisos y, si falla, lanza `ErrorHumanCode`, cuyo mensaje dice qué hacer.
Lanzado suelto escribe la ruta del HTML en la salida normal, y los avisos y errores en la de errores; si falla, sale con 1.

- **Se niega** si no puede leer el grafo o la plantilla, si la plantilla no tiene su hueco una vez, o si el `formato` del grafo no es el que lee la página.
- **Una captura que falta no lo para**: esa pantalla sale sin imagen, con un aviso.
- **Nunca deja el HTML a medias**: escribe en un temporal y después lo renombra.
- **No comprueba que el grafo cumpla el contrato**: eso se mira antes ([cómo](grafo.md#comprobar-un-grafo)).
- **Trata toda captura como PNG**, y no mira si su ruta sale de la carpeta.

El `formato` está en cuatro sitios que se cambian a la vez: `grafo.schema.json`, `FORMATO` de `grafo/tipos.ts`, el `<meta name="human-code">` de
`app/src/index.html`, de donde lo lee `construir.py`, y los grafos que ya haya. La app lo vuelve a mirar al abrirse.

## Si algo va mal

| Qué pasa | Qué hacer |
|---|---|
| `just build` dice «plantilla.html ha cambiado: va en el commit» | Meterla en el mismo commit que el código que la cambia |
| `just test-offline-fast` falla en «human-code/lib/plantilla.html, al día» | La plantilla está vieja, o alguien la ha retocado a mano: `just build` |
| Hay un conflicto en `plantilla.html` | No se resuelve a mano: se arreglan los del código, se lanza `just build` y se añade la que sale |
| La página dice que no lleva datos | Se ha abierto la plantilla: hay que construir el HTML |
| La página, o `construir.py`, dice que el formato es otro | Volver a generar `grafo.json` con la misma versión de human-code |
| La página dice que no ha podido arrancar | Es un error del código: el detalle está en la consola |
| «Abriendo human-code…» no se va | El código no ha llegado a ejecutarse: el navegador es viejo o no tiene JavaScript activado |
| `compilar.mjs` dice que faltan las dependencias de `human-code/lib/app` | `just setup` |
| Se ha cambiado el código y la página sigue igual | Falta `just build`, o volver a construir |

La comprobación vuelve a compilar y compara los bytes, sin tocar la plantilla, así que **la misma fuente tiene que dar siempre lo mismo**: las dependencias van con versión
exacta y con `pnpm-lock.yaml`. Tarda unos 5 segundos. Suelta, desde `/human-code/lib`: `node compilar.mjs --comprobar`.

Si `pnpm install` falla con `ERR_PNPM_IGNORED_BUILDS`, una dependencia trae un script de instalación y hay que decir en el
`pnpm-workspace.yaml` de su carpeta (`/human-code/lib` o `/human-code/lib/app`) si se ejecuta. Ninguno de los que hay hace falta.

## Probarlo

`escaner/tests/test_construir.py` prueba `construir.py` con copias de `minimo.json` y textos hechos para romper la página (`</script>`, `<!--`, `$&`, `\1`, el
propio hueco), y con una plantilla mínima suya. Va con los demás de Python ([cómo se lanzan](grafo.md#probarlo)).
