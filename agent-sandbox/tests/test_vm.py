import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import prepare, sbx, template, vm

PLANTILLA = "docker.io/library/agent-sandbox"
DENY = (
    "10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8,169.254.0.0/16,100.64.0.0/10,"
    "fc00::/7,fe80::/10,::1/128,host.docker.internal,gateway.docker.internal,localhost"
)


class Base(unittest.TestCase):
    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template(PLANTILLA)  # la que construye `setup`
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.home = self.mkdir("home")
        self.kit = self.mkdir("kit")
        self.proyecto = self.mkdir("proyectos", "Mi Proyecto")
        self.out = os.path.join(self.root, "resultados", "r1")
        # Only the git identity of the test, never the one of whoever runs it.
        self.gitconfig = os.path.join(self.root, "gitconfig")
        environ = unittest.mock.patch.dict(
            os.environ, {"GIT_CONFIG_GLOBAL": self.gitconfig, "GIT_CONFIG_NOSYSTEM": "1"}
        )
        environ.start()
        self.addCleanup(environ.stop)
        for variable in ("GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_DIR", "GIT_CONFIG_COUNT"):
            os.environ.pop(variable, None)  # patch.dict puts them back
        self.identity("Ana", "ana@example.com")

    def identity(self, name=None, email=None):
        """Writes the host global git config with only what is given."""
        lines = ["[user]"]
        lines += ["\tname = %s" % name] if name else []
        lines += ["\temail = %s" % email] if email else []
        self.escribir(self.gitconfig, "\n".join(lines) + "\n")

    def execs(self):
        """Los `exec` de la creación sin el que quita los hooks de sbx (el de `RemoveSbxHooksTest`)."""
        return [c for c in self.fake.calls("exec") if c.exec["argv"] != vm.remove_sbx_hooks_argv()]

    def mkdir(self, *partes):
        ruta = os.path.join(self.root, *partes)
        os.makedirs(ruta, exist_ok=True)
        return ruta

    def escribir(self, ruta, contenido="x"):
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(contenido)
        return ruta

    def enlazar(self, ruta, destino):
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        os.symlink(destino, ruta)
        return ruta

    def ctx(self, project=None, output=None, git="ro"):
        return prepare.RunContext(
            output=output or self.out, project=project or self.proyecto, prompt=b"haz algo",
            prompt_source="argument", prompt_file=None, agent="claude", model=None, timeout_s=None,
            answerer=None, wait_s=None, requested_at="2026-12-12T14:40:35Z", git=git,
        )

    def vm(self, project=None, output=None, git="ro", **kw):
        kw.setdefault("home", self.home)
        kw.setdefault("kit", self.kit)
        return vm.Vm(self.ctx(project, output, git), **kw)

    def comandos(self):
        return self.fake.commands()

    def ws(self):
        """Los workspaces que se pasan a `sbx create` en la última llamada."""
        create = self.fake.last_call("create")
        i = create.rest.index("claude")
        return create.rest[i + 1:]


def git(cwd, *args):
    subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args], cwd=cwd, check=True,
        capture_output=True, stdin=subprocess.DEVNULL,
    )


class NombreTest(Base):
    def repo(self, carpeta, origin=None):
        """Un repositorio en `<root>/<carpeta>`, con ese `origin` si se da."""
        ruta = self.mkdir(carpeta)
        git(ruta, "init", "-q")
        if origin:
            git(ruta, "remote", "add", "origin", origin)
        return ruta

    def test_slug(self):
        casos = {
            "Mi Proyecto": "mi-proyecto",
            "--a__b..c--": "a-b-c",
            "Ñandú": "and",
            "ñññ": "",
            "web2.0": "web2-0",
        }
        for texto, esperado in casos.items():
            with self.subTest(texto=texto):
                self.assertEqual(vm.slug(texto), esperado)

    def test_repositorio_de_la_url(self):
        casos = {
            "https://github.com/ana/reservas-api.git": "reservas-api",
            "https://github.com/ana/reservas-api": "reservas-api",
            "https://github.com/ana/reservas-api.git/": "reservas-api",
            "https://ana:s3cret@github.com/ana/reservas-api.git": "reservas-api",
            "https://github.com/ana/reservas-api.git?token=s3cret": "reservas-api",
            "https://ana:s3cret@github.com": "",
            "https://ana:s3cret@github.com/": "",
            "ssh://git@host:2222/ana/reservas-api.git": "reservas-api",
            "git@github.com:ana/reservas-api.git": "reservas-api",
            "host:reservas-api.git": "reservas-api",
            "/srv/git/reservas-api.git": "reservas-api",
            "file:///srv/git/reservas-api.git": "reservas-api",
            "/srv/reservas-api/.git": "",
            "": "",
        }
        for url, esperado in casos.items():
            with self.subTest(url=url):
                self.assertEqual(vm.repo_from_url(url), esperado)

    def test_con_origin_lleva_el_repositorio_y_la_carpeta(self):
        for i, url in enumerate(("https://ana:s3cret@github.com/ana/Reservas_API.git", "git@github.com:ana/Reservas_API.git")):
            with self.subTest(url=url):
                ruta = self.repo("%d/develop" % i, url)
                self.assertRegex(vm.make_name(ruta), r"^agent-sandbox-reservas-api-develop-[0-9a-f]{6}$")

    def test_en_un_worktree(self):
        principal = self.repo("develop", "https://github.com/ana/reservas-api.git")
        git(principal, "commit", "-q", "--allow-empty", "-m", "uno")
        ruta = os.path.join(self.root, "issue_34_login")
        git(principal, "worktree", "add", "-q", "-b", "issue_34_login", ruta)
        self.assertEqual(vm.project_slug(ruta), "reservas-api-issue-34-login")

    def test_solo_la_carpeta(self):
        self.assertEqual(vm.project_slug(self.repo("sin origin")), "sin-origin")
        self.assertEqual(vm.project_slug(self.repo("Reservas API", "host:reservas-api.git")), "reservas-api")
        self.assertEqual(vm.project_slug(self.repo("vacio", "host:ñññ.git")), "vacio")
        self.assertEqual(vm.project_slug(self.mkdir("no es git")), "no-es-git")
        self.assertEqual(vm.project_slug(self.mkdir("ñññ")), "p")
        self.assertEqual(vm.project_slug(os.path.join(self.root, "no-existe")), "no-existe")

    def test_sin_git_en_el_path_solo_la_carpeta(self):
        ruta = self.repo("develop", "host:reservas-api.git")
        with unittest.mock.patch.dict(os.environ, {"PATH": self.mkdir("vacia")}):
            self.assertEqual(vm.project_slug(ruta), "develop")

    def test_solo_se_recorta_si_no_caben(self):
        casos = (
            # repositorio, carpeta, esperado
            ("r" * 30, "c" * 11, "r" * 30 + "-" + "c" * 11),  # 41 justos: enteros
            ("r" * 11, "c" * 30, "r" * 11 + "-" + "c" * 30),
            ("r" * 31, "c" * 11, "r" * 30 + "-" + "c" * 11),  # 42: se recorta uno
            ("r" * 50, "c" * 50, "r" * 20 + "-" + "c" * 21),  # los dos largos
            ("r" * 50, "main", "r" * 37 + "-main"),
            ("api", "c" * 50, "api-" + "c" * 38),
            # El corte cae en un guion: no queda al final, y lo que sobra es para la carpeta.
            ("r" * 19 + "-" + "r" * 20, "c" * 50, "r" * 19 + "-" + "c" * 22),
            ("r" * 20, "c" * 20 + "-" + "c" * 20, "r" * 20 + "-" + "c" * 20),
            (None, "c" * 42, "c" * 42),
            (None, "c" * 50, "c" * 42),
            (None, "c" * 41 + "-cc", "c" * 41),
        )
        for i, (repo, carpeta, esperado) in enumerate(casos):
            with self.subTest(repo=repo, carpeta=carpeta):
                ruta = self.repo("%d/%s" % (i, carpeta), repo and "https://github.com/ana/%s.git" % repo)
                self.assertEqual(vm.project_slug(ruta), esperado)
                n = vm.make_name(ruta)
                self.assertLessEqual(len(n), 63)
                self.assertNotIn("--", n)

    def test_nombre_con_seis_hex_aleatorios(self):
        a, b = vm.make_name("/x/Mi Proyecto"), vm.make_name("/x/Mi Proyecto")
        for n in (a, b):
            self.assertRegex(n, r"^agent-sandbox-mi-proyecto-[0-9a-f]{6}$")
        self.assertNotEqual(a, b)

    def test_nunca_pasa_de_63_ni_acaba_en_guion(self):
        n = vm.make_name("/x/" + "a-" * 40)
        self.assertLessEqual(len(n), 63)
        self.assertNotIn("--", n)
        self.assertFalse(n.endswith("-"))

    def test_el_nombre_esta_antes_de_crear(self):
        v = self.vm()
        self.assertRegex(v.name, r"^agent-sandbox-mi-proyecto-[0-9a-f]{6}$")
        self.assertEqual(self.comandos(), [])  # no ha tocado sbx


