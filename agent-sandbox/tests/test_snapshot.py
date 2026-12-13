"""La foto inicial y `changes.patch` (snapshot.py), con repositorios de juguete y el git real del host."""

import os
import shutil
import subprocess
import tempfile
import types
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)

from agent_sandbox import snapshot

HAY_GIT = shutil.which("git") is not None


def git(cwd, *args, check=True):
    """Una orden de git del test (con una identidad fija) y su salida."""
    env = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t")
    proc = subprocess.run(["git", *args], cwd=cwd, env=env, capture_output=True, text=True, check=check)
    return proc.stdout


def write(base, name, content="x\n", mode="w"):
    path = os.path.join(base, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, mode) as f:
        f.write(content)
    return path


def objetos(project):
    """Todos los ficheros de objetos del `.git` de `project` (para ver que no cambian)."""
    base = os.path.join(project, ".git", "objects")
    return sorted(os.path.relpath(os.path.join(d, f), base) for d, _, fs in os.walk(base) for f in fs)


def patch_files(patch):
    """Los ficheros que cita un patch (`git apply --numstat -z`: sin comillas ni escapes)."""
    with tempfile.TemporaryDirectory() as tmp:  # fuera de cualquier repositorio: dentro de uno, git apply solo mira su subcarpeta
        fichero = os.path.join(tmp, "x.patch")
        with open(fichero, "w", encoding="utf-8") as f:
            f.write(patch)
        proc = subprocess.run(["git", "apply", "--numstat", "-z", fichero], cwd=tmp, capture_output=True, check=True)
    nombres = []
    for entrada in proc.stdout.split(b"\0"):
        if entrada:
            nombres.append(entrada.split(b"\t", 2)[2].decode("utf-8"))
    return sorted(nombres)


@unittest.skipUnless(HAY_GIT, "hace falta git")
class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.home = os.path.join(self.root, "home")
        self.state = os.path.join(self.root, "state")
        os.makedirs(self.home)
        env = {"HOME": self.home, "XDG_STATE_HOME": self.state, "GIT_CONFIG_NOSYSTEM": "1"}
        patch = unittest.mock.patch.dict(os.environ, env)
        patch.start()
        self.addCleanup(patch.stop)
        self.proyecto = os.path.join(self.root, "proyecto")
        os.makedirs(self.proyecto)
        self.out = os.path.join(self.root, "res")  # fuera del proyecto, salvo que el test diga otra cosa
        os.makedirs(self.out)

    def ctx(self, project=None, output=None):
        return types.SimpleNamespace(project=project or self.proyecto, output=output or self.out)

    def repo(self, project=None):
        """Un repositorio con un commit (a.txt, b.txt, c.txt)."""
        project = project or self.proyecto
        git(project, "init", "-q", "-b", "main")
        for nombre in ("a.txt", "b.txt", "c.txt"):
            write(project, nombre, "contenido de %s\n" % nombre)
        git(project, "add", "-A")
        git(project, "commit", "-q", "-m", "inicial")
        return project

    def carpetas_de_fotos(self):
        base = snapshot.snapshots_dir()
        return sorted(os.listdir(base)) if os.path.isdir(base) else []

    def finish(self, snap, nombre="changes.patch"):
        res = snap.finish(os.path.join(self.out, nombre))
        with open(res.patch_path, encoding="utf-8") as f:
            return res, f.read()

    def assert_aplica(self, copia, patch_path):
        """El patch se aplica sobre `copia` (el estado inicial)."""
        proc = subprocess.run(["git", "apply", "--check", patch_path], cwd=copia, capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)


