---
description: Script bin/capturas/capturas.py que rehace las capturas del instalador y de human-markdown, y los PNG en img/.
---

# Fase 2 · Las capturas

`bin/capturas/capturas.py` rehace todas las capturas de la documentación y los PNG quedan commiteables en `img/`.

- [ ] Crear el script con las capturas del instalador
  `bin/capturas/capturas.py`, en Python 3 y sin dependencias que instalar en la máquina salvo Rich (el venv de
  agent-progress) y Chrome o Chromium. Parte de los scripts ya probados de `tareas/capturas.md`, con sus tropiezos. Lanza
  el instalador de verdad en un contenedor de Ubuntu 24.04 con una **copia** del kit (nunca montado), un usuario `ana` y
  un `claude` simulado, y deja en `img/instalador/`:
  - `requisitos.png`: lo que sale si faltan git configurado y el agente;
  - `maquina-preguntas.png`: en `$HOME`, las preguntas, el resumen y «¿Continuar?», contestando sí a human-markdown;
  - `maquina-final.png`: la pregunta de la sesión de GitHub y «Te queda por hacer»;
  - `proyecto-config.png`: en `~/proyectos/reservas-api/main`, preparar el proyecto y los cuatro valores de
    `agents.config.json`;
  - `proyecto-grupos.png`: el menú de grupos (contestando `1 2`), la versión de Java, agent-sandbox y agent-cloud;
  - `proyecto-resumen.png`: el resumen y «¿Continuar?».
  Lo que teclea la persona se distingue por el color. Si una pregunta esperada no sale, o sale otra, el script falla y
  dice cuál: así se nota que el instalador ha cambiado. Borra siempre el contenedor y la carpeta temporal, también si
  falla. Si no hay docker o Chrome, lo dice y sale con 1. Sin argumentos lo hace todo; con `instalador` o
  `human-markdown`, solo eso. Se sabe que está hecho cuando los seis PNG se leen bien y no llevan ningún dato de este
  ordenador (usuario, rutas).
- [ ] Añadir las capturas de human-markdown
  En el mismo script, con una copia temporal de `human-markdown/lib/back/test/fixtures/banco-cuentas/`,
  `human-markdown.sh` del kit y un `herdr` simulado en el `PATH`, para que el diálogo no salga con el error de que no hay
  agente. A 1280x800 y en `img/human-markdown/`: `progreso.png`, `requisitos.png`, `diagramas-entidades.png`,
  `pantallas.png`, `casos.png`, `pendiente.png` y `peticion.png` (el diálogo del robot con una petición escrita). Usa un
  puerto libre y para el servidor al acabar, también si falla. No manda ninguna petición: solo abre el diálogo. Se sabe
  que está hecho cuando cada PNG enseña su vista y no hay dos iguales.
- [ ] Comprobar que todo funciona
  Lanzar el script entero desde cero y mirar los 13 PNG uno a uno. `docker ps -a` y los procesos no dejan nada suyo.
  `just build` y `just test-offline-fast` en verde.
- [ ] Actualizar la wiki
  Con `k-wiki`, en `agents_wiki/index.md`, junto a «El instalador en una máquina nueva»: qué hace `bin/capturas/capturas.py`,
  que se lanza a mano al cambiar una pregunta del instalador o el aspecto de human-markdown, y que no está en ninguna receta
  porque baja programas y necesita docker y Chrome.