class ProyectoNormalTest(Base):
    def test_ordenes_exactas_de_crear_y_borrar(self):
        self.mkdir("proyectos", "Mi Proyecto", ".git")
        with self.vm() as v:
            self.assertEqual(
                self.comandos(),
                ["secret ls", "template ls", "create", "policy allow", "policy deny", "exec"],
            )
            self.assertEqual(
                self.fake.last_call("create").args,
                [
                    "create", "--name", v.name, "--skills", "off", "--pull", "never", "--no-progress",
                    "-t", "docker.io/library/agent-sandbox:latest", "claude",
                    self.proyecto, self.proyecto + "/.git:ro",
                ],
            )
            self.assertEqual(self.fake.last_call("policy allow").rest, ["network", "--sandbox", v.name, "**"])
            self.assertEqual(self.fake.last_call("policy deny").rest, ["network", "--sandbox", v.name, DENY])
            self.assertEqual(self.fake.sandbox_names(), [v.name])
            self.assertTrue(v.created)
        # Al salir: primero las reglas del sandbox, después el sandbox.
        self.assertEqual(
            self.comandos()[6:],
            ["policy ls"] + ["policy rm"] * 2 + ["rm"],
        )
        self.assertEqual(self.fake.last_call("rm").args, ["rm", "--force", v.name])
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])
        self.assertTrue(v.destroyed)

    def test_git_rw_mounts_git_writable(self):
        self.mkdir("proyectos", "Mi Proyecto", ".git")
        out = self.mkdir("proyectos", "Mi Proyecto", "out")
        with self.vm(output=out, git="rw"):
            dotgit = self.proyecto + "/.git"
            self.assertEqual(
                self.ws(),
                [self.proyecto, dotgit, dotgit + "/hooks:ro", dotgit + "/config:ro", out + ":ro"],
            )

    def test_git_rw_creates_missing_hooks_and_config_to_protect_them(self):
        dotgit = self.mkdir("proyectos", "Mi Proyecto", ".git")
        with self.vm(git="rw"):
            pass
        self.assertTrue(os.path.isdir(os.path.join(dotgit, "hooks")))
        self.assertTrue(os.path.isfile(os.path.join(dotgit, "config")))

    def test_git_ro_creates_nothing_in_git(self):
        dotgit = self.mkdir("proyectos", "Mi Proyecto", ".git")
        with self.vm():
            self.assertEqual(self.ws(), [self.proyecto, dotgit + ":ro"])
        self.assertEqual(os.listdir(dotgit), [])

    def test_git_rw_keeps_existing_hooks_and_config(self):
        hook = self.escribir(os.path.join(self.proyecto, ".git", "hooks", "pre-commit"), "hook")
        config = self.escribir(os.path.join(self.proyecto, ".git", "config"), "[core]\n")
        with self.vm(git="rw"):
            pass
        for path, content in ((hook, "hook"), (config, "[core]\n")):
            with open(path, encoding="utf-8") as f:
                self.assertEqual(f.read(), content)

    def test_git_rw_protects_submodules_and_anchors_the_folders_in_between(self):
        dotgit = self.proyecto + "/.git"
        self.escribir(dotgit + "/modules/libs/foo/HEAD")
        self.escribir(dotgit + "/modules/libs/foo/modules/bar/HEAD")
        self.escribir(dotgit + "/config.worktree", "")
        with self.vm(git="rw"):
            foo = dotgit + "/modules/libs/foo"
            bar = foo + "/modules/bar"
            self.assertEqual(
                self.ws(),
                [
                    self.proyecto, dotgit,
                    dotgit + "/hooks:ro", dotgit + "/config:ro", dotgit + "/config.worktree:ro",
                    dotgit + "/modules", dotgit + "/modules/libs",
                    foo, foo + "/hooks:ro", foo + "/config:ro",
                    foo + "/modules", bar, bar + "/hooks:ro", bar + "/config:ro",
                ],
            )

    def test_git_rw_warns_when_hooks_is_a_link(self):
        dotgit = self.mkdir("proyectos", "Mi Proyecto", ".git")
        self.enlazar(os.path.join(dotgit, "hooks"), self.mkdir("proyectos", "Mi Proyecto", "hooks"))
        with self.vm(git="rw") as v:
            self.assertEqual(len(v.warnings), 1)
            self.assertIn(dotgit + "/hooks es un enlace", v.warnings[0])

    def test_git_rw_without_git_mounts_nothing_else(self):
        with self.vm(git="rw"):
            self.assertEqual(self.ws(), [self.proyecto])

    def test_las_reglas_que_se_quitan_son_las_del_sandbox(self):
        self.fake.add_sandbox("otro")
        self.fake.add_rule("otro", "deny", "x.com")
        with self.vm() as v:
            pass
        quitadas = [c.rest for c in self.fake.calls("policy rm")]
        self.assertEqual(len(quitadas), 2)
        for rest in quitadas:
            self.assertEqual(rest[:4], ["network", "--force", "--sandbox", v.name])
        self.assertEqual(len(self.fake.rules()), 1)  # la de «otro» sigue

    def test_sin_git_no_hay_montaje_de_git(self):
        with self.vm():
            self.assertEqual(self.ws(), [self.proyecto])

    def test_sin_aviso_ni_nada_mas_si_todo_va_bien(self):
        with self.vm() as v:
            self.assertEqual(v.warnings, [])
            self.assertEqual(v.workspaces, [self.proyecto])

    def test_toda_orden_lleva_no_input(self):
        with self.vm():
            pass
        for c in self.fake.calls():
            self.assertTrue(c.no_input, c)

    def test_ruta_con_dos_puntos_es_error(self):
        proyecto = self.mkdir("a:b")
        with self.assertRaises(vm.VmError) as cm:
            self.vm(project=proyecto).create()
        self.assertIn("«:»", str(cm.exception))
        self.assertNotIn("create", self.comandos())


