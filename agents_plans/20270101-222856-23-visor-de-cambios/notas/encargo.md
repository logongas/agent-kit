# Encargo de human-code: reglas para todos los agentes

Objetivo: crear las tareas del diseño de human-code (`../diseno.md` y sus 4 anexos en `../diseno/`), implementarlas y comprobar que todo funciona, sin esperar respuestas de la persona. human-code enseña código a las personas: en un mapa de carpetas y ficheros, qué ha cambiado una rama y cómo está construido.

Es una versión inicial: la persona hará muchos cambios cuando la use. Se prefiere algo **completo, que funcione y sea fácil de modificar**, a algo perfecto.

## Reglas

- **Autonomía**: no se pregunta nada a la persona. Está autorizado lo que los skills piden confirmar (guardar planes, repartir en fases, sitio, modelo, agent-progress).
- **Dudas**: se resuelven con agentes adversarios (uno defiende cada opción, otro la ataca) y se elige. Si sigue sin estar claro, lo más fácil de cambiar después. Un subagente que no pueda lanzar otros hace él mismo la defensa y el ataque.
- **Registro**: cada decisión tomada por la persona se apunta, con su motivo, en `notas/registro.md` (añadir al final, sin reescribir lo de otros).
- **Resultados en ficheros**: cada subagente deja su trabajo en ficheros y devuelve un resumen corto (menos de 200 palabras) con la ruta.
- **Modelo y sitio**: todo con Opus y en local.
- **El diseño se puede cambiar**: si una pieza obliga a modificar otra, se cambian sus tareas y su código y se apunta en el registro. Las Decisiones de `diseno.md` son de la persona: se respetan.
- **Lenguajes**: el escáner, en Python (solo biblioteca estándar, salvo Playwright para `capturar`). El visualizador y la app, en TypeScript sin framework y SVG, ya compilados y guardados en el repositorio. Para USAR human-code no puede hacer falta Node ni el compilador.
- **Git**: ni commits ni push, ni `git add`, `stash`, `checkout` o `reset`. En ningún repositorio.
- **Aplicación**: el código va en `human-code/`, en la raíz de agent-kit. human-markdown da una idea de lo que se quiere, pero NO se copia su diseño ni su arquitectura.
- **App**: patrón típico de menú lateral y título arriba; a partir de ahí, lo que se crea mejor.

## Proyecto de prueba (SOLO LECTURA)

`/home/logongas/Documentos/desarrollo/proyecto-daw/issue_23_anadir_mantenimiento_territorios_banco`. Sus aplicaciones están en `banco/front` y `banco/back`. Solo sirve para sacar el diff y los datos. No se escribe nada dentro (ni cachés, ni `__pycache__`, ni configuración): si hay que arrancarlo o escribir, se usa una copia temporal. Su configuración se pasa al escáner con `--config`. Con git, solo órdenes que leen, y con `GIT_OPTIONAL_LOCKS=0`. Casi toda la rama está sin commitear, con muchos ficheros sin seguir.

## Otras reglas

- Las carpetas temporales van con `mktemp -d` y se borran al acabar. Cada uno para solo los procesos que ha arrancado, por su pid.
- Seguir `AGENTS.md` de agent-kit: se compila y prueba con `just`; lo interno se documenta en `agents_wiki/`; los `README.md` son solo para el usuario.
- Los textos, comentarios y nombres del dominio, en español, como en el resto del kit.
- Se cuenta lo que ha pasado de verdad: lo que falla o no se ha comprobado se dice.

## Copia fija del proyecto de prueba

Otras sesiones cambian la rama 23 a la vez. Para probar el escáner o sacar datos se usa `/home/logongas/.cache/human-code-foto`, un clon con lo no commiteado (`origin/HEAD` es `master`). Donde un plan diga «el proyecto de prueba», vale esta copia. Tampoco se modifica: quien necesite escribir, copia la copia. Sus números (152 piezas, aproximadamente) no son los del prototipo (156); los del prototipo se comprueban con el grafo de ejemplo.
