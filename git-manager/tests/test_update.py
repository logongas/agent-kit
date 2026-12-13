"""Tests of `update`: merging the base branch into the branch of an issue, with `--continue` and `--abort`."""

import os
import shutil
import unittest

import gitrepo

BRANCH = "issue_12_login"
MERGE_MESSAGE = "Merge remote-tracking branch 'origin/develop' into " + BRANCH
SOLVED = "base and issue\n"


class UpdateTest(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        self.path = os.path.join(self.tmp, "app-wt-" + BRANCH)
        r = self.gm("start", "12", "login")
        self.assertEqual(r.code, 0, r)

    # -- helpers ------------------------------------------------------------

    def update(self, *args, **kwargs):
        return self.gm("update", "12", *args, **kwargs)

    def work(self, path, text):
        """A commit on the issue branch; returns its SHA."""
        return self.commit(path, text, "work on " + path, cwd=self.path)

    def base_commit(self, path, text):
        """A commit on the base branch, pushed to origin; returns its SHA."""
        sha = self.commit(path, text, "base " + path)
        self.git("push", "-q", "origin", self.BASE)
        return sha

    def both(self, *paths):
        """The base and the issue change PATHS, each its way, from the same version."""
        for path in paths:
            self.base_commit(path, "0\n")
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        for path in paths:
            self.base_commit(path, "base\n")
            self.work(path, "issue\n")

    def solve(self, path, text):
        """What the solver does: it only edits files."""
        self.write(os.path.join(self.path, path), text)

    def read(self, path):
        with open(os.path.join(self.path, path), newline="") as file:
            return file.read()

    def head(self, cwd=None):
        return self.git("rev-parse", "HEAD", cwd=cwd or self.path)

    def pushed(self):
        return self.git("rev-parse", BRANCH, cwd=self.origin)

    def merging(self):
        return os.path.exists(os.path.join(self.repo, ".git", "worktrees", "app-wt-" + BRANCH, "MERGE_HEAD"))

    def status(self):
        return self.git("status", "--porcelain", cwd=self.path)

    def hook(self, folder, name, script):
        path = self.write(os.path.join(folder, "hooks", name), "#!/bin/sh\n" + script + "\n")
        os.chmod(path, 0o755)
        return path

    def other_commit(self, name):
        """A commit on the issue branch of origin made in another clone; returns its SHA."""
        other = os.path.join(self.tmp, "other")
        self.git("clone", "-q", "-b", BRANCH, self.origin, other, cwd=self.tmp)
        sha = self.commit(name, name + "\n", name, cwd=other)
        self.git("push", "-q", "origin", BRANCH, cwd=other)
        return sha

    def conflicted(self, *paths):
        r = self.update("--json")
        self.assertEqual(r.code, 10, r)
        self.assertEqual(sorted(r.json()["conflictos"]), sorted(paths), r)
        self.assertTrue(self.merging())
        return r

    def continued(self):
        r = self.update("--continue", "--json")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.json(), {"fusionada": True, "sha": self.head()})
        self.assertFalse(self.merging())
        self.assertEqual(self.pushed(), self.head())
        return r

    def assert_stopped(self, code, *args):
        """Runs `update ARGS`, which must fail with CODE without committing or pushing anything."""
        head, pushed = self.head(), self.pushed()
        r = self.update(*args)
        self.assertEqual(r.code, code, r)
        self.assertEqual((self.head(), self.pushed()), (head, pushed))
        return r

    # -- update N -------------------------------------------------------------

    def test_nothing_to_bring(self):
        r = self.update()
        self.assertEqual((r.code, r.out, r.err), (0, "nothing to bring\n", ""), r)
        # Nothing to push either: not even a server that rejects everything is asked.
        self.hook(self.origin, "pre-receive", "exit 1")
        r = self.update("--json")
        self.assertEqual(r.json(), {"fusionada": False, "sha": self.head()})

    def test_nothing_to_bring_pushes_what_is_pending(self):
        sha = self.work("mine", "mine\n")
        r = self.update()
        self.assertEqual((r.code, r.out), (0, "nothing to bring\n"), r)
        self.assertEqual(self.pushed(), sha)

    def test_clean_merge(self):
        main = self.base_commit("new", "new\n")
        mine = self.work("mine", "mine\n")
        r = self.update(cwd=self.path)
        self.assertEqual((r.code, r.out, r.err), (0, "merged origin/develop\n", ""), r)
        self.assertEqual(self.git("log", "-1", "--format=%P", cwd=self.path), mine + " " + main)
        self.assertEqual(self.git("log", "-1", "--format=%s", cwd=self.path), MERGE_MESSAGE)
        self.assertEqual(self.pushed(), self.head())
        self.assertEqual((self.head(self.repo), self.status()), (main, ""))

    def test_branch_without_commits_of_its_own_is_fast_forwarded(self):
        sha = self.base_commit("new", "new\n")
        r = self.update("--json")
        self.assertEqual(r.json(), {"fusionada": True, "sha": sha}, r)
        self.assertEqual(self.pushed(), sha)

    def test_configuration_does_not_change_the_merge(self):
        for key, value in (
            ("merge.ff", "only"),
            ("branch.%s.mergeoptions" % BRANCH, "--squash -X theirs"),
            ("rerere.enabled", "true"),
            ("rerere.autoUpdate", "true"),
        ):
            self.git("config", key, value)
        self.both("f")
        self.conflicted("f")
        self.solve("f", SOLVED)
        self.continued()
        # Again the same conflict: what rerere recorded is not applied.
        self.git("reset", "-q", "--hard", "HEAD~1", cwd=self.path)
        self.git("push", "-q", "-f", "origin", BRANCH, cwd=self.path)
        self.conflicted("f")
        self.assertIn("<<<<<<< ", self.read("f"))

    def test_dirty_worktree_is_15(self):
        self.base_commit("new", "new\n")
        for path in ("untracked", "README.md"):
            self.write(os.path.join(self.path, path), "changed\n")
            r = self.assert_stopped(15)
            self.assertIn("not clean", r.err)
            self.assertEqual(self.read(path), "changed\n")
            os.remove(os.path.join(self.path, path))
            self.git("checkout", "-q", "--", ".", cwd=self.path)

    def test_origin_ahead_is_fast_forwarded_first(self):
        other = self.other_commit("theirs")
        self.base_commit("new", "new\n")
        r = self.update()
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.git("log", "-1", "--format=%P", cwd=self.path).split()[0], other)
        self.assertEqual(self.pushed(), self.head())

    def test_origin_ahead_and_base_inside(self):
        other = self.other_commit("theirs")
        r = self.update()
        self.assertEqual((r.code, self.head()), (0, other), r)

    def test_origin_diverged_is_12(self):
        self.other_commit("theirs")
        self.base_commit("new", "new\n")
        self.work("mine", "mine\n")
        r = self.assert_stopped(12)
        self.assertIn("have diverged", r.err)
        self.assertEqual((self.status(), self.merging()), ("", False))

    def test_ignored_files_are_not_written_over(self):
        self.write(".git/info/exclude", "secret\nbuild\n")
        self.base_commit("new", "new\n")
        self.git("push", "-q", "origin", "--delete", BRANCH)
        self.work("mine", "mine\n")
        # A file where the base brings a file, and a file where it brings a folder.
        for name, brought in (("secret", "secret"), ("build", "build/out")):
            self.write(brought, "from the base\n")
            self.git("add", "-f", "--", brought)
            self.git("commit", "-q", "-m", name)
            self.git("push", "-q", "origin", self.BASE)
            self.write(os.path.join(self.path, name), "precious\n")
            head = self.head()
            r = self.update()
            self.assertEqual((r.code, self.head(), self.merging()), (15, head, False), r)
            self.assertIn("ignored files", r.err)
            self.assertIn(name, r.err)
            self.assertEqual(self.read(name), "precious\n")
            os.remove(os.path.join(self.path, name))
        self.assertEqual(self.update().code, 0)

    def test_ignored_files_are_not_written_over_by_the_fast_forward(self):
        self.write(".git/info/exclude", "theirs\n")
        self.other_commit("theirs")
        self.write(os.path.join(self.path, "theirs"), "precious\n")
        r = self.update()
        self.assertEqual(r.code, 15, r)
        self.assertEqual(self.read("theirs"), "precious\n")

    def test_deleted_in_origin_is_not_pushed_again(self):
        self.base_commit("new", "new\n")
        self.git("push", "-q", "origin", "--delete", BRANCH)
        for _ in range(2):  # merging and with nothing to merge
            r = self.update()
            self.assertEqual(r.code, 0, r)
            self.assertIn("was deleted in origin", r.err)
            self.assertEqual(self.git("for-each-ref", "refs/heads/" + BRANCH, cwd=self.origin), "")

    def test_usage_and_not_found(self):
        for args in ([], ["12", "13"], ["12", "--nope"], ["12", "--continue", "--abort"], ["x"]):
            r = self.gm("update", *args)
            self.assertEqual(r.code, 2, (args, r))
        self.assertEqual(self.gm("update", "13").code, 3)
        shutil.rmtree(self.path)
        self.assertEqual(self.update().code, 3)

    # -- conflicts ------------------------------------------------------------

    def test_conflict_is_left_half_done(self):
        self.both("f")
        head, pushed = self.head(), self.pushed()
        r = self.update()
        self.assertEqual((r.code, r.out), (10, "f\n"), r)
        self.assertIn("run update 12 --continue", r.err)
        self.assertTrue(self.merging())
        self.assertIn("<<<<<<< HEAD\nissue\n=======\nbase\n>>>>>>> origin/develop\n", self.read("f"))
        self.assertEqual((self.head(), self.pushed()), (head, pushed))
        r = self.assert_stopped(15)
        self.assertIn("a merge is half done", r.err)

    def test_continue(self):
        odd = "$(touch pwned) `id` *"
        self.both("a b [1].txt", odd)
        self.base_commit("año.txt", "new\n")
        main = self.head(self.repo)
        mine = self.head()
        self.conflicted("a b [1].txt", odd)
        self.solve("a b [1].txt", SOLVED)
        self.solve(odd, SOLVED)
        r = self.continued()
        self.assertFalse(os.path.exists(os.path.join(self.path, "pwned")))
        self.assertEqual(r.err, "")
        self.assertEqual(self.git("log", "-1", "--format=%P", cwd=self.path), mine + " " + main)
        self.assertEqual(self.git("log", "-1", "--format=%B", cwd=self.path), MERGE_MESSAGE)
        self.assertEqual((self.read("a b [1].txt"), self.read("año.txt"), self.status()), (SOLVED, "new\n", ""))

    def test_continue_with_an_ignored_conflicted_file(self):
        self.write(".git/info/exclude", "f\n")
        self.write("f", "0\n")
        self.git("add", "-f", "f")
        self.git("commit", "-q", "-m", "f")
        self.git("push", "-q", "origin", self.BASE)
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        self.write("f", "base\n")
        self.git("commit", "-q", "-am", "base f")
        self.git("push", "-q", "origin", self.BASE)
        self.write(os.path.join(self.path, "f"), "issue\n")
        self.git("commit", "-q", "-am", "issue f", cwd=self.path)
        self.conflicted("f")
        self.solve("f", SOLVED)
        self.continued()

    def test_continue_with_blocks_is_10(self):
        self.both("f", "g")
        self.conflicted("f", "g")
        self.solve("g", SOLVED)
        r = self.assert_stopped(10, "--continue", "--json")
        self.assertEqual(r.json(), {"conflictos": ["f"]})
        self.assertIn("f:1", r.err)
        # The index is as it was: still in conflict.
        self.assertEqual(self.git("diff", "--name-only", "--diff-filter=U", cwd=self.path), "f\ng")

    def test_continue_with_half_a_block_is_10(self):
        self.both("f")
        self.conflicted("f")
        for text, line in (("<<<<<<< HEAD\nissue\n", 1), ("base\n>>>>>>> origin/develop\n", 2)):
            self.solve("f", text)
            r = self.assert_stopped(10, "--continue")
            self.assertIn("f:%d" % line, r.err)
        # A title underline or a quote are not marks.
        self.solve("f", "Title\n=======\n>>>>>>> quoted\n")
        self.continued()

    def test_continue_looks_at_what_was_already_added(self):
        self.both("f", "g")
        self.conflicted("f", "g")
        self.git("add", "f", "g", cwd=self.path)
        r = self.assert_stopped(10, "--continue", "--json")
        self.assertEqual(sorted(r.json()["conflictos"]), ["f", "g"])
        self.solve("f", SOLVED)
        self.solve("g", SOLVED)
        # Edited after the add: it would be left out of the commit.
        self.assert_stopped(15, "--continue")
        self.git("add", "f", "g", cwd=self.path)
        self.continued()

    def test_continue_with_long_marks(self):
        self.write(".git/info/attributes", "f conflict-marker-size=10\n")
        self.both("f")
        self.conflicted("f")
        self.assertIn("<<<<<<<<<< HEAD", self.read("f"))
        self.assert_stopped(10, "--continue")

    def test_a_block_that_a_side_already_had_is_not_left_over(self):
        block = "<<<<<<< a\nx\n=======\ny\n>>>>>>> b\n"
        self.base_commit("docs", block)
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        self.base_commit("docs", block + "changed\n")
        self.git("rm", "-q", "docs", cwd=self.path)
        self.git("commit", "-q", "-m", "rm", cwd=self.path)
        self.conflicted("docs")
        r = self.continued()
        self.assertIn("docs: left as in origin/develop", r.err)

    def test_changes_outside_the_conflicts_are_not_left_out(self):
        self.both("f")
        self.base_commit("new", "new\n")
        self.conflicted("f")
        self.solve("f", SOLVED)
        self.solve("new", "adapted\n")  # a file the merge brought
        self.solve("README.md", "adapted\n")  # one it did not touch
        self.solve("helper", "new file\n")
        r = self.assert_stopped(15, "--continue")
        for name in ("new", "README.md", "helper"):
            self.assertIn(name, r.err)
        self.assertEqual(self.git("diff", "--name-only", "--diff-filter=U", cwd=self.path), "f")
        self.git("add", "new", "README.md", "helper", cwd=self.path)
        self.continued()
        self.assertEqual((self.read("new"), self.read("helper"), self.status()), ("adapted\n", "new file\n", ""))

    def deleted_in(self, side):
        """A modify/delete conflict on "f", deleted in SIDE."""
        self.base_commit("f", "0\n")
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        if side == "issue":
            self.base_commit("f", "base\n")
            self.git("rm", "-q", "f", cwd=self.path)
            self.git("commit", "-q", "-m", "rm", cwd=self.path)
        else:
            self.git("rm", "-q", "f")
            self.git("commit", "-q", "-m", "rm")
            self.git("push", "-q", "origin", self.BASE)
            self.work("f", "issue\n")
        self.conflicted("f")

    def test_modify_delete_left_as_it_is_says_so(self):
        self.deleted_in("base")
        r = self.continued()
        self.assertIn("f: left as in the issue (HEAD)", r.err)
        self.assertEqual(self.read("f"), "issue\n")

    def test_deleted_in_the_issue_left_as_it_is_says_so(self):
        self.deleted_in("issue")
        r = self.continued()
        self.assertIn("f: left as in origin/develop", r.err)
        self.assertEqual(self.read("f"), "base\n")

    def test_modify_delete_solved_by_deleting(self):
        for side in ("base", "issue"):
            with self.subTest(side):
                if side == "issue":
                    self.setUp()
                self.deleted_in(side)
                os.remove(os.path.join(self.path, "f"))
                r = self.continued()
                self.assertIn("f: the conflict is solved by deleting it", r.err)
                self.assertEqual(self.git("ls-tree", "--name-only", "HEAD", cwd=self.path), "README.md")

    def test_binary_left_as_it_is_says_so(self):
        self.base_commit("image", "0\x00\n")
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        self.base_commit("image", "base\x00\n")
        self.work("image", "issue\x00\n")
        self.conflicted("image")
        r = self.continued()
        self.assertIn("image: left as in the issue (HEAD)", r.err)

    def test_renamed_differently_on_each_side(self):
        self.base_commit("f", "one\ntwo\nthree\n")
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        self.git("mv", "f", "theirs")
        self.git("commit", "-q", "-m", "mv")
        self.git("push", "-q", "origin", self.BASE)
        self.git("mv", "f", "mine", cwd=self.path)
        self.git("commit", "-q", "-m", "mv", cwd=self.path)
        self.conflicted("f", "mine", "theirs")
        r = self.continued()
        self.assertIn("mine: left as in the issue", r.err)
        self.assertIn("theirs: left as in origin/develop", r.err)
        self.assertEqual(
            self.git("ls-tree", "--name-only", "HEAD", cwd=self.path).splitlines(), ["README.md", "mine", "theirs"]
        )

    def test_file_against_folder(self):
        self.base_commit("x", "file\n")
        self.work("x/y", "folder\n")
        r = self.update("--json")
        self.assertEqual(r.code, 10, r)
        (moved,) = r.json()["conflictos"]
        r = self.continued()
        self.assertIn(moved, r.err)
        self.assertEqual((self.read("x/y"), self.read(moved), self.status()), ("folder\n", "file\n", ""))

    def test_submodule_needs_a_choice(self):
        first, second, third = self.head(), self.base_commit("a", "a\n"), self.base_commit("b", "b\n")

        def gitlink(sha, cwd):
            self.git("update-index", "--add", "--cacheinfo", "160000,%s,sub" % sha, cwd=cwd)
            os.makedirs(os.path.join(cwd, "sub"), exist_ok=True)
            self.git("commit", "-q", "-m", "sub", cwd=cwd)

        gitlink(first, self.repo)
        self.git("push", "-q", "origin", self.BASE)
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        os.makedirs(os.path.join(self.path, "sub"), exist_ok=True)
        gitlink(second, self.repo)
        self.git("push", "-q", "origin", self.BASE)
        gitlink(third, self.path)
        self.conflicted("sub")
        r = self.assert_stopped(10, "--continue")
        self.assertIn("submodules", r.err)
        self.assertIn("update-index --cacheinfo", r.err)
        self.git("update-index", "--cacheinfo", "160000,%s,sub" % second, cwd=self.path)
        self.continued()
        self.assertIn(second, self.git("ls-tree", "HEAD", "sub", cwd=self.path))

    def test_continue_without_a_merge_is_2(self):
        r = self.assert_stopped(2, "--continue")
        self.assertIn("no merge in progress", r.err)
        self.assert_stopped(2, "--abort")

    # -- --abort --------------------------------------------------------------

    def test_abort(self):
        self.both("f")
        head = self.head()
        self.conflicted("f")
        self.solve("f", SOLVED)
        r = self.update("--abort", "--json")
        self.assertEqual((r.code, r.err), (0, ""), r)
        self.assertEqual(r.json(), {"fusionada": False, "sha": head})
        self.assertEqual((self.merging(), self.status(), self.read("f")), (False, "", "issue\n"))

    def test_abort_after_editing_files_that_the_merge_brought(self):
        self.both("f")
        self.base_commit("new", "new\n")
        self.conflicted("f")
        self.solve("new", "adapted\n")
        self.solve("README.md", "mine\n")
        r = self.update("--abort")
        self.assertEqual((r.code, r.out), (0, "merge aborted\n"), r)
        self.assertIn("discarding the edits of files of the merge: new", r.err)
        # What the merge did not touch is kept, and said.
        self.assertIn("changes made outside the merge", r.err)
        self.assertEqual((self.merging(), self.status(), self.read("README.md")), (False, " M README.md", "mine\n"))

    # -- failures -------------------------------------------------------------

    def test_failed_push_after_continue_is_finished_by_update(self):
        self.both("f")
        self.conflicted("f")
        self.solve("f", SOLVED)
        hook = self.hook(self.origin, "pre-receive", "echo permission denied by the rule\nexit 1")
        r = self.update("--continue")
        self.assertEqual(r.code, 1, r)
        self.assertIn("remote: permission denied by the rule", r.err)
        self.assertIn("run update 12 again", r.err)
        self.assertFalse(self.merging())
        self.assertNotEqual(self.pushed(), self.head())
        os.remove(hook)
        r = self.update()
        self.assertEqual((r.code, r.out), (0, "nothing to bring\n"), r)
        self.assertEqual(self.pushed(), self.head())

    def test_push_rejected_because_origin_moved_is_12(self):
        elsewhere = os.path.join(self.tmp, "elsewhere.git")
        self.git("clone", "-q", "--bare", self.origin, elsewhere, cwd=self.tmp)
        other = os.path.join(self.tmp, "other")
        self.git("clone", "-q", "-b", BRANCH, elsewhere, other, cwd=self.tmp)
        self.commit("theirs", "theirs\n", "theirs", cwd=other)
        self.git("push", "-q", "origin", BRANCH, cwd=other)
        self.git("config", "remote.origin.pushurl", elsewhere)
        self.work("mine", "mine\n")
        r = self.update()
        self.assertEqual(r.code, 12, r)

    def test_push_that_cannot_reach_origin_is_4(self):
        self.git("config", "remote.origin.pushurl", os.path.join(self.tmp, "no-such"))
        self.work("mine", "mine\n")
        r = self.update()
        self.assertEqual(r.code, 4, r)

    def test_failing_hook_on_a_clean_merge(self):
        self.base_commit("new", "new\n")
        self.work("mine", "mine\n")
        hook = self.hook(os.path.join(self.repo, ".git"), "commit-msg", "echo bad message >&2\nexit 1")
        r = self.assert_stopped(1)
        self.assertIn("bad message", r.err)
        self.assertIn("--continue", r.err)
        self.assertTrue(self.merging())
        r = self.assert_stopped(1, "--continue")
        self.assertIn("bad message", r.err)
        os.remove(hook)
        self.continued()

    def test_failing_hook_on_continue_can_be_aborted(self):
        self.both("f")
        self.conflicted("f")
        self.solve("f", SOLVED)
        self.hook(os.path.join(self.repo, ".git"), "pre-commit", "echo lint >&2\nexit 1")
        r = self.assert_stopped(1, "--continue")
        self.assertIn("lint", r.err)
        self.assertTrue(self.merging())
        self.assertEqual(self.update("--abort").code, 0)
        self.assertEqual((self.merging(), self.status()), (False, ""))