class WorktreeTest(Base):
    def setUp(self):
        super().setUp()
        if shutil.which("git") is None:
            self.skipTest("sin git")
        self.principal = self.mkdir("principal")
        git(self.principal, "init", "-q", ".")
        git(self.principal, "commit", "-q", "--allow-empty", "-m", "uno")
        self.wt = os.path.join(self.root, "principal-wt")
        git(self.principal, "worktree", "add", "-q", self.wt)

    def test_el_fichero_git_y_el_git_del_principal_van_ro(self):
        with self.vm(project=self.wt):
            self.assertEqual(
                self.ws(),
                [self.wt, self.wt + "/.git:ro", self.principal + "/.git:ro"],
            )

    def rw_workspaces(self, *, worktree_config=False):
        common = self.principal + "/.git"
        linked = common + "/worktrees/principal-wt"
        return [
            self.wt, self.wt + "/.git:ro", common, common + "/hooks:ro", common + "/config:ro",
            *([common + "/config.worktree:ro"] if worktree_config else []),
            common + "/worktrees", linked, linked + "/commondir:ro",
            *([linked + "/config.worktree:ro"] if worktree_config else []),
        ]

    def test_git_rw_protects_the_git_file_hooks_and_config(self):
        with self.vm(project=self.wt, git="rw"):
            self.assertEqual(self.ws(), self.rw_workspaces())

    def test_git_rw_with_worktree_config_protects_config_worktree(self):
        git(self.principal, "config", "extensions.worktreeConfig", "true")
        with self.vm(project=self.wt, git="rw"):
            self.assertEqual(self.ws(), self.rw_workspaces(worktree_config=True))

    def test_repositorio_normal_solo_su_git(self):
        with self.vm(project=self.principal):
            self.assertEqual(self.ws(), [self.principal, self.principal + "/.git:ro"])

    def test_sin_git_en_el_path_se_lee_el_fichero_git(self):
        vacio = self.mkdir("vacio")
        with unittest_patch_path(vacio):
            rutas = vm.git_paths(self.wt)
        self.assertEqual(rutas, [self.wt + "/.git", self.principal + "/.git"])

    def test_fichero_git_que_no_se_entiende_es_error(self):
        proyecto = self.mkdir("raro")
        self.escribir(os.path.join(proyecto, ".git"), "basura\n")
        with self.assertRaises(vm.VmError) as cm:
            vm.git_paths(proyecto)
        self.assertIn("repositorio principal", str(cm.exception))


class unittest_patch_path:
    """Sustituye el PATH (sin git) mientras dura el `with`."""

    def __init__(self, ruta):
        self.ruta = ruta

    def __enter__(self):
        self.antes = os.environ["PATH"]
        os.environ["PATH"] = self.ruta
        return self

    def __exit__(self, *exc):
        os.environ["PATH"] = self.antes


class OutputTest(Base):
    def test_output_fuera_del_proyecto_no_se_monta(self):
        with self.vm():
            self.assertEqual(self.ws(), [self.proyecto])

    def test_output_dentro_del_proyecto_va_ro(self):
        salida = self.mkdir("proyectos", "Mi Proyecto", "resultados", "r1")
        with self.vm(output=salida):
            self.assertEqual(self.ws(), [self.proyecto, salida + ":ro"])

    def test_output_dentro_va_despues_del_git(self):
        self.mkdir("proyectos", "Mi Proyecto", ".git")
        salida = self.mkdir("proyectos", "Mi Proyecto", "out")
        with self.vm(output=salida):
            self.assertEqual(self.ws(), [self.proyecto, self.proyecto + "/.git:ro", salida + ":ro"])


