---
description: Qué lleva la plantilla agent-sandbox:latest (OpenCode 2, Java 21, Maven con su caché, Node LTS, las CLI de Angular y Nest, Chrome, Playwright y playwright-cli, clientes de bases de datos, uv, just 1.59.0, Claude actualizado) y cómo la construye template.build (docker build sin caché, tar en la caché del usuario, sbx template load) cuando lo pide setup.
---

# La plantilla

`agent-sandbox:latest` se construye desde `/agent-sandbox/lib/template/Dockerfile`, que parte de
`docker/sandbox-templates:claude-code` y añade
([ADR-05](../ADR.md#adr-05--la-plantilla-de-la-vm-es-propia-y-la-construye-setup)):

- OpenCode 2 (con su instalador, `https://opencode.ai/v2/install`), en `~/.opencode/bin` del usuario `agent`;
- OpenJDK 21 como `java` y `javac` por defecto (`update-alternatives`) y `JAVA_HOME`; el 25 sigue instalado;
- Maven y la caché de `~/.m2` con un proyecto Spring Boot de la última versión (web, JPA, validación, H2 y
  PostgreSQL) compilado al construir y borrado después;
- Node LTS vigente en `/usr/local`, en lugar del 22 de la base;
- `pnpm`, `@angular/cli`, `@nestjs/cli` y `@playwright/cli` (la orden `playwright-cli`, con la que manejan el navegador los
  skills de e2e del kit) globales;
- Google Chrome (`CHROME_BIN`; el chromium de apt es un envoltorio de snap que no funciona en el sandbox) y el
  chromium de Playwright en `/opt/ms-playwright`, carpeta del usuario `agent` para que cada proyecto pueda bajar
  allí el chromium de su versión de `@playwright/test`;
- `psql` y `mysql`, `python3-pip`, `python3-venv` y uv;
- `just` 1.59.0 en `/usr/local/bin`, para las recetas del `justfile` de los proyectos: se compila con `cargo install
  --locked` (el `cargo` de apt), porque necesita Rust 1.89 o posterior;
- Claude Code actualizado (`claude update`), sin las versiones viejas.

`template.build()` hace `docker build --pull --no-cache -t agent-sandbox:latest` (contexto `lib/template/`), borra la
imagen anterior que quede sin etiqueta, `docker image save` a un tar en `${XDG_CACHE_HOME:-~/.cache}/agent-sandbox/`
(no en `/tmp`, que suele ser memoria y la imagen pesa varios GB; se borra siempre, y los restos de un proceso
muerto, al empezar), `sbx template load` y comprueba con `sbx template ls --json` que existe
`docker.io/library/agent-sandbox:latest`. Cuánto pesa y cuánto tarda, en [comportamiento](../comportamiento.md#la-plantilla).

La construye el paso 7 de [`setup`](setup.md#los-siete-pasos): sin preguntar si falta y, con terminal, preguntando si ya está.
Se vuelve a lanzar `setup` para actualizarla. Si falta al hacer un `run`, este falla con `infra_error` y dice que se
lance `setup` ([la VM](vm.md#la-vm)).
