---
name: do-software-factory-build
description: Compila y prueba este proyecto (servidor Spring Boot con Maven en servidor/ y cliente Angular en cliente/) con un solo script, proyecto.sh, y una acción - compilar, test [filtro] o verificar. Usarlo siempre que haya que compilar o pasar los tests, en vez de escribir las órdenes de Maven, npm o ng a mano.
argument-hint: "<compilar | test [filtro] | verificar>"
---

# Compilar y probar el proyecto

Todo se hace con `proyecto.sh` y una acción, desde la raíz del repositorio:

```
sh .claude/skills/do-software-factory-build/proyecto.sh <accion> [args]
```

Sale con **0 si va bien**; con cualquier otro código, ha fallado, y su salida (stdout y stderr) dice
por qué. Sin acción, o con una que no conoce, sale con 2 y enseña el uso.

| Acción | Qué hace | Cuándo |
| --- | --- | --- |
| `compilar` | Compila el servidor (`./mvnw -q compile`) y el cliente (`npm run build`), sin tests | Después de cambiar código, para ver que compila |
| `test [filtro]` | Pasa los tests del servidor (`./mvnw test`) y los del cliente (`npx ng test` con Chrome sin ventana). Con `filtro`, solo los del servidor que casan, como `-Dtest` de Maven: una clase (`SaludApiTest`), un método (`SaludApiTest#devuelveOk`) o un patrón; los del cliente no se pasan. Si no casa con ninguno, falla. Un `.spec.ts` no vale como filtro: los del cliente se prueban con `test` sin filtro | Para probar lo que se ha hecho |
| `verificar` | Todas las pruebas desde un clon limpio: `./mvnw -q verify`, y en el cliente `npm ci`, el build y los tests | Es la red de seguridad: comprueba todo de una vez, desde cero. Es la más lenta |

- Las dependencias del cliente se instalan solas (`npm ci`) si faltan o si `package-lock.json` ha
  cambiado; `verificar` las instala siempre.
- El build del cliente necesita red: descarga la hoja de Material Icons de `fonts.googleapis.com`.
- Este skill no se cambia para que pase una prueba: si falla por el entorno (sin red, sin disco, una
  herramienta que falta), se dice, sin tocar el script.
