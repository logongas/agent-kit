---
name: k-just
description: Cómo se compila, arranca, para y prueba un proyecto, y cómo se sabe su URL - el justfile de la raíz es el contrato (recetas build, start, stop, info y test-<offline|online>-<fast|slow|long-running>, sin argumentos) y se lanza siempre con just, nunca deduciendo órdenes del package.json, el pom.xml o la wiki. Cargar SIEMPRE antes de compilar, arrancar, parar o probar un proyecto, de saber su URL o si está arrancado, y antes de crear o cambiar su justfile o sus scripts/ (crear el justfile de un proyecto que no lo tiene, implementar una receta sin_implementar). Dice qué hace cada receta, el JSON de info, cuándo puede un agente cambiar el justfile y cómo se crea desde la plantilla.
---

# k-just

Cada proyecto tiene en su raíz un `justfile`: es el **contrato** con el que los agentes, la persona,
la CI y la Software Factory compilan, arrancan, paran y prueban la app. Vale igual en la máquina de
la persona, en la VM de agent-sandbox y en la fábrica.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## La regla

**Se usan siempre las recetas, con `just <receta>` desde la raíz del proyecto.** Nunca se deducen
órdenes del `package.json`, el `pom.xml`, la wiki o el código para compilar, arrancar, parar o
probar la app, ni se arranca un servicio a mano.

- Si el proyecto no tiene `justfile`, no se improvisa: se dice, y solo se crea si la tarea lo pide
  (ver «Crear el `justfile`»).
- Si `just` no está instalado (`just --version` falla), se dice y se para: no se sustituye por las
  órdenes que lanzaría la receta.
- Si una receta falla con `no está implementado` (`sin_implementar`), el proyecto aún no la tiene:
  se dice, y solo se implementa si la tarea lo pide.

## Las recetas

| Receta | Qué hace |
|---|---|
| `build` | Compila todos los servicios |
| `start` | Arranca todos los servicios en segundo plano (logs en `.run/<servicio>.log`); vuelve cuando responden |
| `stop` | Para todos los servicios |
| `info` | Los servicios, cómo conectarse a cada uno y si están arrancados, en JSON. Es la fuente de la verdad |
| `test-offline-fast` | Tests sin la app arrancada, rápidos (unitarios) |
| `test-offline-slow` | Tests sin la app arrancada, lentos (mutación...) |
| `test-offline-long-running` | Tests sin la app arrancada, que pueden durar horas (propiedades...) |
| `test-online-fast` | Smoke test contra la app arrancada |
| `test-online-slow` | Tests e2e y de integración, con guion, contra la app arrancada |
| `test-online-long-running` | Tests exploratorios, sin guion, contra la app arrancada; pueden durar horas. Se hacen con Bombadil: cargar `k-test-bombadil` |

- **Sin argumentos**: siempre todos los servicios y todos los tests. Para ejecutar un test suelto
  se lanza directamente la herramienta del proyecto (en los e2e, `npx playwright test <ruta>`).
- **Las `test-online-*` nunca arrancan la app**: si no está arrancada, fallan y dicen que se lance
  antes `just start`. Lo normal es `just info` (¿está arrancada?), `just start` si no lo está, la
  receta de test y, si la arrancaste tú, `just stop` al acabar.
- **Código de salida**: 0 si todo va bien; distinto de 0 si algo falla o la receta no está
  implementada (una receta sin tests de su tipo existe igual y falla).
- `just` a secas solo enseña la ayuda (los puertos y la lista de recetas): nunca compila ni arranca.
- Al programar, lo habitual es `just build` y `just test-offline-fast`.

### Servicios y salida de `info`

Los servicios son `back`, `front` y `db`; el que el proyecto no tiene no aparece. `info` escribe un
JSON en una línea, con `services` y, en cada servicio, `url`, `user` y `password` (solo si hacen
falta) y `running` (booleano). Los valores van con los puertos en uso. Sale con 0 aunque algún
servicio esté parado: eso lo dice `running`.

```json
{"services":{"back":{"url":"http://localhost:8080","running":true},"front":{"url":"http://localhost:4200","running":true},"db":{"url":"jdbc:postgresql://localhost:5432/app","user":"app","password":"app","running":false}}}
```

La URL de la app (la que se abre en el navegador) es la de `front`; si no hay `front`, la de `back`.

### Puertos y `.run/`

- Puertos por defecto: back 8080, front 4200 y db 5432. La persona los cambia en un `.env` de la
  raíz (`BACK_PORT`, `FRONT_PORT`, `DB_PORT`), que no se commitea. No se tocan: se leen de `info`.
- `.run/` guarda los logs (`.run/<servicio>.log`), los pids y lo que dejan los tests; no se
  commitea. Si algo falla al arrancar, mira ahí el log del servicio.

## Qué se puede cambiar

- **El `justfile` y `scripts/` solo se cambian cuando la tarea lo pide expresamente**: crear el
  `justfile` de un proyecto que no lo tiene, implementar una receta que está `sin_implementar`,
  preparar los e2e... **Nunca para que pase un test o una receta**: si una receta falla, se arregla
  el código del proyecto, no la receta.
- Al cambiarlos, **los nombres de las recetas, su salida y sus códigos de salida no cambian**, ni
  se añaden argumentos.
- **`justfile.extension` es de la persona**: tiene sus recetas propias y las del proyecto que no
  son del contrato. Los agentes no lo usan ni lo cambian.

## Cómo está hecho

- El `justfile` es solo el índice: cada receta llama a `scripts/<receta>.sh`. Lo común está en
  `scripts/lib/comun.sh`: los datos de los servicios (`back_url`, `front_url`, `db_url`,
  `db_user`, `db_password`), `puerto_ocupado`, `exigir_app_arrancada`, `sin_implementar` y
  `servicios_json` (el formato de `info`).
- El `justfile` exporta los puertos (`back_port`, `front_port`, `db_port`) a los scripts, así que
  los scripts se lanzan siempre con `just`, no directamente.
- `justfile.extension` se incluye con `import` y siempre existe (aunque solo tenga comentarios). Si
  redefine una receta del contrato, `just` falla.

## Crear el `justfile`

Solo si la tarea lo pide. La plantilla está en [`plantilla/`](plantilla/), junto a este skill:

1. Copia a la raíz del proyecto `justfile`, `justfile.extension` y `scripts/` (con `cp -a`, para
   que los scripts sigan siendo ejecutables). No sobrescribas nada que ya exista: si hay un
   `justfile`, se dice y se para.
2. Añade `.run/` y `.env` al `.gitignore` del proyecto si no están.
3. En `scripts/lib/comun.sh`, pon los datos de los servicios del proyecto. Si no tiene alguno
   (p. ej. no hay base de datos), quítalo de `servicios_json` y de `info.sh` (y su puerto del
   `justfile` y de `help.sh`). `exigir_app_arrancada` mira el puerto del back; cámbialo si la app
   es solo front.
4. Implementa las recetas que pida la tarea cambiando `sin_implementar` por las órdenes del
   proyecto (para saberlas, ahora sí, se mira el `package.json`, el `pom.xml` y la wiki). Las
   demás se quedan con `sin_implementar`.
5. Comprueba lo que has implementado lanzándolo con `just` (`just build`, `just start`,
   `just info`, `just stop`...).
