"""Tests of `remove`: the work of an issue is thrown away, but nothing that only origin has."""

import os
import shutil
import unittest

import gitrepo

BRANCH = "issue_12_login"


class RemoveBase(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        self.path = os.path.join(self.tmp, "app-wt-" + BRANCH)

    # -- helpers ------------------------------------------------------------

    def start(self):
        """The worktree of issue 12 with a commit that only the local branch has."""
        r = self.gm("start", "12", "login")
        self.assertEqual(r.code, 0, r)
        return self.commit("mine", "mine\n", "mine", cwd=self.path)

    def remove(self, *args, **kwargs):
        return self.gm("remove", "12", *args, **kwargs)

    def has(self, ref, cwd=None):
        return self.git("for-each-ref", "refs/heads/" + ref, cwd=cwd) != ""

    def assert_removed(self):
        self.assertFalse(os.path.exists(self.path))
        self.assertFalse(self.has(BRANCH))
        self.assertFalse(self.has(BRANCH, cwd=self.origin))
        self.assertNotIn(BRANCH, self.git("config", "--list"))
        self.assertNotIn(self.path, self.git("worktree", "list"))

    def assert_refused(self, code, *args, **kwargs):
        """`remove` fails with CODE removing nothing."""
        before = self.git("for-each-ref", "refs/heads", cwd=self.origin)
        local = self.git("for-each-ref", "refs/heads")
        folders = self.git("worktree", "list", "--porcelain")
        r = self.remove(*args, **kwargs)
        self.assertEqual((r.code, r.out), (code, ""), r)
        self.assertIn("git-manager.sh: error: ", r.err)
        self.assertEqual(self.git("for-each-ref", "refs/heads", cwd=self.origin), before)
        self.assertEqual(self.git("for-each-ref", "refs/heads"), local)
        self.assertEqual(self.git("worktree", "list", "--porcelain"), folders)
        return r

    def commit_in_origin(self):
        other = os.path.join(self.tmp, "other")
        self.git("clone", "-q", "-b", BRANCH, self.origin, other, cwd=self.tmp)
        sha = self.commit("theirs", "theirs\n", "theirs", cwd=other)
        self.git("push", "-q", "origin", BRANCH, cwd=other)
        return sha

    def hook(self, folder, name, script):
        path = self.write(os.path.join(folder, "hooks", name), "#!/bin/sh\n" + script + "\n")
        os.chmod(path, 0o755)
        return path


class RemoveTest(RemoveBase):
    def test_everything_of_the_issue_is_removed_and_nothing_else(self):
        self.start()
        self.assertEqual(self.gm("start", "5", "other").code, 0)
        head = self.git("rev-parse", "HEAD")
        base = self.git("rev-parse", self.BASE, cwd=self.origin)
        r = self.remove()
        self.assertEqual((r.code, r.out, r.err), (0, "removed %s\n" % BRANCH, ""), r)
        self.assert_removed()
        self.assertEqual(self.git("rev-parse", "HEAD"), head)
        self.assertEqual(self.git("rev-parse", self.BASE, cwd=self.origin), base)
        self.assertTrue(self.has("issue_5_other"))
        self.assertTrue(self.has("issue_5_other", cwd=self.origin))

    def test_json_and_run_from_the_worktree(self):
        sha = self.start()
        r = self.remove("--json", cwd=self.path)
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.json(), {"rama": BRANCH, "sha": sha, "rama_remota_borrada": True})
        self.assert_removed()

    def test_keep_the_remote_branch_without_talking_to_origin(self):
        sha = self.start()
        theirs = self.commit_in_origin()
        self.git("remote", "set-url", "origin", os.path.join(self.tmp, "no-such"))
        r = self.remove("--conservar-remota", "--json")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.json(), {"rama": BRANCH, "sha": sha, "rama_remota_borrada": False})
        self.assertFalse(self.has(BRANCH))
        self.assertFalse(os.path.exists(self.path))
        self.assertEqual(self.git("rev-parse", BRANCH, cwd=self.origin), theirs)

    def test_remote_branch_that_is_not_there_is_not_an_error(self):
        self.start()
        self.git("branch", "-q", "-D", BRANCH, cwd=self.origin)
        r = self.remove("--json")
        self.assertEqual((r.code, r.err), (0, ""), r)
        self.assertFalse(r.json()["rama_remota_borrada"])
        self.assert_removed()

    def test_remote_branch_behind_the_local_one_is_deleted(self):
        self.start()
        self.git("push", "-q", "origin", BRANCH)
        self.commit("more", "more\n", "more", cwd=self.path)
        self.assertEqual(self.remove().code, 0)
        self.assert_removed()

    def test_commits_only_in_origin_are_12(self):
        self.start()
        self.commit_in_origin()
        self.assertIn("--conservar-remota", self.assert_refused(12).err)
        # Also when they are fetched already.
        self.git("fetch", "-q", "origin")
        self.assert_refused(12)

    def test_remote_branch_moved_while_removing_is_12_and_the_local_one_is_kept(self):
        self.start()
        other = os.path.join(self.tmp, "other")
        self.git("clone", "-q", "-b", BRANCH, self.origin, other, cwd=self.tmp)
        self.commit("theirs", "theirs\n", "theirs", cwd=other)
        shim = os.path.join(self.tmp, "shim", "git")
        self.write(
            shim,
            '#!/bin/bash\n"%s" "$@"\nrc=$?\n'
            '[[ " $* " == *" worktree remove "* ]] && "%s" -C "%s" push -q origin %s\nexit $rc\n'
            % (shutil.which("git"), shutil.which("git"), other, BRANCH),
        )
        os.chmod(shim, 0o755)
        r = self.remove(env={"PATH": os.path.dirname(shim) + os.pathsep + self.env["PATH"]})
        self.assertEqual(r.code, 12, r)
        self.assertTrue(self.has(BRANCH))
        self.assertEqual(self.git("rev-parse", BRANCH, cwd=self.origin), self.git("rev-parse", "HEAD", cwd=other))

    def test_untracked_or_changed_files_are_15(self):
        self.start()
        self.write(os.path.join(self.path, "loose"), "x\n")
        self.assertIn("loose", self.assert_refused(15).err)
        # git alone would delete them with this setting.
        self.git("config", "status.showUntrackedFiles", "no")
        self.assert_refused(15)
        os.remove(os.path.join(self.path, "loose"))
        self.write(os.path.join(self.path, "mine"), "changed\n")
        self.assert_refused(15, "--conservar-remota")

    def test_ignored_files_do_not_stop_it(self):
        self.start()
        self.write(os.path.join(self.repo, ".git", "info", "exclude"), "*.log\n")
        self.write(os.path.join(self.path, "x.log"), "x\n")
        self.assertEqual(self.remove().code, 0)
        self.assert_removed()

    def test_locked_worktree_is_1_and_nothing_is_removed(self):
        self.start()
        self.git("worktree", "lock", self.path)
        self.assert_refused(1)

    def test_server_that_does_not_delete_keeps_the_local_branch(self):
        self.start()
        hook = self.hook(self.origin, "update", "echo protected; exit 1")
        r = self.remove()
        self.assertEqual((r.code, r.out), (1, ""), r)
        self.assertIn("protected", r.err)
        self.assertTrue(self.has(BRANCH))
        self.assertTrue(self.has(BRANCH, cwd=self.origin))
        os.remove(hook)
        self.assertEqual(self.remove().code, 0)
        self.assert_removed()

    def test_without_origin(self):
        self.start()
        self.git("remote", "set-url", "origin", os.path.join(self.tmp, "no-such"))
        self.assert_refused(4)
        self.git("remote", "remove", "origin")
        self.assert_refused(3)
        self.assertEqual(self.remove("--conservar-remota").code, 0)
        self.assertFalse(self.has(BRANCH))

    def test_usage_and_not_found(self):
        for args in (["remove"], ["remove", "12", "13"], ["remove", "x"], ["remove", "12", "--force"]):
            r = self.gm(*args)
            self.assertEqual(r.code, 2, (args, r))
        r = self.remove()
        self.assertEqual((r.code, r.out), (3, ""), r)


