---
description: Cómo compilan, arrancan y prueban los agentes un proyecto - el justfile del proyecto es el contrato (recetas build, start, stop, info y las seis de test test-<offline|online>-<fast|slow|long-running>, sin argumentos) y los agentes lo lanzan con just; el skill global k-just lo explica y dice cuándo puede un agente cambiarlo; el código de las recetas en scripts/, la ayuda al lanzar just sin receta, el justfile.extension donde la persona añade sus propias recetas sin mezclarlas con las del contrato, una plantilla mínima en use-just/; los servicios back, front y db, el JSON de info (la fuente de la verdad, con running), los puertos (con .env), la carpeta .run y cómo pasa la Software Factory de proyecto.sh a just.
sources:
  - resource: diseno.md
---

# Usar just: cómo compilan, arrancan y prueban los agentes un proyecto

## Intención

Los e2e de [`diseno.md`](diseno.md) necesitan que un agente compile, arranque
y pare la app y sepa su URL. Hoy eso lo adivina de la wiki, el `package.json`
o el `pom.xml`, y la Software Factory tiene su propio `proyecto.sh`, que no
arranca nada.

Se quiere un **único contrato por proyecto, el `justfile`**, que valga igual
en la máquina de la persona, en agent-sandbox y en la Software Factory. Los
agentes solo lanzan sus recetas con `just <receta>`; nunca deducen órdenes.

Cada receta está porque alguien la usa:

- **La red de la Software Factory**, que no tiene agente: `build`, `start`,
  las `test-*` y `stop`.
- **Los agentes**: `build` y `test-offline-fast` al programar; `info`,
  `start`, `stop` y `test-online-slow` en los tests e2e
  ([`diseno.md`](diseno.md)).
- **La persona y la CI**: todas.

## El contrato

La plantilla mínima está en [`use-just/`](use-just/) (`justfile`,
`justfile.extension` y `scripts/`); se copia a cada proyecto. Proyecto de
referencia: `secretaria-virtual`, que ya lo usa.

| Receta | Qué hace |
|---|---|
| `build` | Compila todos los servicios |
| `start` / `stop` | Arranca en segundo plano / para todos los servicios |
| `info` | Los servicios, cómo conectarse y si están arrancados (JSON, abajo). Es la fuente de la verdad |
| `test-offline-<fast\|slow\|long-running>` | Tests sin la app arrancada: unitarios / mutación / propiedades |
| `test-online-<fast\|slow\|long-running>` | Tests contra la app arrancada: smoke / e2e con guion / exploratorios |

- **Nombres, salida y códigos de salida no cambian.** Interfaz en inglés.
- Sin argumentos: siempre todos los servicios y todos los tests. Para
  ejecutar un test suelto, el agente lanza la herramienta del proyecto
  directamente (en los e2e, `npx playwright test <ruta>`).
- Las `test-online-*` fallan si la app no está arrancada; nunca la arrancan.
- Una receta sin tests de su tipo existe igual y **falla** (`sin_implementar`).
- Servicios: `back`, `front` y `db`; el que el proyecto no tiene se omite
  (una app sin base de datos no lleva `db`). El proyecto no sabe nada del
  sandbox: los servicios son procesos normales.
- El código va en `scripts/<receta>.sh` (lo común en `scripts/lib/comun.sh`);
  el `justfile` es solo el índice. `just` a secas enseña la ayuda
  (`default` → `scripts/help.sh`), así nunca compila ni arranca por error.
- **`justfile.extension`**: las recetas propias de la persona o del proyecto,
  incluido con `import`. Siempre existe (aunque vacío). Los agentes no lo
  usan, y no puede redefinir una receta del contrato (`just` falla).
- **Puertos**: por defecto 8080, 4200 y 5432; en la máquina de la persona se
  cambian con un `.env` (`BACK_PORT`, `FRONT_PORT`, `DB_PORT`) que no se
  commitea. En las VM no chocan: cada una tiene su red.
- **`.run/`**: logs (`.run/<servicio>.log`), pids...; no se commitea.
- **Si un servicio está arrancado** lo dice `puerto_ocupado` (en
  `scripts/lib/comun.sh`): con `ss` si está y funciona y, si no (Git Bash en
  Windows no lo tiene), conectándose con `/dev/tcp/localhost/<puerto>` de bash.