class CambiosTest(Base):
    def test_nuevo_cambiado_y_borrado_salen_y_el_patch_se_aplica(self):
        self.repo()
        write(self.proyecto, "bin.dat", b"\x00\x01\x02\xff" * 50, "wb")
        write(self.proyecto, "dir con espacios/año.txt", "hola\n")
        copia = os.path.join(self.root, "copia")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        shutil.copytree(self.proyecto, copia, ignore=shutil.ignore_patterns(".git"))  # el estado inicial
        # «el agente»
        write(self.proyecto, "a.txt", "cambiado\n")  # cambiado
        os.unlink(os.path.join(self.proyecto, "b.txt"))  # borrado
        write(self.proyecto, "nuevo.txt", "nuevo\n")  # nuevo
        write(self.proyecto, "bin.dat", b"\xff\x00" * 80, "wb")  # binario cambiado
        write(self.proyecto, "dir con espacios/ñandú.txt", "nuevo\n")  # nombre raro
        res, patch = self.finish(snap)
        self.assertEqual(res.files_changed, 5)
        self.assertEqual(patch_files(patch), sorted(["a.txt", "b.txt", "bin.dat", "nuevo.txt", "dir con espacios/ñandú.txt"]))
        self.assertIn("b/a.txt", patch)
        self.assertIn("deleted file mode", patch)
        self.assertIn("new file mode", patch)
        self.assertIn("GIT binary patch", patch)
        self.assert_aplica(copia, res.patch_path)
        subprocess.run(["git", "apply", res.patch_path], cwd=copia, check=True)  # y deja la copia como el final
        for nombre in ("a.txt", "nuevo.txt", "bin.dat", "dir con espacios/ñandú.txt"):
            with open(os.path.join(copia, nombre), "rb") as f1, open(os.path.join(self.proyecto, nombre), "rb") as f2:
                self.assertEqual(f1.read(), f2.read(), nombre)
        self.assertFalse(os.path.exists(os.path.join(copia, "b.txt")))
        snap.cleanup()

    def test_los_cambios_sin_commitear_del_principio_no_salen(self):
        self.repo()
        write(self.proyecto, "a.txt", "sin commitear\n")  # modificado
        os.unlink(os.path.join(self.proyecto, "c.txt"))  # borrado
        write(self.proyecto, "sin-seguir.txt", "untracked\n")  # nuevo
        git(self.proyecto, "add", "a.txt")  # uno en el índice
        write(self.proyecto, "a.txt", "sin commitear y otra vez\n")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        write(self.proyecto, "b.txt", "solo esto\n")
        res, patch = self.finish(snap)
        self.assertEqual(res.files_changed, 1)
        self.assertEqual(patch_files(patch), ["b.txt"])
        snap.cleanup()

    def test_sin_cambios_el_patch_esta_vacio(self):
        self.repo()
        write(self.proyecto, "a.txt", "sin commitear\n")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        res, patch = self.finish(snap)
        self.assertEqual((res.files_changed, patch), (0, ""))
        self.assertEqual(res.tree0, res.tree1)
        snap.cleanup()

    def test_un_movimiento_cuenta_borrado_y_alta(self):
        self.repo()
        snap = snapshot.Snapshot.take_initial(self.ctx())
        os.rename(os.path.join(self.proyecto, "a.txt"), os.path.join(self.proyecto, "z.txt"))
        res, patch = self.finish(snap)
        self.assertEqual(res.files_changed, 2)
        self.assertEqual(patch_files(patch), ["a.txt", "z.txt"])
        snap.cleanup()

    def test_el_cambio_de_un_modo_sale(self):
        self.repo()
        snap = snapshot.Snapshot.take_initial(self.ctx())
        os.chmod(os.path.join(self.proyecto, "a.txt"), 0o755)
        res, patch = self.finish(snap)
        self.assertEqual(res.files_changed, 1)
        self.assertIn("new mode 100755", patch)
        snap.cleanup()


