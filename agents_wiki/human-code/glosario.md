---
description: Las palabras de human-code con un sentido propio (carpeta, fuera, fundir, hermana, hilo, paso, pieza, receta, relación y su flujo, salto, vista y zona) y qué significan
---

# Glosario

- **Carpeta**: nodo del mapa que agrupa piezas y otras carpetas. Su nombre puede juntar varias del disco (`features/territorio`). No tiene estado propio ni relaciones.
- **Flujo**: por dónde va la ejecución en una relación. `directo`, de `de` a `a`; `inverso`, de `a` a `de`, como de una interfaz a quien la implementa; `no`, no pasa, porque solo se usa su tipo ([ADR-02](ADR.md)).
- **Fuera**: los ficheros que la rama ha cambiado y que el mapa no enseña, cada uno con su motivo. No confundir con el campo `fuera` de una zona, que dice que no se ve en la captura.
- **Fundir**: juntar una interfaz y las clases que la implementan en una sola pieza, la interfaz, que se queda las líneas, el estado y las relaciones de todas ([ADR-11](ADR.md)). Solo cambia lo que enseña el mapa, no el JSON.
- **Hermana**: la pieza a la que más se parece una pieza nueva, normalmente la misma de otra entidad. Es el `de` de su `receta`.
- **Hilo**: todo lo que depende de una pieza o carpeta, directa o indirectamente, y a lo que por eso puede afectar. Es la respuesta a «¿A qué llega?».
- **Paso**: cada salto numerado de una vista, con una frase y, si se quiere, las líneas de código que lo demuestran. El primero puede no tener origen, si empieza la persona.
- **Pieza**: lo que el mapa enseña como una unidad de código, formado por uno o varios ficheros (un componente con su `.ts` y su `.html`) y sus tests. En el JSON es un nodo de `clase: "fichero"`.
- **Receta**: pieza nueva que repite otra casi igual, su hermana, cambiando los nombres. Es un estado (`receta`) y también el campo que dice quién es la hermana, cuánto se parecen y qué nombres no cuentan al compararlas.
- **Relación**: una pieza, `de`, depende de otra, `a`. Su `clase` dice cómo (`usa`, `abre`, `implementa`, `http`, `datos`) y su `flujo`, por dónde va la ejecución.
- **Salto**: ir de una pieza a otra siguiendo la ejecución, directamente o sin parar en la interfaz que hay en medio. Es lo único que pueden usar los pasos y las flechas de una vista ([reglas](grafo.md#saltos)).
- **Vista**: selección del mapa que cuenta algo: qué carpetas están abiertas, qué piezas se ven y, si los hay, sus pasos. Es de arquitectura, un recorrido o una pantalla.
- **Zona**: rectángulo de la captura de una pantalla que lleva a una pieza, porque está ahí (`contiene`) o porque al pulsarlo se abre (`abre`).