### Salida de `info`

Formato exacto (lo escribe `servicios_json`): JSON en una línea, `services`
con `back`, `front` y `db` en ese orden (solo los que el proyecto tiene); en
cada uno `url`, `user` y
`password` solo si hacen falta, y `running` (booleano) al final. Valores con
los puertos en uso. Si dos servicios son el mismo proceso, se repiten. Sale
con 0 aunque algún servicio esté parado: quien quiera saberlo mira `running`.

```json
{"services":{"back":{"url":"http://localhost:8080","running":true},"front":{"url":"http://localhost:4200","running":true},"db":{"url":"jdbc:postgresql://localhost:5432/app","user":"app","password":"app","running":false}}}
```

## `k-just`: lo que saben los agentes

Skill global de conocimiento (`skills/global/k-just/`), que se carga por su
descripción cuando hay que compilar, arrancar, parar o probar un proyecto, o
saber su URL. Dice:

- Las recetas del contrato, qué hace cada una y la salida de `info`.
- Que se usan siempre las recetas y nunca se deducen órdenes del
  `package.json`, el `pom.xml` o la wiki.
- **Cuándo puede un agente cambiar el `justfile` y `scripts/`**: solo cuando
  una tarea se lo pide expresamente (crear el `justfile` de un proyecto que no
  lo tiene, implementar una receta que está `sin_implementar`, preparar los
  e2e...), y nunca para que pase un test o una receta. Basta con decírselo:
  no hace falta impedirlo de otra forma.
- Que `justfile.extension` es de la persona: los agentes no lo usan ni lo
  cambian.
- Cómo se crea un `justfile` desde la plantilla (que va dentro del skill,
  como anexo) y cómo se rellenan los datos de `scripts/lib/comun.sh`.

## `just` en la VM de agent-sandbox

No está en la plantilla de la VM. Se añade a
`agent-sandbox/lib/template/Dockerfile`, como root (probado: unos 1 min 45 s;
`just` 1.59.0 necesita Rust 1.89+ y Ubuntu 26.04 trae `cargo` 1.93.1):

```dockerfile
RUN apt-get update && apt-get install -y --no-install-recommends cargo && rm -rf /var/lib/apt/lists/*
RUN cargo install just --version 1.59.0 --locked --root /usr/local && just --version
```

## `just` en la máquina de la persona

Lo instala el propio instalador del kit (`lib/agent-kit-install.py`, que
lanzan `agent-kit-install.sh` y `agent-kit-install.cmd`), siempre, también
con `--solo-global` y desde el hook `post-merge`; no hay
`k-just.instalar.py`. Si `just --version` ya responde, no hace nada; si no:

- **Linux**: si no hay `cargo`, lo instala con `apt`. Después mira su
  versión: si vale para `just` 1.59.0 (Rust 1.89 o posterior), lanza
  `cargo install just --version 1.59.0 --locked --root ~/.local`, que lo deja
  en `~/.local/bin`, como los demás comandos del kit (en `~/.cargo/bin` podría
  no estar en el `PATH` y se recompilaría en cada ejecución); si no vale,
  avisa y no instala `just`. `apt` va con `sudo` (sin terminal, `sudo -n`).
- **Windows**: baja de las releases de GitHub el binario
  `just-1.59.0-x86_64-pc-windows-msvc.zip` y deja `just.exe` en
  `%USERPROFILE%\.local\bin`, que ya está en el `Path` del usuario.

Si falla, avisa y sigue.

## La Software Factory: de `proyecto.sh` a `just`

Se decide aquí; se hace en su propio plan.

**Hoy**: cada proyecto commitea el skill `do-software-factory-build`
(`SKILL.md` y `proyecto.sh` con `compilar`, `test` y `verificar`). El Engine
lanza `verificar` (la red de seguridad) en una VM sin agente al llegar a
Terminado y antes de subir el cierre (`verifyCommand()`, un solo plazo
`verificar_timeout_s`); `checkReady`/`projectReady` exigen el skill, y
`forbidden`/`mayChange` impiden que un agente lo cambie.

**Será**:

