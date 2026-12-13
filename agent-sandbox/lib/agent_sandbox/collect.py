"""Recoger de la VM la conversación nativa de Claude, antes de borrarla.

    info = collect_native(vm, ctx)      # nunca lanza: lo que falle queda en info.error
    info.error                          # None si todo fue bien, o el texto para `result.json`

Se trae `~/.claude/projects/` de la VM (ahí deja Claude `<proyecto>/<session_id>.jsonl` y los de sus
subagentes) con `sbx exec <n> tar -C /home/agent/.claude/projects -cf - .` y se extrae en
`<output>/native/claude-projects/`.

**El tar sale de la VM y no se fía** (el agente podría haber puesto lo que quisiera en ella). La
extracción (`safe_extract`) valida cada miembro a mano y solo deja pasar ficheros y carpetas normales
cuya ruta, relativa y sin `..`, cae dentro de la carpeta de destino; lo demás (rutas absolutas,
`..`, enlaces duros o simbólicos, dispositivos, fifos) se salta y se cuenta. Además, si el python lo
tiene (`tarfile.data_filter`, 3.12 y los parches de 3.10 y 3.11), extrae con `filter="data"`. Un tar
que pasa de `MAX_BYTES` en total se rechaza entero.

La recogida **no puede tapar el estado real** de la ejecución: cualquier fallo (sbx, tar, un tar
roto, el disco) se convierte en `CollectInfo.error`, que `result.json` anota en `error` junto al
estado, sin cambiarlo.
"""

import io
import os
import posixpath
import tarfile
from dataclasses import dataclass, field
from typing import Optional

from . import output as out, sbx

# Dónde está la conversación dentro de la VM y dónde se deja en la carpeta de resultados.
VM_PROJECTS = "/home/agent/.claude/projects"
DEST_DIR = "claude-projects"  # dentro de native/
TAR_ARGV = ["tar", "-C", VM_PROJECTS, "-cf", "-", "."]

# Límite del tar entero (suma de los tamaños de sus miembros): las conversaciones son de megas.
MAX_BYTES = 2 * 1024 ** 3
# Cuánto se espera al tar en el host (sbx.exec_capture).
TAR_TIMEOUT_S = 300


@dataclass
class CollectInfo:
    """Qué pasó al recoger. `error` es `None` si todo fue bien (y, si no, el texto para la persona)."""

    error: Optional[str] = None
    files: int = 0  # ficheros extraídos
    skipped: list = field(default_factory=list)  # miembros del tar rechazados por inseguros
    dest: Optional[str] = None


def dest_path(ctx):
    """`<output>/native/claude-projects`."""
    return os.path.join(ctx.output, out.NATIVE_DIR, DEST_DIR)


def _unsafe_reason(member, dest_real):
    """Por qué un miembro del tar no se puede extraer, o `None` si vale."""
    name = member.name
    if not (member.isfile() or member.isdir()):
        return "no es un fichero ni una carpeta (enlace, dispositivo...)"
    if not name or "\x00" in name:
        return "nombre no válido"
    if name.startswith("/") or name.startswith("\\") or (len(name) > 1 and name[1] == ":"):
        return "ruta absoluta"
    partes = name.replace("\\", "/").split("/")
    if ".." in partes:
        return "contiene «..»"
    normal = posixpath.normpath(name)
    destino = os.path.realpath(os.path.join(dest_real, *normal.split("/")))
    if destino != dest_real and not destino.startswith(dest_real.rstrip(os.sep) + os.sep):
        return "cae fuera de la carpeta de destino"
    return None


def safe_extract(data, dest, *, max_bytes=MAX_BYTES):
    """Extrae el tar `data` (bytes) en la carpeta `dest` (se crea) y devuelve `(ficheros, saltados)`.

    `saltados` es la lista de `(nombre, motivo)` de los miembros rechazados (ver el docstring del
    módulo). Lanza `tarfile.TarError` si no es un tar, y `ValueError` si pasa de `max_bytes`.
    """
    os.makedirs(dest, exist_ok=True)
    dest_real = os.path.realpath(dest)
    use_filter = hasattr(tarfile, "data_filter")
    files, skipped = 0, []
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:*") as tar:
        miembros = tar.getmembers()
        if sum(max(m.size, 0) for m in miembros if m.isfile()) > max_bytes:
            raise ValueError("el tar pasa de %d bytes" % max_bytes)
        for miembro in miembros:
            motivo = _unsafe_reason(miembro, dest_real)
            if motivo is not None:
                skipped.append((miembro.name, motivo))
                continue
            try:
                if use_filter:
                    tar.extract(miembro, dest_real, filter="data")
                else:
                    tar.extract(miembro, dest_real)
            except tarfile.FilterError as e:  # el filtro `data` también se queja: se salta, como los demás
                skipped.append((miembro.name, str(e)))
                continue
            if miembro.isfile():
                files += 1
    return files, skipped


def _describe(skipped, limit=3):
    nombres = ", ".join("«%s» (%s)" % (n, m) for n, m in skipped[:limit])
    if len(skipped) > limit:
        nombres += " y %d más" % (len(skipped) - limit)
    return nombres


def collect_native(vm, ctx, *, timeout=TAR_TIMEOUT_S):
    """Trae `~/.claude/projects/` de la VM a `native/claude-projects/`. **Nunca lanza**: devuelve un
    `CollectInfo` con `error` si algo falla (sbx, el tar, el disco o un miembro inseguro).

    Hay que llamarlo con la VM todavía viva (antes de borrarla).
    """
    info = CollectInfo(dest=dest_path(ctx))
    try:
        proc = sbx.exec_capture(vm.name, TAR_ARGV, text=False, timeout=timeout)
        data = proc.stdout or b""
        if not data:
            detalle = (proc.stderr or b"").decode("utf-8", "replace").strip()
            info.error = "No se recogió la conversación de Claude: tar no devolvió nada (código %s)%s." % (
                proc.returncode, ": " + detalle if detalle else "",
            )
            return info
        problemas = []
        if proc.returncode != 0:
            detalle = (proc.stderr or b"").decode("utf-8", "replace").strip()
            problemas.append("tar acabó con el código %s%s" % (proc.returncode, ": " + detalle if detalle else ""))
        try:
            info.files, info.skipped = safe_extract(data, info.dest)
        except (tarfile.TarError, ValueError, OSError) as e:
            problemas.append("no se pudo extraer el tar de la conversación: %s" % e)
        if info.skipped:
            problemas.append("se saltaron %d miembros inseguros del tar: %s" % (len(info.skipped), _describe(info.skipped)))
        if problemas:
            info.error = "Conversación de Claude recogida a medias: " + "; ".join(problemas) + "."
    except sbx.SbxError as e:
        info.error = "No se recogió la conversación de Claude: %s" % e
    except Exception as e:  # la recogida no puede tapar el estado real de la ejecución
        info.error = "No se recogió la conversación de Claude: %s: %s" % (type(e).__name__, e)
    return info