class SkillsTest(Base):
    def setUp(self):
        super().setUp()
        # Un kit con skills y agentes, y los enlaces de siempre.
        self.skill_a = self.mkdir("kit", "skills", "global", "a")
        self.skill_j = self.mkdir("kit", "skills", "java", "j")
        self.agente = self.escribir(os.path.join(self.kit, "agents", "global", "b.md"))
        self.otro = self.mkdir("otro", "c")

    def test_enlaces_del_kit_se_reducen_a_skills_y_agents(self):
        self.enlazar(os.path.join(self.home, ".claude", "skills", "a"), self.skill_a)
        self.enlazar(os.path.join(self.home, ".claude", "agents", "b.md"), self.agente)
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "j"), self.skill_j)
        with self.vm() as v:
            self.assertEqual(
                self.ws(),
                [
                    self.proyecto,
                    self.kit + "/agents:ro",
                    self.kit + "/skills:ro",
                    self.home + "/.claude/skills:/home/agent/.claude/skills:ro",
                    self.home + "/.claude/agents:/home/agent/.claude/agents:ro",
                ],
            )
            self.assertEqual(v.warnings, [])

    def test_destino_fuera_del_kit_va_tal_cual(self):
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "c"), self.otro)
        agente_suelto = self.escribir(os.path.join(self.root, "otro", "ag.md"))
        self.enlazar(os.path.join(self.proyecto, ".claude", "agents", "ag.md"), agente_suelto)
        with self.vm():
            self.assertEqual(self.ws(), [self.proyecto, agente_suelto + ":ro", self.otro + ":ro"])  # por orden de ruta

    def test_destino_dentro_del_proyecto_no_se_monta(self):
        interno = self.mkdir("proyectos", "Mi Proyecto", "skills-propios", "x")
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "x"), interno)
        with self.vm():
            self.assertEqual(self.ws(), [self.proyecto])

    def test_no_se_monta_dos_veces_ni_uno_dentro_de_otro(self):
        sub = self.mkdir("otro", "c", "sub")
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "c"), self.otro)
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "c2"), self.otro)  # el mismo
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "sub"), sub)  # dentro del anterior
        self.enlazar(os.path.join(self.home, ".claude", "skills", "c3"), self.otro)  # también el de home
        with self.vm():
            self.assertEqual(
                self.ws(),
                [self.proyecto, self.otro + ":ro", self.home + "/.claude/skills:/home/agent/.claude/skills:ro"],
            )

    def test_enlace_roto_se_salta_con_aviso(self):
        roto = self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "roto"), os.path.join(self.root, "no-existe"))
        with self.vm() as v:
            self.assertEqual(self.ws(), [self.proyecto])
            self.assertEqual(len(v.warnings), 1)
            self.assertIn(roto, v.warnings[0])

    def test_carpeta_de_skills_del_proyecto_que_es_un_enlace(self):
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills"), self.otro)
        self.mkdir("otro", "c", "dentro")
        with self.vm():
            self.assertEqual(self.ws(), [self.proyecto, self.otro + ":ro"])

    def test_entradas_que_no_son_enlaces_no_se_montan_aparte(self):
        self.mkdir("home", ".claude", "skills", "real")
        self.mkdir("proyectos", "Mi Proyecto", ".claude", "skills", "mio")
        with self.vm():
            self.assertEqual(
                self.ws(),
                [self.proyecto, self.home + "/.claude/skills:/home/agent/.claude/skills:ro"],
            )

    def test_agents_de_home_sin_skills(self):
        self.mkdir("home", ".claude", "agents")
        with self.vm():
            self.assertEqual(self.ws(), [self.proyecto, self.home + "/.claude/agents:/home/agent/.claude/agents:ro"])

    def test_el_proyecto_dentro_del_kit_no_se_reduce(self):
        # Montar <kit>/skills :ro por encima de un proyecto con escritura no vale: cada destino por su cuenta.
        proyecto = self.mkdir("kit", "skills", "global", "a")
        self.enlazar(os.path.join(proyecto, ".claude", "skills", "j"), self.skill_j)
        with self.vm(project=proyecto):
            self.assertEqual(self.ws(), [proyecto, self.skill_j + ":ro"])

    def test_destino_que_contiene_al_proyecto_se_salta_con_aviso(self):
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "todo"), self.root)
        with self.vm() as v:
            self.assertEqual(self.ws(), [self.proyecto])
            self.assertEqual(len(v.warnings), 1)
            self.assertIn("contiene al proyecto", v.warnings[0])

    def test_enlace_al_kit_resuelve_enlaces_de_varios_pasos(self):
        # home/.claude/skills/a -> otro-enlace -> kit/skills/global/a: se monta el destino final.
        medio = self.enlazar(os.path.join(self.root, "medio"), self.skill_a)
        self.enlazar(os.path.join(self.home, ".claude", "skills", "a"), medio)
        with self.vm():
            self.assertEqual(
                self.ws(),
                [self.proyecto, self.kit + "/skills:ro", self.home + "/.claude/skills:/home/agent/.claude/skills:ro"],
            )

    def test_la_orden_de_sbx_va_entera_con_todo(self):
        self.mkdir("proyectos", "Mi Proyecto", ".git")
        salida = self.mkdir("proyectos", "Mi Proyecto", "out")
        self.enlazar(os.path.join(self.home, ".claude", "skills", "a"), self.skill_a)
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "c"), self.otro)
        self.mkdir("home", ".claude", "agents")
        with self.vm(output=salida) as v:
            self.assertEqual(
                self.fake.last_call("create").args,
                [
                    "create", "--name", v.name, "--skills", "off", "--pull", "never", "--no-progress",
                    "-t", "docker.io/library/agent-sandbox:latest", "claude",
                    self.proyecto, self.proyecto + "/.git:ro", salida + ":ro",
                    self.kit + "/skills:ro", self.otro + ":ro",
                    self.home + "/.claude/skills:/home/agent/.claude/skills:ro",
                    self.home + "/.claude/agents:/home/agent/.claude/agents:ro",
                ],
            )


