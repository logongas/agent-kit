# Plantilla del sandbox del Brain java-angular.
# La base ya trae Git, gh, Claude Code, Node.js 22, Python, Go y Java 25.
# La aplicación es un backend en Java con Spring Boot (se compila con el
# wrapper ./mvnw, sin Maven instalado) y un cliente Angular (se usa con npx,
# sin Angular CLI instalado), así que se añaden jq y Google Chrome, para los
# tests del cliente (Karma con ChromeHeadless). El chromium de apt de Ubuntu es
# solo un envoltorio de snap, que no funciona en el sandbox, y la descarga de
# Puppeteer la bloquea el proxy: por eso el .deb oficial de Google, instalado aquí.
# Si algún día necesita contenedores dentro, cambiar la base a
# docker/sandbox-templates:claude-code-docker.
#
# Claude Code, siempre en su última versión: la base trae la que tenía al
# publicarse (2.1.162 en junio de 2026), que no conoce los modelos nuevos y elige
# otros por defecto. El Engine la construye sin caché (docker build --pull
# --no-cache), así que cada construcción trae la última. Se borran las versiones
# viejas, que ocupan unos 250 MB cada una.
FROM docker/sandbox-templates:claude-code
USER root
RUN apt-get update && apt-get install -y --no-install-recommends jq curl ca-certificates \
    && curl -fsSL -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb \
    && apt-get install -y --no-install-recommends /tmp/chrome.deb \
    && rm -f /tmp/chrome.deb && rm -rf /var/lib/apt/lists/* \
    && google-chrome-stable --version
ENV CHROME_BIN=/usr/bin/google-chrome-stable
USER agent
RUN claude update \
    && v="$(claude --version | cut -d' ' -f1)" \
    && find "$HOME/.local/share/claude/versions" -mindepth 1 -maxdepth 1 ! -name "$v" -exec rm -rf {} + \
    && claude --version
