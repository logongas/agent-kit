---
description: Qué lleva la plantilla agent-sandbox:latest (OpenCode 2, Java 25 y 21, Maven con su caché, Node LTS, las CLI de Angular y Nest, Chrome, Playwright y playwright-cli, clientes de bases de datos, uv, just 1.59.0, Claude actualizado) y cómo la construye template.build (docker build sin caché, tar en la caché del usuario, sbx template load) cuando lo pide setup.
---

# La plantilla

`agent-sandbox:latest` se construye desde `/agent-sandbox/lib/template/Dockerfile`, que parte de
`docker/sandbox-templates:claude-code-docker` (la que lleva el motor de Docker, que sbx arranca solo) y añade
([ADR-05](../ADR.md#adr-05--la-plantilla-de-la-vm-es-propia-y-la-construye-setup)):

- OpenCode 2 (con su instalador, `https://opencode.ai/v2/install`), en `~/.opencode/bin` del usuario `agent`;
- OpenJDK 25, el de la base, como `java` y `javac` por defecto (`update-alternatives`) y `JAVA_HOME`; el 21 también está instalado;
- la caché de `~/.m2` con un proyecto Spring Boot de la última versión (web, JPA, validación, H2 y
  PostgreSQL) compilado al construir y borrado después;
- Node LTS vigente en `/usr/local`, en lugar del 22 de la base;
- los programas del kit y de sus grupos, que pone su propio instalador (`agent-kit-install.sh --only-tools --groups
  java,angular,nestjs`): `pnpm`, `just` 1.59.0, Maven, Angular CLI, NestJS CLI y `playwright-cli`, con la que manejan el
  navegador los skills de e2e. Un grupo nuevo del kit hay que añadirlo a esa línea;
- Google Chrome (`CHROME_BIN`; el chromium de apt es un envoltorio de snap que no funciona en el sandbox) y el
  chromium de Playwright en `/opt/ms-playwright`, carpeta del usuario `agent` para que cada proyecto pueda bajar
  allí el chromium de su versión de `@playwright/test`;
- el fichero `/etc/agent-kit-sitio`, con `sandbox`, por el que el instalador del kit sabe que está en la VM
  ([el instalador](instalador.md#dentro-de-la-vm));
- `psql` y `mysql`, `python3-pip`, `python3-venv` y uv;
- Claude Code actualizado (`claude update`), sin las versiones viejas.

`template.build()` hace `docker build --pull --no-cache -t agent-sandbox:latest` (con `-f` y la raíz del kit como contexto, porque el
Dockerfile copia el instalador y `skills/` en `/opt/agent-kit`), borra la
imagen anterior que quede sin etiqueta, `docker image save` a un tar en `${XDG_CACHE_HOME:-~/.cache}/agent-sandbox/`
(no en `/tmp`, que suele ser memoria y la imagen pesa varios GB; se borra siempre, y los restos de un proceso
muerto, al empezar), `sbx template load` y comprueba con `sbx template ls --json` que existe
`docker.io/library/agent-sandbox:latest`. Cuánto pesa y cuánto tarda, en [comportamiento](../comportamiento.md#la-plantilla).

La construye el paso 7 de [`setup`](setup.md#los-siete-pasos): sin preguntar si falta y, con terminal, preguntando si ya está.
Se vuelve a lanzar `setup` para actualizarla. Si falta al hacer un `run`, este falla con `infra_error` y dice que se
lance `setup` ([la VM](vm.md#la-vm)).
