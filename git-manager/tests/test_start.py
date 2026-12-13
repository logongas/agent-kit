"""Tests of `start`: the branch and the worktree of an issue."""

import os
import shutil
import unittest

import gitrepo

BRANCH = "issue_12_login"


class StartTest(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        self.path = os.path.join(self.tmp, "app-wt-" + BRANCH)

    def start(self, *args, **kwargs):
        return self.gm("start", "12", "login", *args, **kwargs)

    def ref(self, name, cwd=None):
        return self.git("rev-parse", name, cwd=cwd)

    def branches(self, cwd=None):
        return self.git("for-each-ref", "--format=%(refname:short)", "refs/heads", cwd=cwd).splitlines()

    def upstream(self):
        return self.git("for-each-ref", "--format=%(upstream)", "refs/heads/" + BRANCH)

    def other_clone(self):
        other = os.path.join(self.tmp, "other")
        if not os.path.exists(other):
            self.git("clone", "-q", self.origin, other, cwd=self.tmp)
        return other

    def push_from_other(self, branch, name):
        """A commit on BRANCH of origin made in another clone; returns its SHA."""
        other = self.other_clone()
        self.git("fetch", "-q", cwd=other)
        if branch in self.branches(cwd=self.origin):
            self.git("switch", "-q", branch, cwd=other)
        else:
            self.git("switch", "-q", "-c", branch, "origin/" + self.BASE, cwd=other)
        sha = self.commit(name, name + "\n", name, cwd=other)
        self.git("push", "-q", "origin", branch, cwd=other)
        return sha

    def assert_started(self, result):
        self.assertEqual((result.code, result.out), (0, self.path + "\n"), result)
        self.assertEqual(self.git("branch", "--show-current", cwd=self.path), BRANCH)
        self.assertEqual(self.upstream(), "refs/remotes/origin/" + BRANCH)

    # -- new branch --------------------------------------------------------

    def test_new_from_origin_base_without_touching_the_main_folder(self):
        local = self.ref("HEAD")
        remote = self.push_from_other(self.BASE, "newer")
        self.write("dirty", "x\n")
        self.git("switch", "-q", "-c", "mine")
        r = self.start("--json")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.json(), {"rama": BRANCH, "worktree": self.path, "sha": remote, "creada": True})
        self.assertEqual(self.ref(BRANCH, cwd=self.origin), remote)
        self.assertEqual(self.upstream(), "refs/remotes/origin/" + BRANCH)
        self.assertEqual(self.ref("HEAD"), local)
        self.assertEqual(self.ref(self.BASE), local)
        self.assertEqual(self.git("branch", "--show-current"), "mine")
        self.assertEqual(self.git("status", "--porcelain"), "?? dirty")

    def test_text_output_is_only_the_path(self):
        self.git("config", "branch.autoSetupMerge", "always")
        self.assert_started(self.start())

    # -- an existing branch -------------------------------------------------

    def test_in_origin(self):
        sha = self.push_from_other(BRANCH, "work")
        r = self.start("--json")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.json(), {"rama": BRANCH, "worktree": self.path, "sha": sha, "creada": False})
        self.assertEqual(self.upstream(), "refs/remotes/origin/" + BRANCH)

    def test_local_behind_origin_is_fast_forwarded(self):
        self.git("branch", BRANCH)
        sha = self.push_from_other(BRANCH, "work")
        self.assert_started(self.start())
        self.assertEqual(self.ref("HEAD", cwd=self.path), sha)

    def test_local_ahead_of_origin_is_kept_and_not_pushed(self):
        sha = self.push_from_other(BRANCH, "work")
        self.git("fetch", "-q")
        self.git("switch", "-q", "-c", BRANCH, "origin/" + BRANCH)
        mine = self.commit("mine", "mine\n", "mine")
        self.git("switch", "-q", self.BASE)
        self.assert_started(self.start())
        self.assertEqual(self.ref("HEAD", cwd=self.path), mine)
        self.assertEqual(self.ref(BRANCH, cwd=self.origin), sha)

    def test_diverged_is_12_and_nothing_is_created(self):
        self.push_from_other(BRANCH, "work")
        self.git("switch", "-q", "-c", BRANCH)
        mine = self.commit("mine", "mine\n", "mine")
        self.git("switch", "-q", self.BASE)
        r = self.start()
        self.assertEqual(r.code, 12, r)
        self.assertEqual(self.ref(BRANCH), mine)
        self.assertFalse(os.path.exists(self.path))

    def test_only_local_is_used_and_pushed(self):
        self.git("switch", "-q", "-c", BRANCH)
        sha = self.commit("mine", "mine\n", "mine")
        self.git("switch", "-q", self.BASE)
        r = self.start("--json")
        self.assertEqual(r.code, 0, r)
        self.assertEqual((r.json()["sha"], r.json()["creada"]), (sha, False))
        self.assertEqual(self.ref(BRANCH, cwd=self.origin), sha)
        self.assertEqual(self.upstream(), "refs/remotes/origin/" + BRANCH)

    def test_deleted_in_origin_is_not_pushed_again(self):
        self.assertEqual(self.start().code, 0)
        self.git("push", "-q", "origin", "--delete", BRANCH)
        for _ in range(2):  # with the worktree and, after removing it, without
            r = self.start()
            self.assertEqual(r.code, 0, r)
            self.assertNotIn(BRANCH, self.branches(cwd=self.origin))
        self.git("worktree", "remove", self.path)
        r = self.start()
        self.assertEqual(r.code, 0, r)
        self.assertIn("warning: %s was deleted in origin" % BRANCH, r.err)
        self.assertNotIn(BRANCH, self.branches(cwd=self.origin))

    def test_checked_out_in_the_main_folder_is_1(self):
        self.git("switch", "-q", "-c", BRANCH)
        r = self.start()
        self.assertEqual(r.code, 1, r)
        self.assertIn("already checked out in " + self.repo, r.err)

    # -- an existing worktree -----------------------------------------------

    def test_existing_worktree_nothing_is_done(self):
        self.assert_started(self.start())
        sha = self.commit("work", "work\n", "work", cwd=self.path)
        for args, cwd in ((("login",), self.repo), (("another_slug",), self.path)):
            r = self.gm("start", "12", *args, "--json", cwd=cwd)
            self.assertEqual(r.code, 0, r)
            self.assertEqual(r.json(), {"rama": BRANCH, "worktree": self.path, "sha": sha, "creada": False})
        self.assertNotEqual(self.ref(BRANCH, cwd=self.origin), sha)
        self.assertEqual(self.branches(), [self.BASE, BRANCH])

    def test_worktree_deleted_by_hand_is_created_again(self):
        self.assert_started(self.start())
        sha = self.commit("work", "work\n", "work", cwd=self.path)
        shutil.rmtree(self.path)
        self.assert_started(self.start())
        self.assertEqual(self.ref("HEAD", cwd=self.path), sha)

    def test_the_number_in_the_slug_of_another_issue_does_not_count(self):
        other = self.add_worktree("issue_5_java_12")
        self.assert_started(self.start())
        self.assertEqual(self.gm("start", "5", "x").out, other + "\n")

    # -- failures -----------------------------------------------------------

    def test_failed_push_can_be_repeated(self):
        self.git("config", "branch.autoSetupMerge", "always")
        hook = self.write(os.path.join(self.origin, "hooks", "pre-receive"), "#!/bin/sh\necho no way\nexit 1\n")
        os.chmod(hook, 0o755)
        for _ in range(2):
            r = self.start()
            self.assertEqual((r.code, r.out), (1, ""), r)
            self.assertIn("remote: no way", r.err)
            self.assertIn("run start again", r.err)
            self.assertTrue(os.path.isdir(self.path))
            self.assertEqual(self.upstream(), "")
        os.remove(hook)
        self.assert_started(self.start())
        self.assertEqual(self.ref(BRANCH, cwd=self.origin), self.ref(BRANCH))

    def test_rejected_push_is_12(self):
        # The branch appears where the push goes after the fetch has looked.
        elsewhere = os.path.join(self.tmp, "elsewhere.git")
        self.push_from_other(BRANCH, "work")
        self.git("clone", "-q", "--bare", self.origin, elsewhere, cwd=self.tmp)
        self.git("push", "-q", "origin", "--delete", BRANCH, cwd=self.other_clone())
        self.git("config", "remote.origin.pushurl", elsewhere)
        r = self.start()
        self.assertEqual(r.code, 12, r)

    def test_folder_in_use_is_1_and_nothing_is_created(self):
        self.write(os.path.join(self.path, "f"), "x\n")
        r = self.start()
        self.assertEqual(r.code, 1, r)
        self.assertIn("already exists: " + self.path, r.err)
        self.assertEqual(self.branches(), [self.BASE])
        self.assertNotIn(BRANCH, self.branches(cwd=self.origin))

    def test_empty_folder_is_used(self):
        os.mkdir(self.path)
        self.assert_started(self.start())

    def test_base_missing_is_3(self):
        r = self.start("--base", "no-such")
        self.assertEqual(r.code, 3, r)
        self.assertEqual(self.branches(), [self.BASE])

    # -- arguments ----------------------------------------------------------

    def test_carpeta_is_relative_to_the_current_folder(self):
        for args, parent in ((("--carpeta", "trees/a"), "trees/a"), (("--carpeta=.",), ".")):
            cwd = os.path.join(self.repo, "..")
            r = self.start(*args, "--repo", self.repo, cwd=cwd)
            path = os.path.normpath(os.path.join(self.tmp, parent, "app-wt-" + BRANCH))
            self.assertEqual((r.code, r.out), (0, path + "\n"), r)
            self.git("worktree", "remove", path)

    def test_bad_slug_is_2(self):
        for slug in ("Login", "a-b", "a b", "a/b", "ñ", "", "a\n"):
            r = self.gm("start", "12", slug)
            self.assertEqual((r.code, r.out), (2, ""), (slug, r))
        self.assertEqual(self.branches(), [self.BASE])

    def test_usage_errors(self):
        for args in (["12"], [], ["x", "a"], ["12", "a", "b"], ["12", "a", "--nope"], ["12", "a", "--carpeta"],
                     ["12", "a", "--carpeta="]):
            r = self.gm("start", *args)
            self.assertEqual(r.code, 2, (args, r))


if __name__ == "__main__":
    unittest.main()
