---
description: Lo interno de docs/, README técnicos y AGENTS.md pasa a la wiki, y AGENTS.md queda corto con la regla del ADR.
---

# Fase 4 · Lo interno, a la wiki

Todo el funcionamiento interno está en `agents_wiki/`, sin repetir, y el `AGENTS.md` de la raíz es corto. Cargar `k-wiki` antes de cada tarea que escribe en la wiki.

- [✅] Llevar a la wiki el instalador
  Crear `agents_wiki/instalador/arquitectura.md` y `agents_wiki/instalador/ADR.md` con lo de `AGENTS.md` y
  `docs/INSTALACION.md` que no es de usuario: opciones, requisitos, programas y cómo se instala cada uno, qué deja en la
  máquina y en el proyecto, `agents.config.json` entero (también que las claves de la raíz van en una línea porque se leen
  con `sed`), el menú, `--only-tools` y `sitio()`, el hook `post-merge`, qué enlaces toca, Windows y cómo se añade un
  grupo, un skill o un `<nombre>.instalar.py`. En el ADR, las decisiones de `AGENTS.md` sobre el instalador, los programas y
  Windows. Enlazar en vez de repetir lo de `agents_wiki/agent-sandbox/implementacion/instalador.md`. Contrastarlo con
  `lib/agent-kit-install.py`. No se pasan los 9 pasos del clon antiguo. Se sabe que está hecho cuando nada interno de los
  dos ficheros de origen queda sin sitio.
- [✅] Llevar a la wiki las decisiones comunes y los skills de terceros
  Crear `agents_wiki/comun/ADR.md` con la decisión de `AGENTS.md` de que en la raíz de cada herramienta solo va lo que se
  lanza (quitando de su lista los `README.md` y `AGENTS.md` que ya no hay) y el ADR nuevo del apartado «Documentación» de
  `tareas.md`. Crear `agents_wiki/skills-de-terceros.md` con lo de `skills/java/AGENTS.md`, `skills/angular/AGENTS.md`,
  `skills/nestjs/AGENTS.md` y `agents/global/AGENTS.md`: origen, licencia y cómo se actualiza cada uno. Borrar esos cuatro
  ficheros; si `agents/global/` se queda vacía, dejar un `.gitkeep` y comprobar que el instalador no lo toma por un agente.
- [✅] Llevar a la wiki los README técnicos y borrarlos
  De `README.md` de `agent-progress/`, `github/`, `git-manager/`, `agent-sandbox/` y `agent-cloud/`, y de
  `agent-progress/AGENTS.md`: comparar sección a sección con `agents_wiki/<herramienta>/`, pasar lo que falte (contratos,
  opciones, códigos de salida, token, ejemplos, JSON, pruebas) y borrar los seis ficheros. La regla de seguridad de
  `agent-cloud/README.md` («Desarrollo») se compara línea a línea. La wiki remite a varios de estos README como el sitio
  del contrato: ahora lo es ella.
- [✅] Llevar a la wiki las guías de `docs/` y borrar la carpeta
  De `docs/AGENT-SANDBOX.md` y `docs/AGENT-CLOUD.md`, a `agents_wiki/agent-sandbox/` y `agents_wiki/agent-cloud/`: lanzar
  las órdenes a mano, resultados, preguntas, límites, qué protege la VM y qué no, credenciales y que en un repositorio
  público lo ve cualquiera. Borrar `docs/` entera (`INSTALACION.md` y `HUMAN-MARKDOWN.md` ya están repartidos) y
  `img/ciclo-issue.png` e `img/ciclo-issue.json`, que ya no usa nadie.
- [✅] Acortar el `AGENTS.md` de la raíz
  Que quede con: qué es el kit, el árbol de carpetas al día (sin `docs/`, con `bin/capturas/` e `img/`), que se compila y
  prueba con `just`, que los README son solo para el usuario y lo interno va en la wiki, y **la regla probada en el
  experimento**, literal, que está en el Contexto de `tareas.md`. Añadir qué carpeta de la wiki toca cuando no se llama igual: `lib/` y los lanzadores
  → `instalador/`; `human-markdown/` → `comun/`, `back/` y `front/`; los skills de planes → `planes/`; los de e2e →
  `test-e2e/`; lo general → `comun/`. Se sabe que está hecho cuando ocupa menos de 5 KB y todo lo que se ha quitado está en
  la wiki.
- [✅] Corregir todas las referencias
  Buscar en todo el repositorio, menos `agents_plans/` y `node_modules`, `docs/`, `INSTALACION.md`, `HUMAN-MARKDOWN.md`,
  `AGENT-SANDBOX.md`, `AGENT-CLOUD.md`, los README y `AGENTS.md` borrados y `AGENTS.md#decisiones` (lo usa
  `agents_wiki/human-markdown/comun/arquitectura.md:201`). También en mensajes del código, ayudas, plantillas y skills. Se
  sabe que está hecho cuando no queda ninguna y un script temporal comprueba que todos los enlaces relativos y anclas de
  los `.md` propios existen.
- [✅] Comprobar que todo funciona
  `just build` y `just test-offline-fast` en verde. Con `git diff` contra el commit anterior a la fase, repasar cada
  fichero borrado: lo que tenía está en un README, en la wiki o en «Descartado» de `tareas.md`. Probar la regla con dos
  agentes nuevos de Sonnet que solo lean, con peticiones que choquen con un ADR («que `git-manager.sh close` reintente solo
  cuando sale con 12» y «que agent-progress pruebe gnome-terminal, konsole y kitty»): los dos tienen que citar el ADR.
- [✅] Actualizar la wiki
  `agents_wiki/index.md`: añadir las páginas nuevas, quitar lo que ya cuentan (el resumen del instalador y la limpieza de
  la Software Factory van en `instalador/`) y dejar al día las `description` de las páginas que han cambiado.