class ExclusionesTest(Base):
    def test_output_dentro_del_proyecto_no_sale(self):
        self.repo()
        out = os.path.join(self.proyecto, "resultados", "run-1")
        os.makedirs(out)
        write(out, "request.json", "{}")  # ya existe al empezar
        snap = snapshot.Snapshot.take_initial(self.ctx(output=out))
        write(out, "result.json", "{}")
        write(out, "native/claude-stream.jsonl", "{}")
        write(self.proyecto, "resultados/otro-run/x.txt", "esto sí\n")  # un hermano de la carpeta de resultados
        write(self.proyecto, "nuevo.txt", "n\n")
        res, patch = self.finish(snap, nombre="changes.patch.tmp")
        self.assertEqual(patch_files(patch), ["nuevo.txt", "resultados/otro-run/x.txt"])
        snap.cleanup()

    def test_output_dentro_con_caracteres_de_glob(self):
        self.repo()
        out = os.path.join(self.proyecto, "res[1]*")
        os.makedirs(out)
        snap = snapshot.Snapshot.take_initial(self.ctx(output=out))
        write(self.proyecto, "res1/x.txt", "esto sí\n")
        write(out, "result.json", "{}")
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), ["res1/x.txt"])
        snap.cleanup()

    def test_el_patch_escrito_en_el_output_interno_no_entra_en_el_siguiente(self):
        self.repo()
        out = os.path.join(self.proyecto, "res")
        os.makedirs(out)
        snap = snapshot.Snapshot.take_initial(self.ctx(output=out))
        write(self.proyecto, "nuevo.txt", "n\n")
        res = snap.finish()  # por defecto <output>/changes.patch
        self.assertEqual(res.patch_path, os.path.join(out, "changes.patch"))
        self.assertTrue(os.path.isfile(res.patch_path))
        snap.cleanup()

    def test_un_ignorado_por_gitignore_no_sale(self):
        self.repo()
        write(self.proyecto, ".gitignore", "node_modules/\n*.log\n")
        git(self.proyecto, "add", ".gitignore")
        git(self.proyecto, "commit", "-q", "-m", "ignore")
        write(self.proyecto, "node_modules/x/index.js", "1\n")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        write(self.proyecto, "node_modules/x/index.js", "2\n")
        write(self.proyecto, "node_modules/y/index.js", "2\n")
        write(self.proyecto, "debug.log", "log\n")
        write(self.proyecto, "src/app.log", "log\n")
        write(self.proyecto, "visible.txt", "v\n")
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), ["visible.txt"])
        snap.cleanup()

    def test_info_exclude_del_proyecto_se_respeta(self):
        self.repo()
        write(self.proyecto, ".git/info/exclude", "secreto.txt\n")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        write(self.proyecto, "secreto.txt", "s\n")
        write(self.proyecto, "visible.txt", "v\n")
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), ["visible.txt"])
        snap.cleanup()

    def test_el_gitignore_de_dentro_de_una_carpeta_se_respeta(self):
        self.repo()
        write(self.proyecto, "sub/.gitignore", "tmp/\n")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        write(self.proyecto, "sub/tmp/x", "1\n")
        write(self.proyecto, "sub/y", "1\n")
        res, patch = self.finish(snap)
        self.assertNotIn("sub/tmp/x", patch)
        self.assertIn("sub/y", patch)
        snap.cleanup()

    def test_la_carpeta_de_fotos_dentro_del_proyecto_no_entra(self):
        """Trabajando en el `$HOME` (o con el estado dentro del proyecto) la foto no se fotografía a sí misma."""
        self.repo()
        os.environ["XDG_STATE_HOME"] = os.path.join(self.proyecto, ".estado")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        write(self.proyecto, ".estado/agent-sandbox/otro/x", "1\n")
        write(self.proyecto, "nuevo.txt", "n\n")
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), [".estado/agent-sandbox/otro/x", "nuevo.txt"])  # lo suyo sí, la foto no
        snap.cleanup()
        self.assertEqual(self.carpetas_de_fotos(), [])


