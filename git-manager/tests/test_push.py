"""Tests of `push`: sending the branch of an issue to origin, and how a failed push is classified."""

import os
import shutil
import unittest

import gitrepo

BRANCH = "issue_12_login"


class PushTest(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        self.path = os.path.join(self.tmp, "app-wt-" + BRANCH)
        r = self.gm("start", "12", "login")
        self.assertEqual(r.code, 0, r)

    # -- helpers ------------------------------------------------------------

    def push(self, *args, **kwargs):
        return self.gm("push", "12", *args, **kwargs)

    def work(self, name="mine"):
        """A commit on the issue branch; returns its SHA."""
        return self.commit(name, name + "\n", name, cwd=self.path)

    def pushed(self):
        return self.git("rev-parse", BRANCH, cwd=self.origin)

    def upstream(self):
        return self.git("rev-parse", "--abbrev-ref", BRANCH + "@{upstream}")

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

    def assert_refused(self, code):
        """Runs `push`, which must fail with CODE leaving origin as it was."""
        before = self.pushed()
        r = self.push()
        self.assertEqual((r.code, r.out), (code, ""), r)
        self.assertIn("git-manager.sh: error: git push failed", r.err)
        self.assertEqual(self.pushed(), before)
        return r

    # -- what is sent -------------------------------------------------------

    def test_commits_are_pushed(self):
        sha = self.work()
        self.write(os.path.join(self.path, "loose"), "not committed\n")
        r = self.push(cwd=self.path)
        self.assertEqual((r.code, r.out, r.err), (0, "pushed %s\n" % BRANCH, ""), r)
        self.assertEqual(self.pushed(), sha)
        self.assertEqual(self.git("status", "--porcelain", cwd=self.path), "?? loose")

    def test_json(self):
        sha = self.work()
        r = self.push("--json")
        self.assertEqual(r.json(), {"rama": BRANCH, "sha": sha, "subida": True}, r)
        r = self.push("--json")
        self.assertEqual(r.json(), {"rama": BRANCH, "sha": sha, "subida": False}, r)

    def test_origin_already_has_it(self):
        # Not even a server that refuses everything is asked.
        self.hook(self.origin, "pre-receive", "exit 1")
        r = self.push()
        self.assertEqual((r.code, r.out, r.err), (0, "nothing to push\n", ""), r)

    def test_upstream_is_set_also_with_nothing_to_send(self):
        self.git("branch", "--unset-upstream", BRANCH)
        r = self.push()
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.upstream(), "origin/" + BRANCH)

    def test_branch_that_is_not_in_origin_is_created_with_its_upstream(self):
        self.git("push", "-q", "origin", "--delete", BRANCH)
        self.git("branch", "--unset-upstream", BRANCH)
        sha = self.work()
        r = self.push()
        self.assertEqual((r.code, r.out), (0, "pushed %s\n" % BRANCH), r)
        self.assertEqual((self.pushed(), self.upstream()), (sha, "origin/" + BRANCH))

    def test_folder_of_the_worktree_deleted_by_hand(self):
        sha = self.work()
        shutil.rmtree(self.path)
        r = self.push()
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.pushed(), sha)

    # -- failures -------------------------------------------------------------

    def test_not_a_fast_forward_is_12(self):
        self.other_commit("theirs")
        self.work()
        self.assertIn("fetch first", self.assert_refused(12).err)
        self.git("fetch", "-q")
        self.assertIn("non-fast-forward", self.assert_refused(12).err)

    def test_branch_behind_origin_is_12(self):
        self.other_commit("theirs")
        self.assert_refused(12)

    def test_another_push_in_between_is_12(self):
        self.work()
        # The branch moves in origin after it has said where it was.
        self.commit("new", "new\n", "base")
        self.git("push", "-q", "origin", self.BASE)
        self.hook(
            self.origin,
            "pre-receive",
            "env -u GIT_QUARANTINE_PATH git update-ref refs/heads/%s refs/heads/%s" % (BRANCH, self.BASE),
        )
        r = self.push()
        self.assertEqual(r.code, 12, r)
        self.assertIn("cannot lock ref", r.err)

    def test_server_hook_is_1_with_its_lines(self):
        self.work()
        # Whatever the hook says, it is still a refusal of the server.
        self.hook(
            self.origin,
            "pre-receive",
            "echo 'GH006: protected branch, permission denied'\n"
            "echo '! [rejected] x -> x (fetch first)'\n"
            "echo 'fatal: unable to access'\n"
            "exit 1",
        )
        r = self.assert_refused(1)
        for line in ("remote: GH006: protected branch, permission denied", "remote: fatal: unable to access"):
            self.assertIn(line, r.err)
        self.assertIn("[remote rejected]", r.err)

    def test_local_pre_push_hook_is_1(self):
        self.work()
        self.hook(os.path.join(self.repo, ".git"), "pre-push", "echo 'test: connection refused' >&2\nexit 1")
        self.assertIn("test: connection refused", self.assert_refused(1).err)

    def test_push_that_cannot_reach_origin_is_4(self):
        self.work()
        self.git("config", "remote.origin.pushurl", os.path.join(self.tmp, "no-such"))
        self.assert_refused(4)

    def test_origin_that_cannot_be_reached_is_4(self):
        self.git("remote", "set-url", "origin", os.path.join(self.tmp, "no-such"))
        r = self.push()
        self.assertEqual(r.code, 4, r)

    def test_no_origin_is_3(self):
        self.git("remote", "remove", "origin")
        r = self.push()
        self.assertEqual(r.code, 3, r)

    def test_usage_and_not_found(self):
        for args in ([], ["12", "13"], ["12", "--force"], ["x"]):
            r = self.gm("push", *args)
            self.assertEqual(r.code, 2, (args, r))
        r = self.gm("push", "99")
        self.assertEqual(r.code, 3, r)


class PushCodeTest(gitrepo.RepoTest):
    """The failures of a real remote, from what git prints with them."""

    def assert_code(self, code, *lines):
        r = self.driver("push-code", "\n".join(lines))
        self.assertEqual(r.out, "%d\n" % code, (lines, r))

    def test_network_and_authentication_are_4(self):
        url = "'https://github.com/o/r.git/'"
        self.assert_code(4, "fatal: unable to access %s: Could not resolve host: github.com" % url)
        self.assert_code(4, "remote: Permission to o/r.git denied to u.", "fatal: unable to access %s: 403" % url)
        self.assert_code(4, "remote: Invalid username or password.", "fatal: Authentication failed for " + url)
        self.assert_code(4, "git@github.com: Permission denied (publickey).", "fatal: Could not read from remote repository.")
        self.assert_code(4, "error: RPC failed; HTTP 502 curl 22", "error: failed to push some refs to " + url)
        self.assert_code(4, "fatal: the remote end hung up unexpectedly")
        self.assert_code(4, "fatal: early EOF")

    def test_refusals(self):
        refused = " ! [remote rejected] x -> x (protected branch hook declined)"
        self.assert_code(1, "remote: error: GH006: Protected branch update failed.", refused)
        self.assert_code(12, " ! [rejected]        x -> x (fetch first)", "error: failed to push some refs to 'o'")
        self.assert_code(12, " ! [rejected]        x -> x (non-fast-forward)")
        self.assert_code(12, " ! [remote rejected] x -> x (cannot lock ref 'refs/heads/x': is at 1 but expected 2)")

    def test_anything_else_is_1(self):
        self.assert_code(1, "permission denied by my pre-push", "error: failed to push some refs to 'o'")


if __name__ == "__main__":
    unittest.main()
