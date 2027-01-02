# Comprobación del visualizador

Hecha por alguien que no lo ha construido, con la página de prueba y el grafo de ejemplo, en Chromium (Playwright), con ratón y teclado reales, a 1280×800 y 1600×900. «Mirado» quiere decir que se ha abierto la captura y se ha comparado con las del prototipo. Las capturas están en [capturas/visualizador/](capturas/visualizador/) y son de después de los arreglos.

**Resultado: los puntos 4 a 12 se cumplen.** Se han arreglado cinco fallos de lectura que los tests no veían. Consola sin errores ni peticiones por la red en todas las pruebas.

## Lista de aceptación

| Punto | Cómo | Resultado |
|---|---|---|
| 4. Medidas | `node visualizador/medir.ts` | Bien. Ninguna flecha pisa; 0 de 43.789 parejas cambian de lado; en la vista de referencia, 0 cruces. La comparación con ELK no se ha repetido: es la de la arquitectura |
| 5. Al abrir | Contar y mirar (01, 02) | Bien. `front` y `back` abiertas, lo demás cerrado, 0 flechas |
| 6. Alturas | Tests y mirar (14) | Bien. El triple justo; `V4__territorio` es el más alto. El tejado más tapado, un 1 % |
| 7. (+) y (−) | 6 carpetas abiertas y 2 cerradas con el ratón, comparando las posiciones en el suelo (04, 07) | Bien. 2.872 comparaciones, ninguna cambia de lado. Al cerrar `back`, una flecha y «3–8» |
| 8. Contador | Mirar (01) | Bien. «territorio · 45 de 45» |
| 9. Pasar | Por los 19 nodos de la entrada, comparando figuras y rótulos (03) | Bien. No se mueve nada y al salir quedan 0 flechas |
| 10. Pasos | Mirar (05, 06, 07), y los tests a cuatro tamaños | Bien. Ningún número tapado |
| 11. Trazos | Esconder `usecase` con (✕) y pulsar `MunicipioController`, en lectura de ejecución (11) | Bien. En lectura de dependencia no sale, y es correcto: por ahí no hay camino |
| 12. Arrastrar, acercar, teclado, color | Ver abajo (13) | Bien. El borde del rótulo y la ficha dicen también el estado |

## Lo demás del anexo 2

| Qué | Resultado |
|---|---|
| Centrar y esconder | Avisan bien, con botón y con tecla |
| Pulsar pieza, flecha y fondo | Un aviso cada uno, el que toca |
| Pulsar un número | Va a ese paso; en «3–8», al siguiente |
| Comparar (08) | El camino de provincia sale en gris y el de municipio conserva sus colores y números |
| Antes (09, 10) | Mismo sitio, con contornos a trazos; en la vista, los 9 pasos atenuados |
| Compacto (12) | Dos rótulos y ningún botón. Al salir vuelve la cámara movida, al mismo píxel |
| Cámara | Arrastrar mueve lo justo y no avisa; la rueda deja quieto el punto del cursor; con ella movida, abrir `territorio` deja su esquina quieta; «Encuadrar» vuelve |
| Animación | 17 fotogramas en unos 260 ms, solo con figuras. Con `prefers-reduced-motion`, ninguna |
| Teclado | Una parada de Tab. Flechas, Intro, `+`, `-`, `c` y Supr hacen lo suyo; Supr pasa el foco a la carpeta que lo contiene |

## Arreglado

1. **Elegir el paso 1 no cambiaba nada en el mapa**, porque no tiene flecha. Ahora el rótulo del paso actual lleva un cerco.
2. **En compacto, las puntas eran más grandes que las flechas**, y el paso actual era una mancha. Ahora adelgazan en los mapas pequeños. Además, ahí el rótulo procura no tapar su edificio.
3. **Los rótulos apagados no se leían** (letra oscura sobre fondo oscurecido, con flechas cruzándolos). Ahora la letra es clara, sobre fondo opaco.
4. **Las flechas tachaban los nombres del suelo** («municipio» en «Guardar un municipio»). Ahora el nombre va encima de la línea, y la punta, encima del nombre.
5. **Al pulsar con el ratón salía el marco de foco del navegador**, que con el teclado casi no se veía. Ahora solo sale con el teclado, en verde.

Están en `ajustes.ts`, `dibujar.ts`, `flechas.ts`, `rotulos.ts`, `visualizador.ts` y `medir.ts`, con 6 tests nuevos. Se han adaptado dos tests al nuevo orden de pintado (los nombres, después de las flechas) y a que la punta se repite. La wiki y sus tablas están al día. No cambia la API ni ninguna Decisión.

## Pendiente (no tocado)

- **Un rótulo de carpeta cerrada puede tapar la punta de una flecha de relación** (03: `HTTP 3` hacia `sesion`). Solo se protegen las de los pasos. Los rótulos no dependen de las flechas a propósito, para que no bailen; habría que ponerlos de otra forma.
- **Con todo abierto (14) cuesta leer**: muchos edificios no tienen nombre por el tope de 40, `back` se queda sin el suyo, el de `front` queda suelto y el de `db` tapa parte de `V4__territorio`. Las raíces podrían tener más prioridad. Al acercarse se arregla.
- **En carpetas densas (04: `controller`, `shared/ui`)** los rótulos tapan parte de otros edificios y cuesta saber de cuál es cada uno; la línea guía es muy fina.
- **El tejado de una carpeta cerrada queda medio tapado por su rótulo**, que tiene el color del fondo del mapa. Es cuestión de gusto.
- **«api» sigue a medias** cuando una punta cae encima (05): es una carpeta muy pequeña.
- **Al pasar por la pieza de un paso salen dos flechas paralelas**, la del paso, atenuada, y la relación. Es lo decidido, pero puede confundir.
- **Los botones miden 16 px**: pequeños para un ratón impreciso y más para un dedo.
- **Nadie explica en el mapa** qué es la altura, el borde de un rótulo ni «1 de 3». Le toca a la leyenda de la app.

## Sin comprobar

Firefox, Safari, pantalla táctil y lector de pantalla; un grafo con más de dos raíces; y los borrados, que el ejemplo no tiene: solo los cubren los tests.

## Tests

`just build`, `just test-offline-fast` y `just test-offline-slow`: pasan, con todo lo anterior ya dentro.