class NoUserConfigTest(Base):
    def setUp(self):
        super().setUp()
        # Everything of the person that must stay out of the VM.
        self.enlazar(os.path.join(self.home, ".claude", "skills", "a"), self.mkdir("kit", "skills", "global", "a"))
        self.escribir(os.path.join(self.home, ".claude", "agents", "b.md"))
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "hola\n")
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "c"), self.mkdir("otro", "c"))
        self.enlazar(os.path.join(self.proyecto, ".claude", "agents"), self.mkdir("otro", "agents"))
        self.temp = self.mkdir("temp")
        patch = unittest.mock.patch.object(tempfile, "tempdir", self.temp)
        patch.start()
        self.addCleanup(patch.stop)

    def vm_sin_config(self, skills=(), agent="claude"):
        ctx = self.ctx()
        ctx.user_config, ctx.skills, ctx.agent = False, list(skills), agent
        return vm.Vm(ctx, home=self.home, kit=self.kit)

    def composed(self):
        """The host folder mounted as ~/.claude/skills in the last `sbx create`."""
        create = self.fake.last_call("create")
        mounts = [w for w in create.rest if w.endswith(":/home/agent/.claude/skills:ro")]
        self.assertEqual(len(mounts), 1)
        return mounts[0].split(":")[0]

    def leer(self, *partes):
        with open(os.path.join(*partes), encoding="utf-8") as f:
            return f.read()

    def test_nothing_of_the_person_is_mounted_or_added(self):
        for agent in ("claude", "opencode"):
            with self.subTest(agent=agent):
                with self.vm_sin_config(agent=agent):
                    self.assertEqual(self.fake.last_call("create").rest[-2:], [agent, self.proyecto])
                    self.assertEqual(self.execs(), [])
        self.assertEqual(os.listdir(self.temp), [])

    def test_skills_are_copied_into_one_read_only_mount_and_removed(self):
        uno = os.path.dirname(self.escribir(os.path.join(self.root, "s1", "uno", "SKILL.md"), "1"))
        suelto = self.escribir(os.path.join(self.root, "fuera", "ref.md"), "ref")
        self.enlazar(os.path.join(uno, "ref.md"), suelto)
        self.enlazar(os.path.join(uno, "roto"), os.path.join(self.root, "nada"))
        self.enlazar(os.path.join(self.root, "s2", "dos"), os.path.dirname(
            self.escribir(os.path.join(self.root, "fuera", "dos", "SKILL.md"), "2")
        ))
        roto = self.enlazar(os.path.join(self.root, "s2", "roto"), os.path.join(self.root, "nada"))
        with self.vm_sin_config([os.path.join(self.root, "s1"), os.path.join(self.root, "s2")]) as v:
            composed = self.composed()
            self.assertEqual(self.ws(), [self.proyecto, composed + ":/home/agent/.claude/skills:ro"])
            self.assertEqual(os.path.dirname(composed), self.temp)
            self.assertEqual(os.stat(composed).st_mode & 0o777, 0o755)
            self.assertEqual(sorted(os.listdir(composed)), ["dos", "uno"])
            self.assertEqual(sorted(os.listdir(os.path.join(composed, "uno"))), ["SKILL.md", "ref.md"])
            for ruta, contenido in (("uno/SKILL.md", "1"), ("uno/ref.md", "ref"), ("dos/SKILL.md", "2")):
                self.assertFalse(os.path.islink(os.path.join(composed, ruta)))
                self.assertEqual(self.leer(composed, ruta), contenido)
            self.assertFalse(os.path.islink(os.path.join(composed, "dos")))
            self.assertEqual(len(v.warnings), 1)
            self.assertIn(roto, v.warnings[0])
        self.assertEqual(os.listdir(self.temp), [])
        self.assertEqual(self.leer(uno, "SKILL.md"), "1")  # the sources are untouched

    def test_a_read_only_skill_is_removed_too(self):
        solo = os.path.dirname(self.escribir(os.path.join(self.root, "s", "solo", "SKILL.md")))
        os.chmod(solo, 0o555)
        self.addCleanup(os.chmod, solo, 0o755)
        with self.vm_sin_config([os.path.dirname(solo)]):
            pass
        self.assertEqual(os.listdir(self.temp), [])

    def test_the_folder_is_removed_when_the_creation_fails(self):
        self.escribir(os.path.join(self.root, "s", "uno", "SKILL.md"))
        with unittest.mock.patch.object(sbx, "create", side_effect=sbx.SbxError("boom")):
            with self.assertRaises(sbx.SbxError):
                self.vm_sin_config([os.path.join(self.root, "s")]).create()
        self.assertEqual(os.listdir(self.temp), [])

    def test_a_copy_that_fails_is_a_vm_error_and_creates_nothing(self):
        self.mkdir("s")
        os.mkfifo(os.path.join(self.root, "s", "tubo"))
        with self.assertRaises(vm.VmError) as cm:
            self.vm_sin_config([os.path.join(self.root, "s")]).create()
        self.assertIn("--skills", str(cm.exception))
        self.assertNotIn("create", self.comandos())
        self.assertEqual(os.listdir(self.temp), [])


