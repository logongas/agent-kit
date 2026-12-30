"""Lo que se le pregunta al git del proyecto (project_git.py), con repositorios de juguete y el git real del host.

`git_commits` se prueba con `--git rw`, en `test_artifacts.py`.
"""

import os
import shutil
import subprocess
import tempfile
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)

from agent_sandbox import project_git

HAY_GIT = shutil.which("git") is not None


def git(cwd, *args):
    """Una orden de git del test (con una identidad fija) y su salida."""
    env = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t")
    return subprocess.run(["git", *args], cwd=cwd, env=env, capture_output=True, text=True, check=True).stdout.strip()


@unittest.skipUnless(HAY_GIT, "hace falta git")
class GitInfoTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = os.path.realpath(tmp.name)
        patch = unittest.mock.patch.dict(os.environ, {"HOME": self.root, "GIT_CONFIG_NOSYSTEM": "1"})
        patch.start()
        self.addCleanup(patch.stop)
        self.proyecto = os.path.join(self.root, "proyecto")
        os.makedirs(self.proyecto)

    def repo(self, project=None):
        """Un repositorio con un commit; devuelve su hash."""
        project = project or self.proyecto
        git(project, "init", "-q", "-b", "main")
        git(project, "commit", "-q", "--allow-empty", "-m", "inicial en %s" % project)
        return git(project, "rev-parse", "HEAD")

    def test_rama_y_commit(self):
        commit = self.repo()
        info = project_git.git_info(self.proyecto)
        self.assertEqual((info.branch, info.commit), ("main", commit))

    def test_un_worktree(self):
        commit = self.repo()
        wt = os.path.join(self.root, "wt")
        git(self.proyecto, "worktree", "add", "-q", "-b", "rama", wt)
        self.assertEqual(project_git.git_info(wt), ("rama", commit))

    def test_head_separado_no_tiene_rama(self):
        commit = self.repo()
        git(self.proyecto, "checkout", "-q", "--detach")
        self.assertEqual(project_git.git_info(self.proyecto), (None, commit))

    def test_sin_commits(self):
        git(self.proyecto, "init", "-q", "-b", "main")
        self.assertEqual(project_git.git_info(self.proyecto), ("main", None))

    def test_una_carpeta_sin_git(self):
        self.assertEqual(project_git.git_info(self.proyecto), (None, None))
        self.assertIsNone(project_git.git_commits(self.proyecto, "a", "b"))

    def test_sin_git_en_el_path(self):
        self.repo()
        with unittest.mock.patch.dict(os.environ, {"PATH": os.path.join(self.root, "vacio")}):
            self.assertEqual(project_git.git_info(self.proyecto), (None, None))

    def test_las_variables_git_heredadas_no_cambian_de_repositorio(self):
        commit = self.repo()
        otro = os.path.join(self.root, "otro")
        os.makedirs(otro)
        self.assertNotEqual(self.repo(otro), commit)
        env = {"GIT_DIR": os.path.join(otro, ".git"), "GIT_WORK_TREE": otro}
        with unittest.mock.patch.dict(os.environ, env):
            self.assertEqual(project_git.git_info(self.proyecto).commit, commit)


if __name__ == "__main__":
    unittest.main()
