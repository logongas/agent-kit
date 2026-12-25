"""Tests of git-clone.sh: a normal clone in NAME/<development branch>."""

import os
import shutil
import unittest

import gitrepo

CLONE = os.path.join(os.path.dirname(gitrepo.TESTS_DIR), "git-clone.sh")


class CloneTest(gitrepo.RepoTest):
    BASE = "trunk"  # the default branch is the one of the repository, whatever its name

    def setUp(self):
        super().setUp()
        self.work = os.path.join(self.tmp, "my work")
        os.mkdir(self.work)
        self.dir = os.path.join(self.work, "origin")

    def clone(self, *args, **kwargs):
        kwargs.setdefault("cwd", self.work)
        return self.run_script(CLONE, *args, **kwargs)

    def assert_failed(self, result, code):
        self.assertEqual(result.code, code, result)
        self.assertIn("git-clone.sh: error: ", result.err)
        self.assertEqual(result.out, "")

    def push_config(self, text):
        self.commit("agents.config.json", text, "config")
        self.git("push", "-q")

    def assert_cloned(self, result, branch):
        path = os.path.join(self.dir, branch)
        self.assertEqual((result.code, result.out), (0, path + "\n"), result)
        self.assertEqual(os.listdir(self.dir), [branch])
        self.assertEqual(
            self.git("status", "--porcelain", "--branch", cwd=path), "## %s...origin/%s" % (branch, branch)
        )
        return path

    def test_layout(self):
        self.git("push", "-q", "origin", self.BASE + ":other")
        r = self.clone(self.origin)
        self.assertEqual(r.code, 0, r)
        main = os.path.join(self.dir, self.BASE)
        self.assertEqual(r.out, main + "\n")
        self.assertEqual(os.listdir(self.dir), [self.BASE])
        self.assertTrue(os.path.isdir(os.path.join(main, ".git")))
        self.assertTrue(os.path.isfile(os.path.join(main, "README.md")))
        self.assertEqual(self.git("status", "--porcelain", "--branch", cwd=main), "## trunk...origin/trunk")
        self.git("rev-parse", "--verify", "origin/other", cwd=main)
        self.git("worktree", "add", "-q", "-b", "issue_1_a", "../issue_1_a", "origin/trunk", cwd=main)
        self.assertEqual(sorted(os.listdir(self.dir)), ["issue_1_a", self.BASE])

    def test_fetch_pull_and_push_work(self):
        self.assertEqual(self.clone(self.origin).code, 0)
        main = os.path.join(self.dir, self.BASE)
        sha = self.commit("new.txt", "new\n", "new")
        self.git("push", "-q")
        self.git("fetch", "-q", cwd=main)
        self.assertEqual(self.git("rev-parse", "origin/trunk", cwd=main), sha)
        self.git("pull", "-q", "--ff-only", cwd=main)
        sha = self.commit("mine.txt", "mine\n", "mine", cwd=main)
        self.git("push", "-q", cwd=main)
        self.assertEqual(self.git("rev-parse", self.BASE, cwd=self.origin), sha)

    def test_relative_path_url_and_link(self):
        link = os.path.join(self.tmp, "git-clone.sh")
        os.symlink(CLONE, link)
        for url in ("../origin.git", "../origin.git/", "file://" + self.origin):
            r = self.run_script(link, url, cwd=self.work)
            self.assertEqual(r.code, 0, (url, r))
            self.git("fetch", "-q", cwd=os.path.join(self.dir, self.BASE))
            shutil.rmtree(self.dir)

    def test_name(self):
        for url, name in (
            ("git@github.com:me/app.git", "app"),
            ("host:app.git", "app"),
            ("https://github.com/me/app", "app"),
            ("https://github.com/me/my.app.git/", "my.app"),
            ("/x/app/.git", "app"),
            ("C:\\x\\app", "app"),
        ):
            r = self.run_script(
                "bash", "-c", 'source "$1/common.sh"; source "$1/clone.sh"; clone_name "$2"', "bash",
                os.path.join(os.path.dirname(CLONE), "lib"), url,
            )
            self.assertEqual((r.code, r.out), (0, name), (url, r))

    def test_branch_with_a_slash(self):
        self.git("push", "-q", "origin", self.BASE + ":release/1")
        self.git("symbolic-ref", "HEAD", "refs/heads/release/1", cwd=self.origin)
        r = self.clone(self.origin)
        self.assert_failed(r, 1)
        self.assertIn("cannot have slashes: release/1", r.err)
        self.assertEqual(os.listdir(self.work), [])

    def test_branch_of_the_config(self):
        self.push_config('{\n    "ramaPrincipalDesarrollo": "develop",\n    "wiki": "w"\n}\n')
        self.git("switch", "-q", "-c", "develop")
        sha = self.commit("dev.txt", "dev\n", "dev")
        self.git("push", "-q", "origin", "develop")
        r = self.clone(self.origin)
        path = self.assert_cloned(r, "develop")
        self.assertNotIn("warning", r.err)
        self.assertEqual(self.git("rev-parse", "HEAD", cwd=path), sha)
        self.git("worktree", "add", "-q", "../trunk", "trunk", cwd=path)
        self.assertEqual(
            self.git("status", "--porcelain", "--branch", cwd=os.path.join(self.dir, "trunk")),
            "## trunk...origin/trunk",
        )

    def test_config_with_the_default_branch(self):
        self.push_config('{"ramaPrincipalDesarrollo": "trunk"}\n')
        r = self.clone(self.origin)
        self.assert_cloned(r, "trunk")
        self.assertNotIn("warning", r.err)

    def test_config_without_the_branch(self):
        self.git("push", "-q", "origin", "trunk:develop")
        self.push_config('{"wiki": "w"}\n')
        r = self.clone(self.origin)
        self.assert_cloned(r, "trunk")
        self.assertNotIn("warning", r.err)

    def test_config_with_a_wrong_branch_warns(self):
        for branch in ("nope", "no/pe", "-x", "a..b"):
            self.push_config('{"ramaPrincipalDesarrollo": "%s"}\n' % branch)
            r = self.clone(self.origin)
            self.assert_cloned(r, "trunk")
            self.assertIn("git-clone.sh: warning: ", r.err)
            self.assertIn(branch, r.err)
            shutil.rmtree(self.dir)

    def test_config_with_a_slash(self):
        self.push_config('{"ramaPrincipalDesarrollo": "dev/next"}\n')
        self.git("push", "-q", "origin", "trunk:dev/next")
        r = self.clone(self.origin)
        self.assert_failed(r, 1)
        self.assertIn("cannot have slashes: dev/next", r.err)
        self.assertEqual(os.listdir(self.work), [])

    def test_existing_folder_is_1_and_is_not_touched(self):
        os.mkdir(self.dir)
        mine = self.write(os.path.join(self.dir, "mine"), "x")
        self.assert_failed(self.clone(self.origin), 1)
        self.assertEqual(os.listdir(self.dir), ["mine"])
        self.assertTrue(os.path.isfile(mine))

    def test_failures_leave_nothing(self):
        self.assert_failed(self.clone(os.path.join(self.tmp, "no-such.git")), 1)
        self.assert_failed(self.clone("http://127.0.0.1:1/me/app.git"), 4)
        empty = os.path.join(self.tmp, "empty.git")
        self.git("init", "-q", "--bare", empty)
        self.assert_failed(self.clone(empty), 3)
        self.assertEqual(os.listdir(self.work), [])

    def test_usage(self):
        for args in ([], [""], ["a", "b"], ["--nope"], ["/"], [".."]):
            self.assert_failed(self.clone(*args), 2)
        for option in ("-h", "--help"):
            r = self.clone(option)
            self.assertEqual(r.code, 0, r)
            self.assertIn("Usage: git-clone.sh REPOSITORY", r.out)
        self.assertEqual(os.listdir(self.work), [])


if __name__ == "__main__":
    unittest.main()