class MountTest(Base):
    def planned(self, mounts, project=None, git_mode="ro", user_config=True):
        ctx = self.ctx(project, git=git_mode)
        ctx.mounts, ctx.user_config = list(mounts), user_config
        return vm.plan_workspaces(ctx, home=self.home, kit=self.kit)

    def test_read_only_in_the_same_path_with_and_without_user_config(self):
        b, a = self.mkdir("b"), self.mkdir("a")
        home_skills = self.mkdir("home", ".claude", "skills")
        for user_config in (True, False):
            with self.subTest(user_config=user_config):
                ctx = self.ctx()
                ctx.mounts, ctx.user_config = [b, a], user_config
                with vm.Vm(ctx, home=self.home, kit=self.kit):
                    expected = [self.proyecto, a + ":ro", b + ":ro"]
                    if user_config:
                        expected.append(home_skills + ":/home/agent/.claude/skills:ro")
                    self.assertEqual(self.ws(), expected)

    def test_a_folder_inside_another_mount_is_not_repeated(self):
        outer, inner = self.mkdir("a"), self.mkdir("a", "b")
        workspaces, _ = self.planned([inner, outer])
        self.assertEqual(workspaces, [self.proyecto, outer + ":ro"])

    def test_inside_the_project_it_is_mounted_over_it(self):
        docs = self.mkdir("proyectos", "Mi Proyecto", "docs")
        workspaces, warnings = self.planned([docs])
        self.assertEqual((workspaces, warnings), ([self.proyecto, docs + ":ro"], []))

    def test_what_is_already_read_only_is_not_mounted_twice(self):
        dotgit = self.mkdir("proyectos", "Mi Proyecto", ".git")
        refs = self.mkdir("proyectos", "Mi Proyecto", ".git", "refs")
        out = self.mkdir("proyectos", "Mi Proyecto", "out")
        ctx = self.ctx(output=out)
        ctx.mounts = [dotgit, refs, out]
        workspaces, _ = vm.plan_workspaces(ctx, home=self.home, kit=self.kit)
        self.assertEqual(workspaces, [self.proyecto, dotgit + ":ro", out + ":ro"])

    def test_link_targets_inside_a_mount_are_not_mounted_apart(self):
        skill = self.mkdir("fuera", "skills", "a")
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "a"), skill)
        for folder in (skill, os.path.dirname(skill)):
            with self.subTest(folder=folder):
                workspaces, _ = self.planned([folder])
                self.assertEqual(workspaces, [self.proyecto, folder + ":ro"])

    def test_inside_a_link_target_it_is_already_there(self):
        skill = self.mkdir("fuera", "a")
        self.enlazar(os.path.join(self.proyecto, ".claude", "skills", "a"), skill)
        workspaces, _ = self.planned([self.mkdir("fuera", "a", "ref")])
        self.assertEqual(workspaces, [self.proyecto, skill + ":ro"])

    def test_git_rw_keeps_git_writable_and_says_so(self):
        dotgit = self.mkdir("proyectos", "Mi Proyecto", ".git")
        hooks = self.mkdir("proyectos", "Mi Proyecto", ".git", "hooks")
        workspaces, warnings = self.planned([dotgit, hooks], git_mode="rw")
        self.assertEqual(workspaces, [self.proyecto, dotgit, hooks + ":ro", dotgit + "/config:ro"])
        self.assertEqual(len(warnings), 1)
        self.assertIn(dotgit, warnings[0])

    def test_a_mount_goes_before_the_writable_git_it_holds(self):
        main = self.mkdir("main")
        git(main, "init", "-q")
        git(main, "commit", "-q", "--allow-empty", "-m", "uno")
        worktree = os.path.join(self.root, "wt")
        git(main, "worktree", "add", "-q", worktree)
        workspaces, _ = self.planned([main], project=worktree, git_mode="rw")
        self.assertEqual(workspaces[0], worktree)
        self.assertLess(workspaces.index(main + ":ro"), workspaces.index(main + "/.git"))


class ComprobacionesTest(Base):
    def test_secreto_github_es_error_y_no_crea_nada(self):
        self.fake.set_secrets(["anthropic", "github"])
        with self.assertRaises(vm.VmError) as cm:
            with self.vm():
                self.fail("no debería entrar")
        texto = str(cm.exception)
        self.assertIn("sbx secret rm github --force", texto)
        self.assertIn("GitHub", texto)
        self.assertIsInstance(cm.exception, sbx.SbxError)  # acaba en infra_error como los de sbx.py
        self.assertEqual(self.comandos(), ["secret ls"])  # ni plantilla, ni create, ni rm
        self.assertEqual(self.fake.sandbox_names(), [])

    def test_sin_secreto_github_sigue(self):
        self.fake.set_secrets(["anthropic", "openai"])
        with self.vm():
            self.assertIn("create", self.comandos())

    def test_falta_la_plantilla_dice_que_se_lance_setup(self):
        self.fake.stop()
        self.fake = fakesbx.FakeSbx(self)  # un sbx nuevo, sin la plantilla de este test
        with self.assertRaises(vm.VmError) as cm:
            self.vm().create()
        self.assertIn("setup", str(cm.exception))
        self.assertIn(template.REF, str(cm.exception))
        self.assertEqual(self.comandos(), ["secret ls", "template ls"])

    def test_un_fallo_de_sbx_en_las_comprobaciones_se_propaga_como_sbx_error(self):
        self.fake.respond("secret ls", code=1, stderr="error: boom")
        with self.assertRaises(sbx.SbxError):
            self.vm().create()
        self.assertEqual(self.comandos(), ["secret ls"])


class RemoveSbxHooksTest(Base):
    """sbx deja en la VM un `~/.claude/settings.json` con hooks que no existen: se quitan al crearla."""

    def hooks(self):
        return [c for c in self.fake.calls("exec") if c.exec["argv"] == vm.remove_sbx_hooks_argv()]

    def test_se_lanza_tras_la_red_con_python_sin_shell(self):
        for agent in ("claude", "opencode"):
            with self.subTest(agent=agent):
                antes = len(self.fake.calls())
                ctx = self.ctx()
                ctx.agent = agent
                with vm.Vm(ctx, home=self.home, kit=self.kit) as v:
                    comandos = [c.command for c in self.fake.calls()[antes:]]
                    self.assertEqual(comandos[-2:], ["policy deny", "exec"])
                    e = self.fake.calls("exec")[-1]
                    self.assertEqual(e.exec["sandbox"], v.name)
                    self.assertFalse(e.exec["interactive"])
                    self.assertIsNone(e.exec["user"])
                    self.assertIsNone(e.exec["workdir"])
                    argv = e.exec["argv"]
                    self.assertEqual(argv[:2], ["python3", "-c"])
                    self.assertEqual(argv[3:], ["/home/agent/.claude/settings.json", "hooks", "statusLine"])

    def test_viene_antes_de_la_identidad_de_git_y_del_claude_md(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "hola\n")
        with self.vm(git="rw"):
            argvs = [c.exec["argv"] for c in self.fake.calls("exec")]
            self.assertEqual(argvs[0], vm.remove_sbx_hooks_argv())
            self.assertEqual([a[0] for a in argvs], ["python3", "git", "git", "sh"])

    def test_con_no_user_config_tambien_se_quitan(self):
        ctx = self.ctx()
        ctx.user_config = False
        with vm.Vm(ctx, home=self.home, kit=self.kit):
            self.assertEqual(len(self.hooks()), 1)

    def run_script(self, contenido):
        """Ejecuta el `python3 -c` de verdad sobre un fichero de prueba y devuelve su texto (o `None`)."""
        argv = vm.remove_sbx_hooks_argv()
        ruta = os.path.join(self.root, "settings.json")
        if contenido is not None:
            self.escribir(ruta, contenido)
        subprocess.run([sys.executable, "-c", argv[2], ruta, *argv[4:]], check=True)
        if not os.path.exists(ruta):
            return None
        with open(ruta, encoding="utf-8") as f:
            return f.read()

    def test_el_script_quita_solo_hooks_y_status_line(self):
        original = {
            "hooks": {"Stop": []}, "statusLine": {"command": "x"}, "permissions": {"defaultMode": "bypassPermissions"},
            "bypassPermissionsModeAccepted": True, "themeId": "dark",
        }
        resultado = json.loads(self.run_script(json.dumps(original)))
        self.assertEqual(
            resultado, {k: v for k, v in original.items() if k not in ("hooks", "statusLine")}
        )

    def test_el_script_sin_esas_claves_deja_los_datos(self):
        self.assertEqual(json.loads(self.run_script('{"themeId": "dark"}')), {"themeId": "dark"})

    def test_el_script_con_el_fichero_ausente_no_hace_nada(self):
        self.assertIsNone(self.run_script(None))

    def test_si_falla_se_borra_la_vm_y_es_una_sbx_error(self):
        self.fake.exec_script(match="python3", code=1, stderr=["boom"])
        with self.assertRaises(sbx.SbxError):
            self.vm().create()
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])


