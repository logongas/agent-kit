# Plantilla de agent-sandbox: la VM de sbx donde corre Claude Code u OpenCode.
# Parte de la imagen de Claude Code de sbx (Ubuntu, usuario agent, Git, gh, Docker, Python, Go,
# Node 22 y OpenJDK 25) y añade lo que un agente suele necesitar para programar sin pedir nada:
# OpenCode, OpenJDK 21 (el por defecto), Maven con la caché de Spring Boot, Node LTS, Angular CLI,
# NestJS CLI, Google Chrome, los navegadores de Playwright, playwright-cli, los clientes de PostgreSQL y MySQL,
# pip, venv, uv y just 1.59.0.
#
# La construye `agent-sandbox.sh setup` con `docker build --pull --no-cache -t agent-sandbox:latest`
# (contexto: esta carpeta), la pasa a sbx con `docker image save` y `sbx template load`, y se vuelve
# a lanzar para actualizarla: sin caché, cada construcción trae las últimas versiones.
FROM docker/sandbox-templates:claude-code

USER root

# Paquetes de apt: OpenJDK 21 y Maven, los clientes de bases de datos y python con pip y venv.
# OpenJDK 21 pasa a ser el java y el javac por defecto (el 25 sigue instalado) y JAVA_HOME lo apunta.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates curl jq unzip xz-utils \
        openjdk-21-jdk-headless maven \
        postgresql-client default-mysql-client \
        python3-pip python3-venv \
    && update-alternatives --set java /usr/lib/jvm/java-21-openjdk-amd64/bin/java \
    && update-alternatives --set javac /usr/lib/jvm/java-21-openjdk-amd64/bin/javac \
    && rm -rf /var/lib/apt/lists/* \
    && java -version && javac -version
ENV JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64

# Google Chrome: el chromium de apt de Ubuntu es solo un envoltorio de snap, que no funciona en el
# sandbox.
RUN curl -fsSL -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb \
    && apt-get update \
    && apt-get install -y --no-install-recommends /tmp/chrome.deb \
    && rm -f /tmp/chrome.deb && rm -rf /var/lib/apt/lists/* \
    && google-chrome-stable --version
ENV CHROME_BIN=/usr/bin/google-chrome-stable

# Node LTS vigente (la que marca https://nodejs.org/dist/index.json) en lugar del 22 de la base.
# Va en /usr/local, que está antes que /usr/bin en el PATH y no toca el paquete de apt.
RUN v="$(curl -fsSL https://nodejs.org/dist/index.json \
        | python3 -c 'import json,sys; print(next(x["version"] for x in json.load(sys.stdin) if x["lts"]))')" \
    && echo "Node $v" \
    && curl -fsSL "https://nodejs.org/dist/$v/node-$v-linux-x64.tar.xz" \
        | tar -xJ -C /usr/local --strip-components=1 \
            --exclude=CHANGELOG.md --exclude=LICENSE --exclude=README.md \
    && node -v && npm -v

# Navegadores de Playwright (chromium y las librerías del sistema que necesita). Van en una carpeta
# común, no en el HOME de root, para que los vea el usuario agent. La carpeta es suya: así el
# `npx playwright install chromium` de un proyecto puede bajar el chromium de su versión de
# @playwright/test, que puede no ser la de la imagen.
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
RUN npx --yes playwright install --with-deps chromium \
    && chown -R agent:agent /opt/ms-playwright \
    && rm -rf /var/lib/apt/lists/* /root/.npm

# uv: la base ya lo trae; si algún día no, se instala.
RUN command -v uv >/dev/null 2>&1 \
    || (curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh) \
    && uv --version

# just 1.59.0, para las recetas del justfile de los proyectos. Se compila con cargo (unos 2 minutos):
# necesita Rust 1.89 o posterior, y el cargo de apt de Ubuntu 26.04 es el 1.93.
RUN apt-get update && apt-get install -y --no-install-recommends cargo && rm -rf /var/lib/apt/lists/*
RUN cargo install just --version 1.59.0 --locked --root /usr/local && just --version

USER agent
WORKDIR /home/agent

# pnpm (con el que se instala todo en los proyectos), Angular CLI, NestJS CLI y playwright-cli (el navegador de los skills de e2e del kit), globales
# (NPM_CONFIG_PREFIX de la base los deja en el PATH).
ENV NG_CLI_ANALYTICS=false
RUN npm install -g @angular/cli @nestjs/cli @playwright/cli@latest pnpm \
    && pnpm --version && ng version && nest --version && playwright-cli --version

# OpenCode 2, con su instalador oficial, en ~/.opencode/bin. Ojo: https://opencode.ai/install solo
# instala OpenCode 1; el 2 (el que usa agent-sandbox, con su API de «serve») va en /v2/install.
RUN curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path \
    && /home/agent/.opencode/bin/opencode --version
ENV PATH=/home/agent/.opencode/bin:$PATH

# Caché de Maven con las dependencias de Spring Boot: se genera un proyecto con la última versión
# estable (Maven, Java 21, web, JPA, validación, H2 y PostgreSQL), se compila con sus tests y se
# borra. Queda ~/.m2.
RUN mkdir /tmp/spring-cache \
    && cd /tmp/spring-cache \
    && curl -fsSL -o starter.zip \
        "https://start.spring.io/starter.zip?type=maven-project&language=java&javaVersion=21&dependencies=web,data-jpa,validation,h2,postgresql" \
    && unzip -q starter.zip \
    && rm starter.zip \
    && mvn -B -q package \
    && cd / && rm -rf /tmp/spring-cache

# Claude Code, siempre en su última versión: la base trae la que tenía al publicarse. Se borran las
# versiones viejas, que ocupan unos 250 MB cada una.
RUN claude update \
    && v="$(claude --version | cut -d' ' -f1)" \
    && find "$HOME/.local/share/claude/versions" -mindepth 1 -maxdepth 1 ! -name "$v" -exec rm -rf {} + \
    && claude --version
