# agent-cloud

Ejecuta un agente (Claude Code u OpenCode) en GitHub Actions en el issue y la rama de un trabajo: la
petición va en el texto del issue y arranca al ponerle la etiqueta. Sube los commits a la rama, comprueba
el resultado en otra máquina, publica el informe de los tests e2e en GitHub Pages y lo cuenta en un
comentario. Si ha aplicado un plan, repara además los tests y guarda en su `.aplicado.json` el gasto y cómo
han quedado. Nunca cierra el issue ni sube nada a la rama principal.

Cómo se usa (instalación, secretos, planes, qué significa cada rojo y límites) está en
[`docs/AGENT-CLOUD.md`](../docs/AGENT-CLOUD.md); cómo está hecho y por qué, en
[la wiki](../agents_wiki/agent-cloud/arquitectura.md). Esto es para quien lo cambia.

## Qué hay

| Dónde | Qué es |
|---|---|
| `.github/workflows/agent-cloud.yml` (en la raíz del kit) | Entrada: permiso, lectura del issue, elección de la rama y cola por rama |
| `.github/workflows/agent-cloud-ejecutar.yml` (en la raíz del kit) | Jobs `trabajar`, `subir`, `comprobar`, `pages`, `resultado` y `cancelado` |
| `agent-cloud.sh` | La orden de terminal: pone la petición en el issue y la etiqueta |
| `lib/` | Los scripts de los jobs (cada uno explica sus variables de entorno en la cabecera) y `orden.sh`, lo que hace `agent-cloud.sh` |
| `plantilla/` | Los tres ficheros que lleva cada proyecto, con las mismas rutas |
| `tests/` | Tests de los scripts y de la orden |

Los workflows compartidos están fuera de esta carpeta porque GitHub lo obliga. La instalación
(`--agent-cloud`) está en `lib/agent-kit-install.py`, con sus tests en `bin/tests/`.

## La orden

```
agent-cloud.sh [--agent claude|opencode] [--model MODELO] [--] "PROMPT"
agent-cloud.sh --check
```

En la rama de un issue usa ese issue; en la principal crea el issue y su rama en `origin`; en otra, para.
Exige que esté todo commiteado y subido. Escribe la URL del issue (es lo único que va a la salida estándar)
y termina. Sale con 0, con 1 si algo falla y con 2 si está mal escrita. `--check` no lanza nada: solo dice
si se puede usar en este proyecto y en esta rama.

La petición va al final del texto del issue, entre dos marcas, con los campos del formulario, y la lee
`lib/leer-peticion.sh`: si cambia uno de los tres, hay que cambiar los otros.

## Ponerlo en un proyecto

Lo hace `agent-kit-install.sh --agent-cloud` (el paso 1 y la etiqueta del 5). A mano:

1. Copiar el contenido de `plantilla/` a la raíz del proyecto, sin pisar lo que ya haya.
2. Poner en `agents.config.json` los `grupos` del proyecto y su versión de `java`: `agent-cloud-preparar` instala esos programas. Si necesita otro runtime, añadir su paso en `.github/actions/agent-cloud-preparar/action.yml`.
3. Tener en el `justfile` las recetas `setup`, `build`, `test-offline-fast`, `test-offline-slow`, `start`, `info`,
   `test-online-slow` y `stop`. Las que no estén implementadas se saltan.
4. Commitear los ficheros en la rama por defecto.
5. En GitHub: crear la etiqueta `agent-cloud`, poner el secreto del agente que se vaya a usar y
   activar Pages con origen «GitHub Actions». Los secretos:
   - Claude: `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token` y `gh secret set CLAUDE_CODE_OAUTH_TOKEN`).
   - OpenCode: `OPENCODE_API_KEY` (`gh secret set OPENCODE_API_KEY`). Los modelos gratis `opencode/*`
     funcionan sin él. No se pasan claves de otros proveedores.

Para usarlo desde la web: crear un issue con el formulario **agent-cloud** (`Rama`, `Agente`, `Modelo`
y `Prompt`) y ponerle la etiqueta `agent-cloud`. Con la rama vacía o la principal, se crea la del issue. El agente es `claude` (también si está vacío) u
`opencode`. El modelo vacío es `sonnet` con Claude; con OpenCode hay que escribirlo, como
`proveedor/modelo`.

## Desarrollo

- Los scripts salen de `agent-kit` (entrada `ref-kit`, por defecto `master`) y la preparación de la
  máquina, de la rama por defecto del proyecto. Nunca de la rama de trabajo, que es la que escribe el
  agente.
- Los proyectos usan lo último de `master`: un cambio llega a todos al subirlo, y un fallo también.
- Si un job necesita un permiso nuevo, hay que concederlo además en el job `ejecutar` de
  `agent-cloud.yml`, en el workflow de `plantilla/` y en el de cada proyecto que ya lo tenga.
- El texto de fuera (prompt, rama, agente, modelo) nunca va en un `${{ }}` dentro de un `run:`: se pasa por `env:`.
- El agente no recibe el `GITHUB_TOKEN`. Ningún job con permiso de escritura en el repositorio ejecuta
  código de la rama: `comprobar` lo ejecuta y no lleva secretos ni permisos de escritura; `resultado` puede
  escribir y no la baja a ninguna carpeta.
- `trabajar` tiene un límite de 5 h 30 min para los dos agentes, menor que el del job: si cambia uno, hay
  que mirar el otro.
- Logs, artefactos, comentarios y web pueden ser públicos: nada de la conversación del agente.
- Las actions van fijadas por SHA, con la versión en un comentario.
- El formulario no lleva `labels:`, y `Prompt` es su último campo.

## Pruebas

En local, desde la raíz del kit, sin GitHub y sin gastar de la suscripción:

```bash
python3 -B -m unittest discover -s agent-cloud/tests
shellcheck agent-cloud/agent-cloud.sh agent-cloud/lib/*.sh
python3 -B -m unittest discover -s bin/tests    # el instalador
actionlint .github/workflows/agent-cloud*.yml agent-cloud/plantilla/.github/workflows/agent-cloud.yml
```

Los tests usan carpetas temporales y órdenes falsas (`gh`, `curl`, `claude`, `opencode`). Si no está `actionlint`, se
baja de sus [releases](https://github.com/rhysd/actionlint/releases) a una carpeta temporal y se
comprueba su suma. Solo se queja de `queue` en `concurrency`, que no conoce: no es un fallo. `actionlint` no mira la action ni el
formulario de la plantilla: de ellos solo se comprueba en local que son YAML válido.

### En GitHub

Un workflow solo se comprueba de verdad en GitHub. Gasta (de la suscripción o de la clave) y sube código, así que hay
que **pedir permiso al dueño antes**. Se hace en un proyecto de prueba, con planes y prompts
pequeños; al acabar se borran las ramas y se cierran los issues de prueba. Qué está comprobado y qué no, en
[la wiki](../agents_wiki/agent-cloud/pruebas.md#en-github).

Para probar una rama de `agent-kit` sin subirla a `master`, en el `.github/workflows/agent-cloud.yml`
del proyecto (en su rama por defecto, que es la que usan los issues) se cambian las dos cosas:

```yaml
    uses: logongas/agent-kit/.github/workflows/agent-cloud.yml@<rama>
    with:
      ref-kit: <rama>
```
