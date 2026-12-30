"""La plantilla propia de la VM: se construye con docker y se carga en sbx.

`build()` hace `docker build --pull --no-cache` de
`template/Dockerfile`, con la raíz del kit como contexto, `docker image save` a un tar temporal y `sbx template load` (sbx no ve las
imágenes del Docker del host). Después comprueba con `sbx template ls --json` que la plantilla
está. Se vuelve a lanzar para actualizarla: sin caché, cada construcción trae las últimas versiones.

El tar va en `${XDG_CACHE_HOME:-~/.cache}/agent-sandbox/` y no en `/tmp` (la imagen pesa varios GB,
y `/tmp` suele ser memoria), y se borra siempre al acabar.
"""

import glob
import os
import subprocess
import tempfile
import time

from . import sbx

# La imagen de docker, y cómo la guarda sbx (el nombre normalizado como Docker).
IMAGE = "agent-sandbox:latest"
REPOSITORY = "docker.io/library/agent-sandbox"
TAG = "latest"
# Con lo que se crean los sandboxes (`sbx create -t`).
REF = REPOSITORY + ":" + TAG

# Patrón (de glob y de mkstemp) del tar de la imagen: un proceso muerto a mitad lo deja en la caché
# y el siguiente `build` lo borra.
TAR_PREFIX = "template-"
TAR_SUFFIX = ".tar"

# Límites en el host, en segundos. La construcción baja sin caché la base y todo lo que instala la
# plantilla (en la SF, 60 min); guardar la imagen en un tar y cargarla en sbx son varios GB.
BUILD_LIMIT = 3600
SAVE_LIMIT = 900
LOAD_LIMIT = 900
QUICK_LIMIT = 60

# A dónde va la salida de `docker build` (`None`: la terminal, como la lanza la persona). Los tests
# la tiran.
BUILD_OUTPUT = None


class TemplateError(Exception):
    """No se ha podido construir, guardar o cargar la plantilla."""


def template_dir():
    """La carpeta `agent-sandbox/lib/template/`, donde está el Dockerfile."""
    return os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "template")


def kit_dir():
    """La raíz del kit: el contexto de `docker build`, del que el Dockerfile copia el instalador y los skills."""
    return os.path.abspath(os.path.join(template_dir(), *[os.pardir] * 3))


def cache_dir():
    """`${XDG_CACHE_HOME:-~/.cache}/agent-sandbox/`, donde va el tar temporal."""
    base = os.environ.get("XDG_CACHE_HOME") or os.path.join(os.path.expanduser("~"), ".cache")
    return os.path.join(base, "agent-sandbox")


def docker(args, *, timeout=QUICK_LIMIT, capture=True, check=True):
    """Lanza `docker <args>` con la entrada en /dev/null y devuelve el `CompletedProcess`.

    Con `capture=False` la salida va a `BUILD_OUTPUT`, la terminal por defecto (la construcción
    larga, que la persona sigue). Con `check` un código
    distinto de 0, no encontrar docker o pasar `timeout` son una `TemplateError`.
    """
    kwargs = {"stdin": subprocess.DEVNULL, "timeout": timeout}
    if capture:
        kwargs.update(capture_output=True, text=True, encoding="utf-8", errors="replace")
    elif BUILD_OUTPUT is not None:
        kwargs.update(stdout=BUILD_OUTPUT, stderr=BUILD_OUTPUT)
    orden = "docker " + " ".join(args)
    try:
        proc = subprocess.run(["docker", *args], **kwargs)
    except FileNotFoundError as e:
        raise TemplateError("No se encuentra docker en el PATH.") from e
    except subprocess.TimeoutExpired as e:
        raise TemplateError("%s ha pasado el límite de %s s." % (orden, timeout)) from e
    except OSError as e:
        raise TemplateError("No se puede lanzar docker: %s" % e) from e
    if check and proc.returncode != 0:
        detalle = (proc.stderr or "").strip() if capture else ""
        raise TemplateError(
            "%s ha fallado con el código %d%s" % (orden, proc.returncode, ": " + detalle if detalle else "")
        )
    return proc