class RemoveProtectedTest(RemoveBase):
    """The base branch and the branches in use are never removed."""

    def test_base_branch_in_a_worktree(self):
        self.git("switch", "-q", "-c", "other")
        self.git("worktree", "add", "-q", os.path.join(self.tmp, "app-wt-12"), self.BASE)
        self.git("branch", "-q", "-m", self.BASE, "release-12")
        self.assertIn("base branch", self.assert_refused(2, "--base", "release-12").err)

    def test_branch_of_the_main_folder(self):
        self.start()
        self.git("worktree", "remove", self.path)
        self.git("switch", "-q", BRANCH)
        self.assertIn(self.repo, self.assert_refused(1).err)

    def test_branch_of_the_main_folder_and_of_the_worktree(self):
        self.start()
        self.git("switch", "-q", "--ignore-other-worktrees", BRANCH)
        self.assert_refused(1)

    def test_branch_being_rebased_in_the_main_folder(self):
        self.start()
        self.git("worktree", "remove", self.path)
        self.git("switch", "-q", BRANCH)
        self.git("-c", "sequence.editor=sed -i s/^pick/edit/", "rebase", "-q", "-i", self.BASE)
        self.assertEqual(self.git("branch", "--show-current"), "")
        self.assertIn("in use", self.assert_refused(1).err)

    def test_branch_being_bisected_in_the_main_folder(self):
        self.start()
        self.git("worktree", "remove", self.path)
        self.git("switch", "-q", BRANCH)
        self.git("bisect", "start")
        self.git("switch", "-q", "--detach")
        self.assertIn("in use", self.assert_refused(1).err)

    def test_branch_in_a_folder_of_another_name(self):
        self.start()
        self.git("worktree", "move", self.path, os.path.join(self.tmp, "elsewhere"))
        self.assert_refused(1)