class GitInfoTest(Base):
    def test_rama_y_commit(self):
        self.repo()
        info = snapshot.git_info(self.proyecto)
        self.assertEqual(info.branch, "main")
        self.assertEqual(info.commit, git(self.proyecto, "rev-parse", "HEAD").strip())
        rama, commit = info  # también como tupla
        self.assertEqual(rama, "main")

    def test_head_separado_no_tiene_rama(self):
        self.repo()
        commit = git(self.proyecto, "rev-parse", "HEAD").strip()
        git(self.proyecto, "checkout", "-q", "--detach")
        self.assertEqual(snapshot.git_info(self.proyecto), (None, commit))
        snap = snapshot.Snapshot.take_initial(self.ctx())
        self.assertEqual((snap.git_branch, snap.git_commit), (None, commit))
        snap.cleanup()

    def test_sin_commits(self):
        git(self.proyecto, "init", "-q", "-b", "main")
        write(self.proyecto, "a.txt", "1\n")
        self.assertEqual(snapshot.git_info(self.proyecto), ("main", None))
        snap = snapshot.Snapshot.take_initial(self.ctx())
        write(self.proyecto, "b.txt", "1\n")
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), ["b.txt"])
        snap.cleanup()

    def test_sin_git(self):
        write(self.proyecto, "a.txt", "1\n")
        self.assertEqual(snapshot.git_info(self.proyecto), (None, None))
        self.assertFalse(snapshot.is_git(self.proyecto))

    def test_la_foto_guarda_la_rama_y_el_commit_del_principio(self):
        self.repo()
        antes = git(self.proyecto, "rev-parse", "HEAD").strip()
        snap = snapshot.Snapshot.take_initial(self.ctx())
        write(self.proyecto, "n.txt", "1\n")
        git(self.proyecto, "add", "-A")
        git(self.proyecto, "commit", "-q", "-m", "mientras tanto")
        self.assertEqual((snap.git_branch, snap.git_commit), ("main", antes))
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), ["n.txt"])  # lo comitado mientras tanto también sale
        snap.cleanup()


class WorktreeYSinGitTest(Base):
    def test_un_worktree(self):
        principal = os.path.join(self.root, "principal")
        os.makedirs(principal)
        self.repo(principal)
        write(principal, ".git/info/exclude", "excluido.txt\n")
        wt = os.path.join(self.root, "wt")
        git(principal, "worktree", "add", "-q", "-b", "rama", wt)
        write(wt, "a.txt", "sin commitear\n")
        antes = objetos(principal)
        snap = snapshot.Snapshot.take_initial(self.ctx(project=wt))
        self.assertTrue(snap.is_git)
        self.assertEqual(snap.git_branch, "rama")
        self.assertEqual(snap.git_commit, git(wt, "rev-parse", "HEAD").strip())
        with open(os.path.join(snap.dir, "objects", "info", "alternates")) as f:
            self.assertEqual(f.read().strip(), os.path.join(principal, ".git", "objects"))
        with open(os.path.join(snap.dir, "info", "exclude")) as f:  # el del repositorio principal
            self.assertIn("excluido.txt", f.read())
        write(wt, "b.txt", "agente\n")
        write(wt, "excluido.txt", "x\n")
        write(wt, "nuevo-con-contenido-nuevo.txt", "contenido que no está en ningún objeto\n")
        os.unlink(os.path.join(wt, "c.txt"))
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), ["b.txt", "c.txt", "nuevo-con-contenido-nuevo.txt"])
        self.assertEqual(res.files_changed, 3)
        snap.cleanup()
        self.assertEqual(objetos(principal), antes)

    def test_una_carpeta_sin_git(self):
        write(self.proyecto, "a.txt", "1\n")
        write(self.proyecto, "b.txt", "2\n")
        write(self.proyecto, ".gitignore", "*.tmp\n")
        write(self.proyecto, "x.tmp", "ignorado\n")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        self.assertFalse(snap.is_git)
        self.assertEqual((snap.git_branch, snap.git_commit), (None, None))
        self.assertFalse(os.path.exists(os.path.join(snap.dir, "objects", "info", "alternates")))
        copia = os.path.join(self.root, "copia")
        shutil.copytree(self.proyecto, copia)
        write(self.proyecto, "a.txt", "cambiado\n")
        os.unlink(os.path.join(self.proyecto, "b.txt"))
        write(self.proyecto, "c.txt", "nuevo\n")
        write(self.proyecto, "y.tmp", "ignorado\n")
        res, patch = self.finish(snap)
        self.assertEqual(patch_files(patch), ["a.txt", "b.txt", "c.txt"])
        self.assertEqual(res.files_changed, 3)
        self.assert_aplica(copia, res.patch_path)
        self.assertFalse(os.path.exists(os.path.join(self.proyecto, ".git")))  # no se ha creado nada
        snap.cleanup()