class ClaudeMdTest(Base):
    def test_sin_claude_md_no_se_hace_exec(self):
        with self.vm():
            self.assertEqual(self.execs(), [])

    def test_se_anade_al_final_del_de_la_vm(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "Habla siempre en español.\nSin emojis.\n")
        with self.vm() as v:
            ejecuciones = self.execs()
            self.assertEqual(len(ejecuciones), 1)
            e = ejecuciones[0]
            self.assertEqual(e.exec["sandbox"], v.name)
            self.assertTrue(e.exec["interactive"])
            self.assertEqual(e.exec["argv"], ["sh", "-c", "cat >> /home/agent/.claude/CLAUDE.md"])
            lineas = e.stdin_lines
            self.assertEqual(lineas[0], "")  # una línea en blanco antes
            self.assertRegex(lineas[1], r"^<!--.*~/\.claude/CLAUDE\.md.*-->$")  # de dónde viene
            self.assertEqual(lineas[2:4], ["Habla siempre en español.", "Sin emojis."])
            # Se hace después de la red y antes de dar la VM por buena.
            self.assertEqual(self.comandos()[-2:], ["exec", "exec"])
            self.assertEqual(self.fake.calls("exec")[-1].exec["argv"][0], "sh")

    def test_sin_salto_de_linea_final_se_pone(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "una línea")
        add = vm.claude_md_addition(self.home)
        self.assertTrue(add.endswith(b"una l\xc3\xadnea\n"))
        self.assertTrue(add.startswith(b"\n<!--"))

    def test_fichero_vacio_no_se_anade(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "  \n")
        self.assertIsNone(vm.claude_md_addition(self.home))
        with self.vm():
            self.assertEqual(self.execs(), [])

    def test_si_falla_el_exec_se_borra_la_vm(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "hola\n")
        self.fake.exec_script(match="cat >>", code=1, stderr=["boom"])
        with self.assertRaises(sbx.SbxError):
            self.vm().create()
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])


class GitIdentityTest(Base):
    def configured(self):
        """The argv of every `git config --global` run inside the VM."""
        return [c.exec["argv"] for c in self.execs() if c.exec["argv"][:3] == ["git", "config", "--global"]]

    def expected(self, name, email):
        pairs = (("user.name", name), ("user.email", email))
        return [["git", "config", "--global", key, value] for key, value in pairs if value is not None]

    def test_git_rw_configures_the_host_identity_before_the_claude_md(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "hola\n")
        with self.vm(git="rw") as v:
            self.assertEqual(self.configured(), self.expected("Ana", "ana@example.com"))
            self.assertEqual(self.comandos()[-5:], ["policy deny", "exec", "exec", "exec", "exec"])
            self.assertEqual(self.fake.calls("exec")[-1].exec["argv"][0], "sh")
            self.assertEqual(v.warnings, [])

    def test_git_ro_configures_nothing(self):
        os.environ["GIT_AUTHOR_NAME"] = "Env"
        with self.vm() as v:
            self.assertEqual(self.execs(), [])
            self.assertEqual(v.warnings, [])

    def test_the_environment_wins_over_git_config(self):
        os.environ.update(GIT_AUTHOR_NAME="Env", GIT_AUTHOR_EMAIL="env@example.com")
        with self.vm(git="rw"):
            self.assertEqual(self.configured(), self.expected("Env", "env@example.com"))

    def test_each_value_falls_back_on_its_own_and_an_empty_variable_does_not_count(self):
        os.environ.update(GIT_AUTHOR_NAME="", GIT_AUTHOR_EMAIL="env@example.com")
        with self.vm(git="rw"):
            self.assertEqual(self.configured(), self.expected("Ana", "env@example.com"))

    def test_the_config_of_the_project_wins_over_the_global_one(self):
        if shutil.which("git") is None:
            self.skipTest("sin git")
        git(self.proyecto, "init", "-q", ".")
        git(self.proyecto, "config", "user.name", "Del proyecto")
        with self.vm(git="rw"):
            self.assertEqual(self.configured(), self.expected("Del proyecto", "ana@example.com"))

    def test_any_character_arrives_as_it_is(self):
        name = "-x O'Brien \"Ñ\" $(reboot) `id`; & | \\ *"
        os.environ.update(GIT_AUTHOR_NAME=name, GIT_AUTHOR_EMAIL="a b@$HOME")
        with self.vm(git="rw"):
            self.assertEqual(self.configured(), self.expected(name, "a b@$HOME"))

    def test_a_missing_value_is_not_configured_and_warns(self):
        cases = (
            (("Ana", None), "user.email de git"),
            ((None, "ana@example.com"), "user.name de git"),
            ((None, None), "user.name ni user.email de git"),
        )
        for (name, email), text in cases:
            with self.subTest(name=name, email=email):
                self.identity(name, email)
                before = len(self.configured())
                with self.vm(git="rw") as v:
                    self.assertEqual(self.configured()[before:], self.expected(name, email))
                    self.assertEqual(len(v.warnings), 1)
                    self.assertIn(text, v.warnings[0])

    def test_a_git_config_that_fails_in_the_vm_removes_it(self):
        self.fake.exec_script(match="git config --global", code=1, stderr=["boom"])
        with self.assertRaises(sbx.SbxError):
            self.vm(git="rw").create()
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])