def find(templates=None):
    """La plantilla de `sbx template ls --json` (dict con `size`, `created_at`...), o `None` si falta."""
    for t in sbx.template_ls() if templates is None else templates:
        if t.get("repository") == REPOSITORY and t.get("tag") == TAG:
            return t
    return None


def exists():
    """Dice si sbx tiene la plantilla `agent-sandbox:latest`."""
    return find() is not None


def _image_id():
    """El id de la imagen `agent-sandbox:latest` en docker, o `None` si no hay."""
    proc = docker(["image", "inspect", "--format", "{{.Id}}", IMAGE], check=False)
    return proc.stdout.strip() or None if proc.returncode == 0 else None


def _image_size():
    proc = docker(["image", "inspect", "--format", "{{.Size}}", IMAGE], check=False)
    try:
        return int(proc.stdout.strip()) if proc.returncode == 0 else None
    except ValueError:
        return None


def _clean_old_tars(directory):
    for ruta in glob.glob(os.path.join(directory, TAR_PREFIX + "*" + TAR_SUFFIX)):
        try:
            os.remove(ruta)
        except OSError:
            pass


def build(log=lambda texto: print(texto, flush=True)):
    """Construye la plantilla y la deja en sbx. Devuelve un dict con lo medido:

    - `seconds`: lo que ha tardado todo (construir, guardar y cargar);
    - `build_seconds`, `save_seconds`, `load_seconds`: cada paso;
    - `image_bytes`: lo que pesa la imagen en docker (o `None`);
    - `template_bytes`: lo que pesa la plantilla en `sbx template ls` (o `None`).

    `log(texto)` recibe los avisos de progreso, en español. Lanza `TemplateError` (docker, tar,
    plantilla que no aparece) o `sbx.SbxError` (sbx). El tar temporal se borra siempre.
    """
    dockerfile = os.path.join(template_dir(), "Dockerfile")
    if not os.path.isfile(dockerfile):
        raise TemplateError("Falta %s." % dockerfile)
    directorio = cache_dir()
    try:
        os.makedirs(directorio, exist_ok=True)
    except OSError as e:
        raise TemplateError("No se puede crear %s: %s" % (directorio, e)) from e
    _clean_old_tars(directorio)

    inicio = time.monotonic()
    antigua = _image_id()
    log("Construyendo la plantilla %s (baja todo sin caché: tarda varios minutos)..." % IMAGE)
    docker(
        ["build", "--pull", "--no-cache", "-t", IMAGE, "-f", dockerfile, kit_dir()],
        timeout=BUILD_LIMIT, capture=False,
    )
    construida = time.monotonic()
    nueva = _image_id()
    if antigua and antigua != nueva:
        # La construcción anterior se queda sin etiqueta y ocupa varios GB: se quita (si algo la usa, se deja).
        docker(["image", "rm", antigua], check=False)

    fd, tar = tempfile.mkstemp(prefix=TAR_PREFIX, suffix=TAR_SUFFIX, dir=directorio)
    os.close(fd)
    try:
        log("Guardando la imagen en %s..." % tar)
        docker(["image", "save", "-o", tar, IMAGE], timeout=SAVE_LIMIT)
        guardada = time.monotonic()
        log("Cargando la plantilla en sbx...")
        sbx.template_load(tar, timeout=LOAD_LIMIT)
        cargada = time.monotonic()
    finally:
        try:
            os.remove(tar)
        except FileNotFoundError:
            pass
        except OSError as e:
            log("No se ha podido borrar %s: %s" % (tar, e))

    plantilla = find()
    if plantilla is None:
        raise TemplateError("sbx no muestra la plantilla %s en «sbx template ls» tras cargarla." % REF)
    return {
        "seconds": cargada - inicio,
        "build_seconds": construida - inicio,
        "save_seconds": guardada - construida,
        "load_seconds": cargada - guardada,
        "image_bytes": _image_size(),
        "template_bytes": plantilla.get("size"),
    }
