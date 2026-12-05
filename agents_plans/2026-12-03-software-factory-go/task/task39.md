---
type: tecnico
title: Tarea 39 · Prueba de punta a punta en prueba-bucle-ralph
description: Preparar prueba-bucle-ralph para el contrato nuevo y llevar un issue pequeño desde Pendiente hasta Hecho con el Engine real, con una prueba e2e automatizada de una vuelta.
---

# Tarea 39 · Prueba de punta a punta

## Objetivo

Comprobar con GitHub, sbx y Claude de verdad que la fábrica lleva un issue de principio a fin:

- fases;
- una ronda de dudas respondida desde GitHub;
- Terminado;
- red de seguridad;
- ronda `cerrar`;
- cierre con squash y telemetría.

## Depende de

Tareas 33-38.

## Qué hay que hacer

1. **Preparar `logongas/prueba-bucle-ralph`** para el contrato nuevo, en su propio repositorio y con la persona de acuerdo, porque es un cambio en otro repositorio:
   - añadir `.claude/skills/do-proyecto/` (el ejemplo de la tarea 34) en la rama de desarrollo (`developer`);
   - **no** quitar todavía `factory/` ni los skills de bash: el Engine no los usa, porque los del Brain ganan como personales. Si la persona quiere quitarlos, va aparte.
2. **Configuración de la factoría** fuera del repositorio (por ejemplo `~/factorias/prueba-bucle-ralph.json`, con 600), con los campos de especificación §2.2:
   - `repositorio`, `brain: java-angular`, `rama: developer`, `wiki`, `planes`, `red: ["**"]` y `carpeta_trabajo`;
   - `token` **clásico** con `repo`, `project` y `workflow` (sin `workflow` el Engine no arranca);
   - `persona`: otra cuenta con permiso si se quieren recibir las menciones; con la del token (por defecto) el Engine avisa al arrancar de que no le notificarán.
3. **Prueba automatizada** `//go:build e2e` con `SF_E2E_CONFIG=<fichero>`:
   - crea un issue de prueba pequeño con una sección `### Planes` que lista un plan que aún no existe, para que la primera vuelta vaya a **Planeando** (sin lista de planes, `decidir-fase` lo mandaría a Humano);
   - lo pone en Pendiente;
   - lanza `software-factory --config F --run-once -i <N>`;
   - comprueba:
     - salida 0;
     - comentario `### Fase: Planeando`;
     - informe de vuelta con SHA enlazable;
     - commits en `origin/issue-N`;
     - en `issues/<N>/telemetria.jsonl`, una línea por sesión (`decidir-fase` y `do-factory-fase-planeando`) y dos líneas `vuelta` con `tipo: normal`: `iniciada` y la final `bien`.
   - Al acabar, deja el issue en Backlog y lo cierra.
4. **Recorrido a mano** con el Engine en marcha, sin `--run-once`, con un issue pequeño parecido a los ya hechos («título en rojo»):
   - [ ] Lo coge desde Pendiente y lo lleva por Planeando, Implementando, Creando tests y Depurando, con informes y tarjeta.
   - [ ] Una ronda de dudas (si no surge sola, con un issue ambiguo) respondida desde GitHub con una casilla y Respondido → se recoge y sigue.
   - [ ] Terminado → Verificación bien → ronda `cerrar` → «Acepto cerrar» y Respondido → un commit `feat(#N): <título>` en `developer` con `<carpeta_issue>/telemetria.jsonl`, comentario Cerrado con las tablas y la línea `Rama`, `issue-N` borrada en GitHub, sin sandboxes, Hecho e issue cerrado.
   - [ ] Ctrl+C a mitad de una fase y relanzar → no se sube nada de la vuelta cortada (`origin/issue-N` igual, línea final `cortada`), la limpieza al arrancar devuelve el sandbox a `origin/issue-N` y la fábrica repite la vuelta.
   - [ ] Desde el sandbox no se llega a GitHub: se mira en `sesiones/` que ningún agente ha podido hacer `git push` ni leer `api.github.com`.
   - [ ] Ningún commit de agente toca `.claude/skills/do-proyecto/` y la historia solo ha avanzado: antes del cierre, los SHA de cada informe siguen dentro de `issue-N`, y el `developer` de antes del cierre está dentro del de después.
5. Apuntar en «Resultado»:
   - lo que ha funcionado y lo que no;
   - el coste y la duración del recorrido (del bloque de Cerrado);
   - los puntos *a comprobar* que sigan abiertos (organizaciones).

## Fuera de esta tarea

- Quitar la versión en bash de prueba-bucle-ralph.
- Empaquetar o publicar el binario.

## Cómo se prueba que está hecha

```bash
SF_E2E_CONFIG=~/factorias/prueba-bucle-ralph.json go test -tags e2e ./...
```

- [ ] La prueba e2e pasa.
- [ ] Todas las casillas del recorrido a mano están marcadas.
- [ ] «Resultado» está relleno.

## Resultado

_(Se rellena al hacer la tarea.)_

## Cambios respecto al plan

- **README del Engine** (tarea 38): «Cómo se prueba» solo trae la e2e del paquete `github`. Hay que añadir la e2e del Engine, con su orden y su `SF_E2E_CONFIG`.
- **Login de Claude en sbx** (tarea 38): hay que probar la orden que da el README del Engine, `mkdir -p /tmp/sbx-login && cd /tmp/sbx-login; sbx run claude --name sf-login --rm`, y después `/login` y salir. La orden no se ha lanzado nunca. Va con la plantilla por defecto de sbx porque el arranque espera al login antes de construir la de la fábrica. Hay que comprobar que `sbx secret ls -g` enseña `anthropic`, y corregir el README si la orden no funciona.

## Referencias

- `../especificacion.md` §2.2 (token y `persona`), §6 entero, §8, §9.
- `../arquitectura.md` §13 («De punta a punta»).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