class BorradoTest(Base):
    def test_se_borra_aunque_el_with_falle(self):
        with self.assertRaises(RuntimeError):
            with self.vm() as v:
                raise RuntimeError("boom")
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])
        self.assertTrue(v.destroyed)
        self.assertIsNone(v.destroy_error)

    def test_se_borra_con_ctrl_c(self):
        with self.assertRaises(KeyboardInterrupt):
            with self.vm():
                raise KeyboardInterrupt()
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])

    def test_ctrl_c_durante_la_creacion_borra_lo_que_haya(self):
        v = self.vm()
        original = sbx.policy_deny

        def interrumpe(*a, **k):
            raise KeyboardInterrupt()

        sbx.policy_deny = interrumpe
        try:
            with self.assertRaises(KeyboardInterrupt):
                v.create()
        finally:
            sbx.policy_deny = original
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])
        self.assertFalse(v.created)
        self.assertTrue(v.destroyed)

    def test_fallo_de_la_red_borra_el_sandbox_y_lo_dice(self):
        self.fake.respond("policy deny", code=1, stderr="error: boom")
        with self.assertRaises(sbx.SbxError) as cm:
            self.vm().create()
        self.assertIn("boom", str(cm.exception))
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])  # también la regla `allow **` que sí se puso
        self.assertEqual(self.comandos()[-3:], ["policy ls", "policy rm", "rm"])

    def test_fallo_del_create_no_deja_nada(self):
        self.fake.respond("create", code=1, stderr="error: no hay sitio")
        with self.assertRaises(sbx.SbxError) as cm:
            self.vm().create()
        self.assertIn("no hay sitio", str(cm.exception))
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.comandos().count("rm"), 1)  # un rm por si acaso (no existe: no pasa nada)

    def test_destroy_es_idempotente(self):
        v = self.vm().create()
        v.destroy()
        v.destroy()
        v.destroy()
        self.assertEqual(self.comandos().count("rm"), 1)
        self.assertEqual(self.comandos().count("policy ls"), 1)

    def test_destroy_sin_haber_creado_no_toca_sbx(self):
        v = self.vm()
        v.destroy()
        self.assertEqual(self.comandos(), [])

    def test_with_que_no_entra_por_comprobacion_previa_no_borra(self):
        self.fake.set_secrets(["github"])
        with self.assertRaises(vm.VmError):
            with self.vm():
                pass
        self.assertNotIn("rm", self.comandos())

    def test_destroy_que_falla_se_puede_repetir(self):
        v = self.vm().create()
        self.fake.respond_seq("rm", [{"code": 1, "stderr": "error: boom"}, {}])
        with self.assertRaises(vm.VmError) as cm:
            v.destroy()
        self.assertIn("boom", str(cm.exception))
        self.assertFalse(v.destroyed)
        self.assertEqual(self.fake.sandbox_names(), [v.name])
        v.destroy()
        self.assertTrue(v.destroyed)
        self.assertEqual(self.fake.sandbox_names(), [])

    def test_si_las_reglas_fallan_se_intenta_el_rm_igualmente(self):
        v = self.vm().create()
        self.fake.respond("policy ls", code=1, stderr="error: boom")
        with self.assertRaises(vm.VmError) as cm:
            v.destroy()
        self.assertIn("boom", str(cm.exception))
        self.assertEqual(self.fake.sandbox_names(), [])  # el rm se hizo
        self.assertFalse(v.destroyed)  # pero queda pendiente quitar las reglas: se puede repetir

    def test_destroy_sin_reglas_va_directo_al_rm(self):
        v = self.vm().create()
        n = len(self.comandos())
        v.destroy(clear_rules=False)
        self.assertEqual(self.comandos()[n:], ["rm"])
        self.assertTrue(v.destroyed)

    def test_un_fallo_de_borrado_sin_otra_excepcion_se_propaga(self):
        with self.assertRaises(vm.VmError):
            with self.vm():
                self.fake.respond("rm", code=1, stderr="error: boom")

    def test_un_fallo_de_borrado_no_tapa_la_excepcion_del_with(self):
        with self.assertRaises(RuntimeError):
            with self.vm() as v:
                self.fake.respond("rm", code=1, stderr="error: boom")
                raise RuntimeError("la de verdad")
        self.assertIsInstance(v.destroy_error, vm.VmError)
        self.assertIn("boom", str(v.destroy_error))

    def test_create_es_idempotente(self):
        v = self.vm()
        v.create()
        v.create()
        self.assertEqual(self.comandos().count("create"), 1)
        v.destroy()
        with self.assertRaises(vm.VmError):
            v.create()


class AuxiliaresTest(Base):
    def test_la_raiz_del_kit(self):
        self.assertEqual(vm._kit_dir(), os.path.dirname(os.path.realpath(_path.RAIZ)))

    def test_without_gh_token(self):
        self.assertEqual(vm.without_gh_token(["claude", "-p"]), ["env", "-u", "GH_TOKEN", "claude", "-p"])

    def test_agent_argv_dice_que_esta_en_el_sandbox(self):
        self.assertEqual(vm.agent_argv(["claude", "-p"]),
                         ["env", "-u", "GH_TOKEN", "AGENT_KIT_SITIO=sandbox", "claude", "-p"])

    def test_la_lista_de_redes_denegadas(self):
        self.assertEqual(",".join(vm.DENIED_NETWORKS), DENY)

    def test_el_nombre_cumple_el_contrato_con_otros_proyectos(self):
        for carpeta in ("kit", "UPPER_case", "a.b.c", "ñ"):
            n = vm.make_name("/x/" + carpeta)
            self.assertRegex(n, r"^agent-sandbox-[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{6}$")


if __name__ == "__main__":
    unittest.main()