- Desaparece `do-software-factory-build` (ejemplo del Brain y su copia en
  `docs/SOFTWARE-FACTORY.md`). La fábrica exige el `justfile`.
- Los agentes usan `just build` y `just test-offline-fast` (y, si toca,
  `start`, `test-online-*`, `stop`).
- La red lanza `build`, las tres `test-offline-*`, `start`, las tres
  `test-online-*` (de menos a más lenta) y `stop`. Se para en el primer fallo,
  pero `stop` va siempre tras `start`. Un plazo por receta en el `brain.json`.
- Ningún agente puede cambiar el `justfile` ni `scripts/` (sí
  `justfile.extension`); además del `forbidden` del Engine, lo dice `k-just`.
- Cambio de golpe: sin `justfile`, el proyecto se queda esperando.

## Cambios en [`diseno.md`](diseno.md)

Ya aplicados:

- La URL de la app y si está levantada salen de `just info`; se arranca,
  compila y para con `just start`, `just build` y `just stop`.
- La suite e2e es `just test-online-slow`; desaparecen los scripts del kit
  `test-e2e-check-install.sh` y `test-e2e-run.sh`.
- «Preparar el proyecto» comprueba (o crea) el `justfile` en vez de escribir
  en la wiki cómo se arranca la app.
- No hay recetas propias de e2e.

## Documentación

- `agents_wiki/agent-sandbox/implementacion/vm.md`, el comentario del
  principio del Dockerfile y `docs/AGENT-SANDBOX.md`: la VM trae `just` 1.59.0.
- ADR, en las decisiones de los e2e cuando [`diseno.md`](diseno.md) las cree:

  > **Los agentes compilan, arrancan y prueban un proyecto solo con su
  > `justfile`**, con las recetas `build`, `start`, `stop`, `info` y
  > `test-<offline|online>-<fast|slow|long-running>`, cuyo nombre, salida y
  > códigos de salida no cambian. Las recetas propias van en
  > `justfile.extension`. El proyecto no sabe nada del sandbox. `k-just` dice
  > cuándo puede un agente cambiarlo. Descartado: una orden del kit por encima
  > de `just` (`app-manager.sh`).

## Pendiente para hacer

1. Hacer el plan de la Software Factory (otra sesión de `/do-plan`):
   - **Engine**: la red con las recetas de `just` (`verifyCommand`,
     `terminated`, `closeVerified`, `git-manager close --verificar`), plazo
     por receta, `checkReady`/`projectReady` con el `justfile`,
     `forbidden`/`mayChange` con `justfile` y `scripts/`, y sus tests.
   - **Skills del Brain**: `do-factory-comun/contrato.md`, los de fase y
     `do-factory-fusionar` con `just`; `checkCommands` deja `proyecto.sh`.
   - **Quitar `do-software-factory-build`** y explicar en la guía el `justfile`.
   - **Wiki de la fábrica**: lo que habla de `proyecto.sh`.

## Descartado

- **`app-manager.sh` por encima de `just`**: por ahora no aporta nada.
- **JSON en el repositorio o entrada en `agents.config.json`**: todo vive en
  el `justfile`.
- **Una receta `verify` del proyecto**: la red encadena las del contrato.
- **`status`**: sobra; `info` lleva `running` de cada servicio.
- **Filtros en las recetas** (una ruta en `test-online-slow`...): un test
  suelto lo ejecuta el agente con la herramienta del proyecto.
- **Recetas para lo que hace un agente** (un grupo `e2e` con la sesión de
  `playwright-cli`, crear tests a partir de su fichero...): el `justfile` es
  para órdenes fijas, no para lanzar agentes ni hacer su trabajo.
- **Red solo con `build` + `test-offline-fast`**: los e2e no pasarían nunca.
- **Código o recetas propias dentro del `justfile`**: deja de leerse de un
  vistazo y se mezcla con el contrato.
- **Que `just` a secas lance una receta del contrato**: compilaría por error.
- **Un solo plazo para toda la red**: obligaría a dar horas a todo.
- **Que los agentes cambien el `justfile`**: la red perdería su garantía.
- **Admitir un tiempo `proyecto.sh` y `justfile`**: dos caminos que mantener.

## Fuera de alcance

- Hacer el cambio de la Software Factory: va en su propio plan.
