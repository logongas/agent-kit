"""Shared base of the git-manager tests: real git, no network.

Every test gets a temporary folder with a bare "origin" (`origin.git`) and a clone (`app`) on the base
branch, and an environment that does not depend on the git configuration of the person.
"""

import json
import os
import shutil
import subprocess
import tempfile
import unittest

TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
COMMAND = os.path.join(os.path.dirname(TESTS_DIR), "git-manager.sh")
DRIVER = os.path.join(TESTS_DIR, "driver.sh")


class Result:
    def __init__(self, proc):
        self.code = proc.returncode
        self.out = proc.stdout
        self.err = proc.stderr

    def json(self):
        return json.loads(self.out)

    def __repr__(self):
        return "Result(code=%r, out=%r, err=%r)" % (self.code, self.out, self.err)


class RepoTest(unittest.TestCase):
    BASE = "develop"

    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp(prefix="git-manager-test-"))
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        home = os.path.join(self.tmp, "home")
        os.mkdir(home)
        gitconfig = os.path.join(home, ".gitconfig")
        self.write(gitconfig, "[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n")
        self.env = {
            name: value
            for name, value in os.environ.items()
            if not name.startswith(("GIT_", "GMC_")) and not name.lower().endswith("_proxy")
        }
        self.env.update(
            HOME=home,
            XDG_CONFIG_HOME=os.path.join(home, ".config"),
            GIT_CONFIG_GLOBAL=gitconfig,
            GIT_CONFIG_NOSYSTEM="1",
            GIT_CEILING_DIRECTORIES=self.tmp,
        )
        self.origin = os.path.join(self.tmp, "origin.git")
        self.repo = os.path.join(self.tmp, "app")
        self.git("init", "-q", "--bare", "-b", self.BASE, self.origin, cwd=self.tmp)
        self.git("clone", "-q", self.origin, self.repo, cwd=self.tmp)
        self.git("switch", "-q", "-c", self.BASE)
        self.commit("README.md", "app\n", "init")
        self.git("push", "-q", "-u", "origin", self.BASE)

    # -- files and git ----------------------------------------------------

    def write(self, path, text):
        path = os.path.join(getattr(self, "repo", self.tmp), path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", newline="") as file:
            file.write(text)
        return path

    def git(self, *args, cwd=None):
        """Runs git (by default in the clone), fails the test if it fails and returns its stdout."""
        proc = subprocess.run(
            ["git", *args], cwd=cwd or self.repo, env=self.env, capture_output=True, text=True, timeout=60
        )
        self.assertEqual(proc.returncode, 0, "git %s: %s" % (" ".join(args), proc.stderr))
        return proc.stdout.rstrip("\n")

    def commit(self, path, text, message, cwd=None):
        """Writes a file, commits it and returns the SHA."""
        cwd = cwd or self.repo
        self.write(os.path.join(cwd, path), text)
        self.git("add", "--", path, cwd=cwd)
        self.git("commit", "-q", "-m", message, cwd=cwd)
        return self.git("rev-parse", "HEAD", cwd=cwd)

    def add_worktree(self, branch, folder=None):
        """A worktree next to the clone, on a new branch from the base; returns its path."""
        path = os.path.join(self.tmp, folder or "app-wt-" + branch)
        self.git("worktree", "add", "-q", "-b", branch, path, self.BASE)
        return path

    # -- the command ------------------------------------------------------

    def run_script(self, script, *args, cwd=None, env=None):
        full = dict(self.env)
        full.update(env or {})
        proc = subprocess.run(
            [script, *args], cwd=cwd or self.repo, env=full, capture_output=True, text=True, timeout=60
        )
        return Result(proc)

    def gm(self, *args, **kwargs):
        """git-manager.sh ARGS."""
        return self.run_script(COMMAND, *args, **kwargs)

    def driver(self, *args, **kwargs):
        """driver.sh ARGS: one function of lib/common.sh per run."""
        return self.run_script(DRIVER, *args, **kwargs)
