# Reglas de los skills de acción

Las reglas de los propios skills de acción (`do-test-e2e-depurar`, `do-test-e2e-crear` y `do-test-e2e-reparar`), que orquestan a los subagentes (qué hace cada uno, en [`skills.md`](skills.md); la app y los tests sueltos, en [`app.md`](app.md)). Las reglas se citan por su nombre (el que va en negrita), nunca por su número.

1. **La app**: si `just info` dice que todos los servicios están levantados (`running`), se usa su URL. Si no, `just start`; si falla, acaba mal (❌), sin intentar arrancarla de otra forma.
2. **Dos fallos seguidos** (solo `crear` y `reparar`): si dentro de una misma ejecución del skill fallan dos ejecuciones seguidas del test, se reinicia la app una vez (`just stop` y `just start`) y se sigue. El reinicio no cuenta como intento.
3. **Tests sueltos**: un test o una carpeta se ejecutan con `pnpm exec playwright test <ruta>` desde la carpeta del config, con la URL de `just info` y un `--output` propio; la suite entera, con `just test-online-slow`.
4. **Solo se deja lo que ha salido bien**: si `depurar` acaba mal, borra el `.guion.md`; si `crear` acaba mal, borra el `.spec.ts`.
5. **Ya pasa** (solo `reparar`): antes de nada se ejecuta el test; si pasa, acaba bien sin tocar nada.
6. **Ver fallar el test** (`crear`, y `reparar` cuando arregla el test): con el test en verde, se guarda una copia, se invierte su última aserción, se ejecuta esperando rojo y se restaura la copia. Si sigue en verde, el test no comprueba nada.
7. **Junto a los demás** (`crear`, y `reparar` cuando arregla el test): se ejecuta con los tests de su carpeta, para ver si se pisan los datos. En `reparar` hay una excepción: si el test reparado pasa y los que fallan en su carpeta ya fallaban antes de arreglar nada (la carpeta se ejecuta una vez antes del primer intento), el intento acaba bien, porque cada test se repara aparte; si falla otro más, o el reparado, no.

## Lanzar un subagente y esperarlo

Vale para todos los papeles. Se lanzan con la herramienta `Agent`, **uno solo a la vez**. Un subagente no ve la conversación del skill: su prompt lleva todo lo necesario, con **rutas absolutas** (las de `~` ya resueltas). Es la plantilla de su paso, rellenando lo que va entre `<>`, y al final siempre esto. `<tmp>` es la carpeta temporal del skill y `<n>`, el número de intento o de vuelta (1 si solo hay uno): cada lanzamiento lleva un nombre distinto, para no leer el informe de otro.

```
Escribe también esa respuesta, entera, en <tmp>/<papel>-<n>.informe. Es lo último que haces, y el único fichero que puedes
escribir además de lo que te permiten tus límites; no lo borres. No acabes tu turno hasta haberlo escrito.
```

`Agent` puede devolver el control antes de que el subagente acabe. Si pasa, **no acabes tu turno**: quien te ha lanzado se quedaría sin resultado. Espera a su informe con esta orden, con `timeout` de 200000, y repítela mientras diga `sin acabar`:

```bash
f="<tmp>/<papel>-<n>.informe"
for i in $(seq 85); do [ -s "$f" ] && break; sleep 2; done
cat "$f" 2>/dev/null || echo "sin acabar"
```

Si acaba sin responder ni escribirlo, o pasa 1 hora (páralo), cuenta como que no ha podido: el observador, que no ha podido completar el recorrido; el generador, un intento que acaba mal; el corrector, «Falló»; el analizador, «No se puede decidir»; el verificador, «No vale».