class SinTocarElGitTest(Base):
    def test_el_git_del_proyecto_no_recibe_ni_un_objeto(self):
        self.repo()
        write(self.proyecto, "a.txt", "sin commitear, contenido que git no ha visto nunca\n")
        write(self.proyecto, "sin-seguir.txt", "otro contenido nuevo\n")
        objs, contar = objetos(self.proyecto), git(self.proyecto, "count-objects", "-v")
        snap = snapshot.Snapshot.take_initial(self.ctx())
        self.assertEqual(objetos(self.proyecto), objs)
        write(self.proyecto, "nuevo.txt", "contenido nuevo del agente\n")
        write(self.proyecto, "a.txt", "otra vez distinto\n")
        os.unlink(os.path.join(self.proyecto, "b.txt"))
        res, patch = self.finish(snap)
        self.assertEqual(res.files_changed, 3)
        snap.cleanup()
        self.assertEqual(objetos(self.proyecto), objs)
        self.assertEqual(git(self.proyecto, "count-objects", "-v"), contar)
        # ni el índice ni nada más: el estado de git es el mismo
        self.assertEqual(git(self.proyecto, "status", "--porcelain").count("\n"), 4)
        self.assertEqual(git(self.proyecto, "fsck", "--no-dangling"), "")

    def test_las_variables_git_heredadas_no_cambian_de_repositorio(self):
        self.repo()
        otro = os.path.join(self.root, "otro")
        os.makedirs(otro)
        self.repo(otro)
        env = {"GIT_DIR": os.path.join(otro, ".git"), "GIT_WORK_TREE": otro, "GIT_INDEX_FILE": os.path.join(otro, "x-index"),
               "GIT_OBJECT_DIRECTORY": os.path.join(otro, ".git", "objects")}
        with unittest.mock.patch.dict(os.environ, env):
            snap = snapshot.Snapshot.take_initial(self.ctx())
            write(self.proyecto, "nuevo.txt", "n\n")
            res, patch = self.finish(snap)
            self.assertEqual(snapshot.git_info(self.proyecto).commit, git(self.proyecto, "rev-parse", "HEAD").strip())
        self.assertEqual(patch_files(patch), ["nuevo.txt"])
        self.assertFalse(os.path.exists(os.path.join(otro, "x-index")))
        snap.cleanup()


