# Plantilla de agent-sandbox: la VM de sbx donde corre Claude Code u OpenCode.
# Parte de la imagen de Claude Code de sbx (Ubuntu, usuario agent, Git, gh, Docker con su motor, Python, Go,
# Node 22 y OpenJDK 25) y añade lo que un agente suele necesitar para programar sin pedir nada:
# OpenCode, Node LTS, Google Chrome, los navegadores de Playwright, los clientes de PostgreSQL y MySQL, pip, venv,
# uv y la caché de Maven con Spring Boot. Los programas del kit y de sus grupos (pnpm, just, playwright-cli,
# Maven, Angular CLI y NestJS CLI) los pone su propio instalador, con --only-tools.
#
# La construye `agent-sandbox.sh setup` con `docker build --pull --no-cache -t agent-sandbox:latest`
# (contexto: la raíz del kit), la pasa a sbx con `docker image save` y `sbx template load`, y se vuelve
# a lanzar para actualizarla: sin caché, cada construcción trae las últimas versiones.
# La variante -docker, porque lleva el motor de Docker y su etiqueta start-docker, con la que sbx lo arranca. La
# normal solo trae el cliente, y los proyectos que levantan su base de datos en un contenedor no arrancaban.
FROM docker/sandbox-templates:claude-code-docker

USER root

# Dice al instalador del kit que esto es una VM de agent-sandbox, se entre como se entre en ella: aquí solo pone
# programas, nunca los skills ni las aplicaciones.
RUN echo sandbox > /etc/agent-kit-sitio

# Paquetes de apt: los clientes de bases de datos, python con pip y venv, y OpenJDK 21, para los proyectos que lo
# necesiten. El java y el javac por defecto son los del 25 de la base, y JAVA_HOME los apunta.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates curl jq unzip xz-utils \
        openjdk-21-jdk-headless \
        postgresql-client default-mysql-client \
        python3-pip python3-venv \
    && update-alternatives --set java /usr/lib/jvm/java-25-openjdk-amd64/bin/java \
    && update-alternatives --set javac /usr/lib/jvm/java-25-openjdk-amd64/bin/javac \
    && rm -rf /var/lib/apt/lists/* \
    && java -version && javac -version
ENV JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64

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

# El instalador del kit y los skills, de donde saca los grupos y lo que necesita cada uno. Los skills no se
# instalan en la imagen: en cada VM se montan los de la persona.
COPY agent-kit-install.sh /opt/agent-kit/
COPY lib /opt/agent-kit/lib
COPY skills /opt/agent-kit/skills

USER agent
WORKDIR /home/agent

# Los programas del kit y de todos sus grupos. Lo de npm va en NPM_CONFIG_PREFIX, que la base deja en el PATH, y
# lo demás en ~/.local/bin.
ENV NG_CLI_ANALYTICS=false
ENV PATH=/home/agent/.local/bin:$PATH
RUN bash /opt/agent-kit/agent-kit-install.sh --only-tools --groups java,angular,nestjs \
    && pnpm --version && just --version && mvn --version && ng version && nest --version && playwright-cli --version

# OpenCode 2, con su instalador oficial, en ~/.opencode/bin. Ojo: https://opencode.ai/install solo
# instala OpenCode 1; el 2 (el que usa agent-sandbox, con su API de «serve») va en /v2/install.
RUN curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path \
    && /home/agent/.opencode/bin/opencode --version
ENV PATH=/home/agent/.opencode/bin:$PATH

# Caché de Maven con las dependencias de Spring Boot: se genera un proyecto con la última versión
# estable (Maven, Java 25, web, JPA, validación, H2 y PostgreSQL), se compila con sus tests y se
# borra. Queda ~/.m2.
RUN mkdir /tmp/spring-cache \
    && cd /tmp/spring-cache \
    && curl -fsSL -o starter.zip \
        "https://start.spring.io/starter.zip?type=maven-project&language=java&javaVersion=25&dependencies=web,data-jpa,validation,h2,postgresql" \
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
