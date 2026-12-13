import os
import re
import shutil
import subprocess
import tempfile
import unittest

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

    def ctx(self, project=None, output=None):
        return prepare.RunContext(
            output=output or self.out, project=project or self.proyecto, prompt=b"haz algo",
            prompt_source="argument", prompt_file=None, agent="claude", model=None, timeout_s=None,
            answerer=None, wait_s=None, requested_at="2026-12-12T14:40:35Z",
        )

    def vm(self, project=None, output=None, **kw):
        kw.setdefault("home", self.home)
        kw.setdefault("kit", self.kit)
        return vm.Vm(self.ctx(project, output), **kw)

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
    def test_slug(self):
        casos = {
            "/x/Mi Proyecto": "mi-proyecto",
            "/x/--a__b..c--": "a-b-c",
            "/x/Ñandú": "and",
            "/x/ñññ": "p",
            "/x/proyecto-con-un-nombre-muy-muy-largo-de-verdad": "proyecto-con-un-nombre-muy-muy",
            "/x/aaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbb": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaa",  # recorte sin «-» final
            "/x/web2.0": "web2-0",
        }
        for ruta, esperado in casos.items():
            with self.subTest(ruta=ruta):
                self.assertEqual(vm.slug(ruta), esperado)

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
                ["secret ls", "template ls", "create", "policy allow", "policy deny"],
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
            self.comandos()[5:],
            ["policy ls"] + ["policy rm"] * 2 + ["rm"],
        )
        self.assertEqual(self.fake.last_call("rm").args, ["rm", "--force", v.name])
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(self.fake.rules(), [])
        self.assertTrue(v.destroyed)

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

    def test_repositorio_normal_solo_su_git(self):
        with self.vm(project=self.principal):
            self.assertEqual(self.ws(), [self.principal, self.principal + "/.git:ro"])

    def test_sin_git_en_el_path_se_lee_el_fichero_git(self):
        vacio = self.mkdir("vacio")
        with unittest_patch_path(vacio):
            rutas = vm.git_readonly_paths(self.wt)
        self.assertEqual(rutas, [self.wt + "/.git", self.principal + "/.git"])

    def test_fichero_git_que_no_se_entiende_es_error(self):
        proyecto = self.mkdir("raro")
        self.escribir(os.path.join(proyecto, ".git"), "basura\n")
        with self.assertRaises(vm.VmError) as cm:
            vm.git_readonly_paths(proyecto)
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


class ClaudeMdTest(Base):
    def test_sin_claude_md_no_se_hace_exec(self):
        with self.vm():
            self.assertEqual(self.fake.calls("exec"), [])

    def test_se_anade_al_final_del_de_la_vm(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "Habla siempre en español.\nSin emojis.\n")
        with self.vm() as v:
            ejecuciones = self.fake.calls("exec")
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
            self.assertEqual(self.comandos()[-2:], ["policy deny", "exec"])

    def test_sin_salto_de_linea_final_se_pone(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "una línea")
        add = vm.claude_md_addition(self.home)
        self.assertTrue(add.endswith(b"una l\xc3\xadnea\n"))
        self.assertTrue(add.startswith(b"\n<!--"))

    def test_fichero_vacio_no_se_anade(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "  \n")
        self.assertIsNone(vm.claude_md_addition(self.home))
        with self.vm():
            self.assertEqual(self.fake.calls("exec"), [])

    def test_si_falla_el_exec_se_borra_la_vm(self):
        self.escribir(os.path.join(self.home, ".claude", "CLAUDE.md"), "hola\n")
        self.fake.exec_script(match="cat >>", code=1, stderr=["boom"])
        with self.assertRaises(sbx.SbxError):
            self.vm().create()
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

    def test_la_lista_de_redes_denegadas(self):
        self.assertEqual(",".join(vm.DENIED_NETWORKS), DENY)

    def test_el_nombre_cumple_el_contrato_con_otros_proyectos(self):
        for carpeta in ("kit", "UPPER_case", "a.b.c", "ñ"):
            n = vm.make_name("/x/" + carpeta)
            self.assertRegex(n, r"^agent-sandbox-[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{6}$")


if __name__ == "__main__":
    unittest.main()