class RemoveRepeatTest(RemoveBase):
    """`remove` run again after it was cut."""

    def test_after_the_worktree_is_gone(self):
        sha = self.start()
        self.git("worktree", "remove", self.path)
        r = self.remove("--json")
        self.assertEqual(r.json(), {"rama": BRANCH, "sha": sha, "rama_remota_borrada": True}, r)
        self.assert_removed()
        self.assertEqual(self.remove().code, 3)

    def test_after_the_remote_branch_is_gone(self):
        self.start()
        self.git("worktree", "remove", self.path)
        self.git("push", "-q", "origin", "--delete", BRANCH)
        self.assertEqual(self.remove().code, 0)
        self.assert_removed()

    def test_commits_only_in_origin_are_still_12(self):
        self.start()
        self.git("worktree", "remove", self.path)
        self.commit_in_origin()
        self.assert_refused(12)

    def test_folder_of_the_worktree_deleted_by_hand(self):
        self.start()
        shutil.rmtree(self.path)
        r = self.remove()
        self.assertEqual(r.code, 0, r)
        self.assert_removed()

    def test_branch_never_pushed_or_of_another_name_is_left_alone(self):
        self.git("branch", "-q", "--no-track", "issue_12_try", self.BASE)
        self.git("branch", "-q", "release-12", self.BASE)
        self.git("push", "-q", "-u", "origin", "release-12")
        self.git("branch", "-q", "issue_120_x", self.BASE)
        self.git("push", "-q", "-u", "origin", "issue_120_x")
        self.assertIn("issue_12_try", self.assert_refused(3).err)

    def test_several_branches_are_2(self):
        for name in ("issue_12_a", "issue_12_b"):
            self.git("branch", "-q", name, self.BASE)
            self.git("push", "-q", "-u", "origin", name)
        self.assertIn("issue_12_b", self.assert_refused(2).err)


if __name__ == "__main__":
    unittest.main()