class LimitedCloneTest(gitrepo.RepoTest):
    """A clone that only fetches one branch still sees the base and the branch of the issue."""

    def test_single_branch_clone(self):
        self.git("push", "-q", "origin", self.BASE + ":main")
        clone = os.path.join(self.tmp, "narrow")
        self.git("clone", "-q", "--single-branch", "-b", "main", self.origin, clone, cwd=self.tmp)
        path = os.path.join(self.tmp, "narrow-wt-" + BRANCH)

        def gm(*args):
            r = self.gm(*args, "--json", cwd=clone)
            self.assertEqual(r.code, 0, r)
            return r.json()

        gm("start", "12", "login")
        other = os.path.join(self.tmp, "other")
        self.git("clone", "-q", "-b", BRANCH, self.origin, other, cwd=self.tmp)
        theirs = self.commit("theirs", "theirs\n", "theirs", cwd=other)
        self.git("push", "-q", "origin", BRANCH, cwd=other)
        self.commit("new", "new\n", "new")
        self.git("push", "-q", "origin", self.BASE)

        state = gm("status", "12")
        self.assertEqual((state["base_dentro"], state["por_detras"]), (False, 1))
        self.assertTrue(gm("update", "12")["fusionada"])
        self.assertEqual(self.git("rev-parse", "HEAD~1", cwd=path), theirs)
        self.assertEqual(self.git("show", "HEAD:new", cwd=path), "new")
        state = gm("status", "12")
        self.assertEqual((state["base_dentro"], state["por_delante"], state["por_detras"]), (True, 0, 0))


if __name__ == "__main__":
    unittest.main()