class CicloDeVidaTest(Base):
    def test_cleanup_borra_la_carpeta_y_se_puede_repetir(self):
        self.repo()
        snap = snapshot.Snapshot.take_initial(self.ctx())
        carpeta = snap.dir
        self.assertTrue(carpeta.startswith(os.path.join(self.state, "agent-sandbox", "snapshots")))
        self.assertTrue(os.path.isdir(carpeta))
        snap.cleanup()
        snap.cleanup()
        self.assertFalse(os.path.exists(carpeta))
        self.assertIsNone(snap.dir)
        self.assertEqual(self.carpetas_de_fotos(), [])
        with self.assertRaises(snapshot.SnapshotError):
            snap.finish()

    def test_como_gestor_de_contexto_borra_al_salir_aunque_falle(self):
        self.repo()
        with self.assertRaises(RuntimeError):
            with snapshot.Snapshot.take_initial(self.ctx()) as snap:
                self.assertEqual(len(self.carpetas_de_fotos()), 1)
                raise RuntimeError("boom")
        self.assertEqual(self.carpetas_de_fotos(), [])

    def test_dos_fotos_a_la_vez_no_se_pisan(self):
        self.repo()
        a = snapshot.Snapshot.take_initial(self.ctx())
        b = snapshot.Snapshot.take_initial(self.ctx())
        self.assertNotEqual(a.dir, b.dir)
        write(self.proyecto, "n.txt", "1\n")
        self.assertEqual(self.finish(a)[0].files_changed, 1)
        a.cleanup()
        self.assertEqual(self.finish(b)[0].files_changed, 1)
        b.cleanup()

    def test_si_falla_la_foto_inicial_no_queda_carpeta(self):
        self.repo()
        with unittest.mock.patch.object(snapshot.Snapshot, "_write_tree", side_effect=snapshot.SnapshotError("boom")):
            with self.assertRaises(snapshot.SnapshotError):
                snapshot.Snapshot.take_initial(self.ctx())
        self.assertEqual(self.carpetas_de_fotos(), [])

    def test_un_ctrl_c_durante_la_foto_no_deja_carpeta_y_sigue_subiendo(self):
        self.repo()
        with unittest.mock.patch.object(snapshot.Snapshot, "_write_tree", side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                snapshot.Snapshot.take_initial(self.ctx())
        self.assertEqual(self.carpetas_de_fotos(), [])

    def test_sin_git_en_el_path_es_una_snapshot_error(self):
        self.repo()
        with unittest.mock.patch.dict(os.environ, {"PATH": os.path.join(self.root, "vacio")}):
            with self.assertRaises(snapshot.SnapshotError) as cm:
                snapshot.Snapshot.take_initial(self.ctx())
            self.assertIn("git", str(cm.exception))
            self.assertEqual(snapshot.git_info(self.proyecto), (None, None))  # git_info nunca lanza
        self.assertEqual(self.carpetas_de_fotos(), [])

    def test_si_falla_la_final_no_queda_un_patch_a_medias(self):
        self.repo()
        snap = snapshot.Snapshot.take_initial(self.ctx())
        with unittest.mock.patch.object(snapshot.Snapshot, "_write_tree", side_effect=snapshot.SnapshotError("boom")):
            with self.assertRaises(snapshot.SnapshotError):
                snap.finish()
        self.assertEqual(os.listdir(self.out), [])
        # el patch también puede fallar a mitad de escribirse
        orig = snapshot._git

        def falla_el_diff(args, **kw):
            if args[:2] == ["diff", "--binary"]:
                kw["stdout"].write(b"a medias")
                raise snapshot.SnapshotError("boom")
            return orig(args, **kw)

        with unittest.mock.patch.object(snapshot, "_git", side_effect=falla_el_diff):
            with self.assertRaises(snapshot.SnapshotError):
                snap.finish()
        self.assertEqual(os.listdir(self.out), [])
        snap.finish()
        self.assertEqual(os.listdir(self.out), ["changes.patch"])
        snap.cleanup()

    def test_una_carpeta_de_destino_que_no_existe_es_snapshot_error(self):
        self.repo()
        snap = snapshot.Snapshot.take_initial(self.ctx())
        with self.assertRaises(snapshot.SnapshotError):
            snap.finish(os.path.join(self.root, "no-existe", "changes.patch"))
        snap.cleanup()

    def test_un_fichero_ilegible_es_snapshot_error_y_no_deja_carpeta(self):
        if os.geteuid() == 0:
            self.skipTest("root lee todo")
        self.repo()
        malo = write(self.proyecto, "malo.txt", "x\n")
        os.chmod(malo, 0)
        self.addCleanup(os.chmod, malo, 0o644)
        with self.assertRaises(snapshot.SnapshotError):
            snapshot.Snapshot.take_initial(self.ctx())
        self.assertEqual(self.carpetas_de_fotos(), [])


if __name__ == "__main__":
    unittest.main()
