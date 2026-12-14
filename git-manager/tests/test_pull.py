"""Tests of `pull`: the fast forward of the branch of an issue to what origin has."""

import os
import unittest

import gitrepo

BRANCH = "issue_12_login"


class PullTest(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        self.path = os.path.join(self.tmp, "app-wt-" + BRANCH)
        r = self.gm("start", "12", "login")
        self.assertEqual(r.code, 0, r)

    # -- helpers ------------------------------------------------------------

    def pull(self, *args, **kwargs):
        return self.gm("pull", "12", *args, **kwargs)

    def work(self, name="mine"):
        """A commit on the issue branch that is not pushed; returns its SHA."""
        return self.commit(name, name + "\n", name, cwd=self.path)

    def other_commit(self, name, branch=BRANCH):
        """A commit pushed to BRANCH of origin from another clone; returns its SHA."""
        other = os.path.join(self.tmp, "other")
        if not os.path.isdir(other):
            self.git("clone", "-q", self.origin, other, cwd=self.tmp)
        self.git("fetch", "-q", "origin", cwd=other)
        self.git("switch", "-q", "-C", branch, "origin/" + branch, cwd=other)
        sha = self.commit(name, name + "\n", name, cwd=other)
        self.git("push", "-q", "origin", branch, cwd=other)
        return sha

    def head(self):
        return self.git("rev-parse", "HEAD", cwd=self.path)

    def in_origin(self):
        return self.git("rev-parse", BRANCH, cwd=self.origin)

    def assert_pulled(self, sha, advanced):
        """Runs `pull --json`, which must leave the worktree at SHA and origin as it was."""
        before = self.git("for-each-ref", cwd=self.origin)
        r = self.pull("--json")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.json(), {"rama": BRANCH, "sha": sha, "avanzada": advanced}, r)
        self.assertEqual(self.head(), sha)
        self.assertEqual(self.git("for-each-ref", cwd=self.origin), before)

    def assert_refused(self, code, text):
        """Runs `pull`, which must fail with CODE leaving the worktree and origin as they were."""
        before = (self.head(), self.in_origin(), self.git("status", "--porcelain", cwd=self.path))
        r = self.pull()
        self.assertEqual((r.code, r.out), (code, ""), r)
        self.assertIn("git-manager.sh: error: ", r.err)
        self.assertIn(text, r.err)
        after = (self.head(), self.in_origin(), self.git("status", "--porcelain", cwd=self.path))
        self.assertEqual(after, before)

    # -- what is brought ----------------------------------------------------

    def test_nothing_to_bring(self):
        self.assert_pulled(self.head(), False)
        r = self.pull(cwd=self.path)
        self.assertEqual((r.code, r.out, r.err), (0, self.head() + "\n", ""), r)

    def test_local_commits_not_pushed_are_not_sent(self):
        self.assert_pulled(self.work(), False)

    def test_fast_forward(self):
        sha = self.other_commit("theirs")
        self.assert_pulled(sha, True)
        self.assertTrue(os.path.isfile(os.path.join(self.path, "theirs")))
        self.assert_pulled(sha, False)

    def test_fast_forward_in_text(self):
        sha = self.other_commit("theirs")
        r = self.pull()
        self.assertEqual((r.code, r.out, r.err), (0, sha + "\n", ""), r)

    def test_the_base_is_not_merged(self):
        base = self.other_commit("based", branch=self.BASE)
        sha = self.other_commit("theirs")
        self.assert_pulled(sha, True)
        self.assertNotIn(base, self.git("rev-list", "HEAD", cwd=self.path).split())

    def test_merge_options_of_the_person_do_not_count(self):
        self.git("config", "branch.%s.mergeoptions" % BRANCH, "--squash")
        self.git("config", "merge.ff", "false")
        self.assert_pulled(self.other_commit("theirs"), True)

    def test_branch_that_is_not_in_origin(self):
        self.git("push", "-q", "origin", "--delete", BRANCH)
        sha = self.work()
        r = self.pull("--json")
        self.assertEqual((r.code, r.json()), (0, {"rama": BRANCH, "sha": sha, "avanzada": False}), r)
        self.assertEqual(self.git("for-each-ref", "refs/heads/" + BRANCH, cwd=self.origin), "")

    # -- what stops it ------------------------------------------------------

    def test_diverged_is_12(self):
        self.other_commit("theirs")
        self.work()
        self.assert_refused(12, "diverged")

    def test_dirty_worktree_is_15(self):
        self.other_commit("theirs")
        for name, text in (("untracked", "x\n"), ("README.md", "changed\n")):
            self.write(os.path.join(self.path, name), text)
            self.assert_refused(15, "not clean")

    def test_merge_in_progress_is_15(self):
        self.work()
        self.git("switch", "-q", "-c", "side", self.BASE)
        self.commit("side", "side\n", "side")
        self.git("switch", "-q", self.BASE)
        self.git("merge", "-q", "--no-commit", "--no-ff", "side", cwd=self.path)
        self.assert_refused(15, "a merge is half done")

    def test_ignored_files_are_not_written_over(self):
        self.write(".git/info/exclude", "theirs\n")
        self.write(os.path.join(self.path, "theirs"), "mine\n")
        self.other_commit("theirs")
        self.assert_refused(15, "run pull 12 again")
        with open(os.path.join(self.path, "theirs")) as file:
            self.assertEqual(file.read(), "mine\n")

    def test_no_worktree_is_3(self):
        r = self.gm("pull", "13")
        self.assertEqual((r.code, r.out), (3, ""), r)
        self.assertIn("no worktree for issue 13", r.err)

    def test_several_worktrees_is_2(self):
        self.add_worktree("issue_12_other")
        r = self.pull()
        self.assertEqual(r.code, 2, r)
        self.assertIn("several worktrees", r.err)

    def test_usage_errors(self):
        for args in ([], ["12", "13"], ["a"], ["12", "--force"]):
            r = self.gm("pull", *args)
            self.assertEqual((r.code, r.out), (2, ""), (args, r))


if __name__ == "__main__":
    unittest.main()
