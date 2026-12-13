"""Tests of `close`: squash of the branch of an issue into the base branch, and cleanup."""

import glob
import os
import shutil
import subprocess
import unittest

import gitrepo

BRANCH = "issue_12_login"
MESSAGE = "feat(#12):Login"


class CloseBase(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        # Its own TMPDIR: what is left of the temporary worktrees can be seen.
        self.scratch = os.path.join(self.tmp, "scratch")
        os.mkdir(self.scratch)
        self.env["TMPDIR"] = self.scratch
        self.path = os.path.join(self.tmp, "app-wt-" + BRANCH)

    # -- helpers ------------------------------------------------------------

    def start(self, *files):
        r = self.gm("start", "12", "login")
        self.assertEqual(r.code, 0, r)
        for name in files or ("mine",):
            self.commit(name, name + "\n", "work " + name, cwd=self.path)

    def close(self, *args, message=MESSAGE, **kwargs):
        return self.gm("close", "12", "-m", message, *args, **kwargs)

    def base(self):
        return self.git("rev-parse", self.BASE, cwd=self.origin)

    def has(self, ref, cwd=None):
        return self.git("for-each-ref", "refs/heads/" + ref, cwd=cwd) != ""

    def show(self, rev, cwd=None):
        return self.git("show", rev, cwd=cwd or self.origin)

    def worktrees(self):
        out = self.git("worktree", "list", "--porcelain")
        return [line[9:] for line in out.split("\n") if line.startswith("worktree ")]

    def other_clone(self, branch):
        other = os.path.join(self.tmp, "other-" + branch)
        if not os.path.exists(other):
            self.git("clone", "-q", "-b", branch, self.origin, other, cwd=self.tmp)
        return other

    def other_commit(self, name, branch=None):
        """A commit on a branch of origin made in another clone; returns its SHA."""
        branch = branch or self.BASE
        other = self.other_clone(branch)
        sha = self.commit(name, name + "\n", name, cwd=other)
        self.git("push", "-q", "origin", branch, cwd=other)
        return sha

    def hook(self, folder, name, script):
        path = self.write(os.path.join(folder, "hooks", name), "#!/bin/sh\n" + script + "\n")
        os.chmod(path, 0o755)
        return path

    def assert_no_temp(self):
        self.assertEqual(glob.glob(os.path.join(self.scratch, "git-manager-close.*")), [])
        self.assertNotIn(self.scratch, " ".join(self.worktrees()))

    def assert_refused(self, code, *args, **kwargs):
        """`close` fails with CODE publishing and removing nothing."""
        before = self.base()
        r = self.close(*args, **kwargs)
        self.assertEqual((r.code, r.out), (code, ""), r)
        self.assertIn("git-manager.sh: error: ", r.err)
        self.assertEqual(self.base(), before)
        self.assertTrue(os.path.isdir(self.path))
        self.assertTrue(self.has(BRANCH))
        self.assert_no_temp()
        return r

    def assert_closed(self, squash):
        """SQUASH is in the base branch of origin and nothing of the issue is left."""
        self.git("merge-base", "--is-ancestor", squash, self.BASE, cwd=self.origin)
        self.assertFalse(self.has(BRANCH))
        self.assertFalse(self.has(BRANCH, cwd=self.origin))
        self.assertFalse(os.path.exists(self.path))
        # A SIGKILL cannot be trapped: the temporary worktree of a cut run may stay.
        self.assertEqual([path for path in self.worktrees() if not path.startswith(self.scratch)], [self.repo])


class CloseTest(CloseBase):
    def test_squash_is_published_and_everything_is_removed(self):
        self.start("one", "two")
        before = self.base()
        r = self.close()
        self.assertEqual((r.code, r.err), (0, ""), r)
        squash = r.out.strip()
        self.assertEqual(self.base(), squash)
        self.assertEqual(self.git("log", "--format=%P %s", "-1", squash, cwd=self.origin), before + " " + MESSAGE)
        self.assertEqual(self.show(squash + ":one"), "one")
        self.assertEqual(self.show(squash + ":two"), "two")
        self.assert_closed(squash)
        self.assert_no_temp()
        self.assertEqual(self.git("rev-parse", "HEAD"), squash)
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertNotIn(BRANCH, self.git("config", "--list"))

    def test_json_and_run_from_the_worktree(self):
        self.start()
        r = self.close("--json", cwd=self.path)
        self.assertEqual(r.code, 0, r)
        self.assertEqual(
            r.json(),
            {"squash": self.base(), "rama": BRANCH, "rama_remota_borrada": True, "base_local_actualizada": True},
        )
        self.assert_closed(self.base())

    def test_commits_not_pushed_go_too(self):
        self.start()
        self.assertNotEqual(self.git("rev-parse", BRANCH), self.git("rev-parse", BRANCH, cwd=self.origin))
        r = self.close()
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.show(r.out.strip() + ":mine"), "mine")

    # -- what stops it --------------------------------------------------------

    def test_dirty_worktree_is_15(self):
        self.start()
        self.write(os.path.join(self.path, "loose"), "x\n")
        self.assertIn("loose", self.assert_refused(15).err)
        self.assertNotEqual(self.git("rev-parse", BRANCH), self.git("rev-parse", BRANCH, cwd=self.origin))

    def test_merge_half_done_is_15(self):
        self.start()
        self.git("switch", "-q", "-c", "side", self.BASE)
        self.commit("side", "side\n", "side")
        self.git("switch", "-q", self.BASE)
        self.git("merge", "-q", "--no-commit", "-s", "ours", "side", cwd=self.path)
        self.assertIn("merge is half done", self.assert_refused(15).err)

    def test_base_not_inside_is_11(self):
        self.start()
        self.other_commit("theirs")
        self.assertIn("update 12", self.assert_refused(11).err)

    def test_branch_of_origin_ahead_is_12(self):
        self.start()
        self.git("push", "-q", "origin", BRANCH)
        self.other_commit("theirs", BRANCH)
        self.assert_refused(12)

    def test_push_rejected_because_somebody_pushed_before_is_12(self):
        self.start()
        other = self.other_clone(self.BASE)
        self.commit("theirs", "theirs\n", "theirs", cwd=other)
        r = self.close("--verificar", "git -C '%s' push -q origin %s" % (other, self.BASE))
        self.assertEqual((r.code, r.out), (12, ""), r)
        self.assertIn("run update 12", r.err)
        self.assertEqual(self.base(), self.git("rev-parse", "HEAD", cwd=other))
        self.assertTrue(os.path.isdir(self.path))
        self.assert_no_temp()
        # The caller updates and runs it again.
        self.assertEqual(self.gm("update", "12").code, 0)
        r = self.close()
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.show(r.out.strip() + ":theirs"), "theirs")
        self.assert_closed(r.out.strip())

    def test_refusal_of_the_server_is_1(self):
        self.start()
        self.hook(self.origin, "update", 'case $1 in */%s) echo protected; exit 1 ;; esac' % self.BASE)
        self.assertIn("protected", self.assert_refused(1).err)

    def test_nothing_to_merge_is_14(self):
        self.assertEqual(self.gm("start", "12", "login").code, 0)
        self.assert_refused(14)
        extra = self.write("extra", "x\n")
        self.assert_refused(14, "--fichero", "extra=" + extra)

    def test_hook_that_fails_the_commit_is_1(self):
        self.start()
        self.hook(os.path.join(self.repo, ".git"), "commit-msg", "echo bad message >&2; exit 1")
        self.assertIn("bad message", self.assert_refused(1).err)

    def test_usage(self):
        self.start()
        for args in (
            ["12"],
            ["-m", "x"],
            ["12", "-m", " "],
            ["12", "-m", "a", "-m", "b"],
            ["12", "-m", "x", "--force"],
            ["12", "-m", "x", "--fichero", "a"],
            ["12", "-m", "x", "--fichero", "a="],
            ["12", "-m", "x", "--verificar", ""],
        ):
            r = self.gm("close", *args)
            self.assertEqual(r.code, 2, (args, r))
        r = self.gm("close", "99", "-m", "x")
        self.assertEqual(r.code, 3, r)

    # -- verification -----------------------------------------------------------

    def test_verification_that_fails_is_13_and_nothing_is_published(self):
        self.start()
        r = self.assert_refused(13, "--verificar", "echo checking; echo broken >&2; touch junk; exit 7")
        for text in ("checking", "broken", "code 7"):
            self.assertIn(text, r.err)

    def test_verification_runs_on_the_squash(self):
        self.start()
        seen = os.path.join(self.tmp, "seen")
        command = (
            'test "$PWD" = "$GIT_MANAGER_WORKTREE" && test "$(git rev-parse HEAD)" = "$GIT_MANAGER_SQUASH"'
            ' && test -f mine && env >"%s"' % seen
        )
        r = self.close("--verificar", command, env={"GIT_MANAGER_TOKEN": "s3cret"})
        self.assertEqual((r.code, r.err.count("s3cret")), (0, 0), r)
        with open(seen) as file:
            env = file.read()
        self.assertNotIn("s3cret", env)
        self.assertNotIn("GIT_CONFIG_KEY", env)
        self.assertIn("GIT_MANAGER_SQUASH=" + r.out.strip(), env)

    def test_what_the_verification_changes_is_not_published(self):
        self.start()
        command = "echo changed >mine; echo new >new; git add -A; git commit -qm sneaked; echo more >>mine"
        r = self.close("--verificar", command)
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.base(), r.out.strip())
        self.assertEqual(self.show(r.out.strip() + ":mine"), "mine")
        self.assertNotIn("new", self.git("ls-tree", "--name-only", self.base(), cwd=self.origin).split())
        self.assert_no_temp()

    def test_commit_made_in_the_issue_while_closing_is_16(self):
        self.start()
        command = "cd '%s' && echo late >late && git add late && git commit -qm late" % self.path
        r = self.close("--verificar", command)
        self.assertEqual((r.code, r.out), (16, "late\n"), r)
        self.assertEqual(self.show(BRANCH + ":late", cwd=self.repo), "late")
        self.assertTrue(os.path.isdir(self.path))
        self.assertTrue(self.has(BRANCH, cwd=self.origin))

    def test_file_left_in_the_issue_while_closing_is_15_and_it_can_be_repeated(self):
        self.start()
        loose = os.path.join(self.path, "loose")
        r = self.close("--verificar", "touch '%s'" % loose)
        self.assertEqual((r.code, r.out), (15, ""), r)
        self.assertIn("loose", r.err)
        squash = self.base()
        self.assertTrue(os.path.exists(loose))
        self.assertTrue(self.has(BRANCH, cwd=self.origin))
        os.remove(loose)
        r = self.close()
        self.assertEqual((r.code, r.out), (0, squash + "\n"), r)
        self.assert_closed(squash)

    def test_commit_changed_by_a_hook_is_16_and_nothing_is_removed(self):
        self.start()
        self.hook(os.path.join(self.repo, ".git"), "pre-commit", "echo hook >hooked; git add hooked")
        r = self.close("--json")
        self.assertEqual(r.code, 16, r)
        self.assertEqual(r.json(), {"squash": self.base(), "ficheros": ["hooked"]})
        self.assertTrue(os.path.isdir(self.path))
        self.assertTrue(self.has(BRANCH))
        self.assertTrue(self.has(BRANCH, cwd=self.origin))
        self.assert_no_temp()
        # It is not taken for published: again, nothing is removed.
        r = self.close()
        self.assertEqual(r.code, 11, r)
        self.assertTrue(self.has(BRANCH))

    def test_signals_leave_no_temporary_worktree(self):
        self.start()
        before = self.base()
        for signal, code in (("TERM", 143), ("INT", 130), ("HUP", 129)):
            proc = subprocess.run(
                [gitrepo.COMMAND, "close", "12", "-m", MESSAGE, "--verificar", "kill -%s 0; sleep 5" % signal],
                cwd=self.repo, env=self.env, capture_output=True, text=True, timeout=60, start_new_session=True,
            )
            self.assertEqual(proc.returncode, code, (signal, proc.stderr))
            self.assertEqual(self.base(), before)
            self.assert_no_temp()
            self.assertTrue(os.path.isdir(self.path))

    # -- extra files ------------------------------------------------------------

    def test_extra_files_are_in_the_squash(self):
        self.write(".gitignore", "*.log\n")
        self.git("add", ".gitignore")
        self.git("commit", "-q", "-m", "ignore")
        self.git("push", "-q", "origin", self.BASE)
        self.start()
        here = os.path.join(self.tmp, "here")
        self.write(os.path.join(here, "data.txt"), "data\n")
        tool = self.write(os.path.join(here, "a=b"), "tool\n")
        os.chmod(tool, 0o755)
        r = self.close(
            "--fichero", "telemetry/12/run.log=data.txt", "--fichero=README.md=" + tool,
            "--repo", self.repo, cwd=here,
        )
        self.assertEqual((r.code, r.err), (0, ""), r)
        squash = r.out.strip()
        self.assertEqual(self.show(squash + ":telemetry/12/run.log"), "data")
        self.assertEqual(self.show(squash + ":README.md"), "tool")
        self.assertEqual(self.show(squash + ":mine"), "mine")
        self.assert_closed(squash)

    def test_destination_out_of_the_repository_is_2(self):
        self.start()
        source = self.write("source", "x\n")
        os.remove(source)
        source = self.write(os.path.join(self.tmp, "source"), "x\n")
        for dest in (
            "/etc/x", "../x", "a/../../x", "a/..", "..", ".", "./x", "a//x", "a/", "C:/x", "a\\..\\x",
            ".git/config", ".GIT/x", "a/.git/x", ".git./x", "git~1/x",
        ):
            r = self.close("--fichero", dest + "=" + source)
            self.assertEqual(r.code, 2, (dest, r))
        self.assertTrue(os.path.isdir(self.path))

    def test_destination_through_a_symbolic_link_is_2(self):
        outside = os.path.join(self.tmp, "outside")
        os.mkdir(outside)
        self.write(os.path.join(outside, "file"), "safe\n")
        self.start()
        os.symlink(outside, os.path.join(self.path, "dir"))
        os.symlink(os.path.join(outside, "file"), os.path.join(self.path, "link"))
        self.git("add", "dir", "link", cwd=self.path)
        self.git("commit", "-q", "-m", "links", cwd=self.path)
        source = self.write(os.path.join(self.tmp, "source"), "x\n")
        for dest in ("dir/new", "dir/file", "link", "dir", "mine/x"):
            r = self.assert_refused(2, "--fichero", dest + "=" + source)
            self.assertIn("--fichero", r.err)
        self.assertEqual(os.listdir(outside), ["file"])
        with open(os.path.join(outside, "file")) as file:
            self.assertEqual(file.read(), "safe\n")

    def test_missing_source_is_3_before_anything(self):
        self.start()
        pushed = self.git("rev-parse", BRANCH, cwd=self.origin)
        self.assert_refused(3, "--fichero", "x=" + os.path.join(self.tmp, "no-such"))
        self.assertEqual(self.git("rev-parse", BRANCH, cwd=self.origin), pushed)

    # -- the main folder ----------------------------------------------------------

    def assert_base_not_updated(self):
        head = self.git("rev-parse", "HEAD")
        status = self.git("status", "--porcelain")
        r = self.close("--json")
        self.assertEqual(r.code, 0, r)
        self.assertFalse(r.json()["base_local_actualizada"], r)
        self.assertIn("warning: %s of the main folder is not updated" % self.BASE, r.err)
        self.assertEqual((self.git("rev-parse", "HEAD"), self.git("status", "--porcelain")), (head, status))
        self.assert_closed(r.json()["squash"])

    def test_dirty_main_folder_is_not_touched(self):
        self.start()
        self.write("loose", "x\n")
        self.assert_base_not_updated()

    def test_main_folder_on_another_branch_is_not_touched(self):
        self.start()
        self.git("switch", "-q", "-c", "other")
        self.assert_base_not_updated()

    def test_diverged_base_is_not_touched(self):
        self.start()
        self.commit("local", "local\n", "local")
        self.assert_base_not_updated()

    def test_ignored_file_that_would_be_written_over_is_kept(self):
        self.start()
        self.write(os.path.join(".git", "info", "exclude"), "mine\n")
        self.write("mine", "precious\n")
        self.assert_base_not_updated()
        with open(os.path.join(self.repo, "mine")) as file:
            self.assertEqual(file.read(), "precious\n")

    # -- hooks --------------------------------------------------------------------

    def test_pushes_run_in_the_worktree_of_what_is_pushed(self):
        log = os.path.join(self.tmp, "pushes")
        hook = self.write(".githooks/pre-push", '#!/bin/sh\npwd >>"%s"\n' % log)
        os.chmod(hook, 0o755)
        self.git("add", ".githooks")
        self.git("commit", "-q", "-m", "hook")
        self.git("push", "-q", "origin", self.BASE)
        self.git("config", "core.hooksPath", ".githooks")

        def pushed_from():
            with open(log) as file:
                folders = file.read().split()
            os.remove(log)
            return folders

        self.assertEqual(self.gm("start", "12", "login").code, 0)
        self.assertEqual(pushed_from(), [self.path])
        self.commit("mine", "mine\n", "mine", cwd=self.path)
        self.assertEqual(self.gm("push", "12").code, 0)
        self.assertEqual(pushed_from(), [self.path])
        self.other_commit("theirs")
        self.assertEqual(self.gm("update", "12").code, 0)
        self.assertEqual(pushed_from(), [self.path])
        self.commit("more", "more\n", "more", cwd=self.path)
        self.assertEqual(self.close().code, 0)
        folders = pushed_from()
        # The branch, the squash and the deletion of the branch.
        self.assertEqual((len(folders), folders[0], folders[2]), (3, self.path, self.path), folders)
        self.assertTrue(folders[1].startswith(self.scratch + os.sep), folders)


class RepeatTest(CloseBase):
    """`close` cut at any step and run again. The cut is a SIGKILL right after a git command."""

    def setUp(self):
        super().setUp()
        shim = os.path.join(self.tmp, "shim", "git")
        self.write(
            shim,
            '#!/bin/bash\n"%s" "$@"\nrc=$?\n[[ " $* " == *"$CUT_AFTER"* ]] && kill -KILL 0\nexit $rc\n'
            % shutil.which("git"),
        )
        os.chmod(shim, 0o755)
        self.shim = os.path.dirname(shim)

    def cut(self, after, *args):
        """Runs `close`, killed after the first git command whose arguments have AFTER."""
        env = dict(self.env, CUT_AFTER=after, PATH=self.shim + os.pathsep + self.env["PATH"])
        proc = subprocess.run(
            [gitrepo.COMMAND, "close", "12", "-m", MESSAGE, *args],
            cwd=self.repo, env=env, capture_output=True, text=True, timeout=60, start_new_session=True,
        )
        self.assertEqual(proc.returncode, -9, (after, proc.stdout, proc.stderr))

    def cut_after_push(self):
        self.start()
        self.cut(":refs/heads/%s " % self.BASE)
        return self.base()

    def cut_after_worktree(self):
        self.start()
        self.cut(" worktree remove %s " % self.path)
        self.assertFalse(os.path.exists(self.path))
        self.assertTrue(self.has(BRANCH))
        return self.base()

    def test_cut_at_every_step(self):
        steps = [
            " --set-upstream ",
            " worktree add ",
            " merge --squash ",
            " commit --quiet ",
            ":refs/heads/%s " % self.BASE,
            " --delete ",
            " worktree remove {path} ",
        ]
        for number, step in enumerate(steps):
            with self.subTest(step=step):
                if number:
                    self.tearDown()
                    self.doCleanups()
                    self.setUp()
                before = self.base()
                self.start()
                self.cut(step.format(path=self.path))
                r = self.close()
                self.assertEqual(r.code, 0, r)
                squash = r.out.strip()
                self.assertEqual(self.base(), squash)
                self.assertEqual(self.git("rev-list", "--count", before + ".." + squash, cwd=self.origin), "1")
                self.assertEqual(self.show(squash + ":mine"), "mine")
                self.assertFalse(self.has(BRANCH))
                self.assertFalse(self.has(BRANCH, cwd=self.origin))
                self.assertFalse(os.path.exists(self.path))

    def test_cut_after_the_local_branch_is_deleted(self):
        self.start()
        self.cut(" update-ref -d ")
        squash = self.base()
        r = self.close()
        self.assertEqual(r.code, 3, r)
        self.assertEqual(self.base(), squash)

    def test_repeat_after_a_cut_after_the_push(self):
        squash = self.cut_after_push()
        self.other_commit("theirs")
        r = self.close("--json")
        self.assertEqual(
            r.json(),
            {"squash": squash, "rama": BRANCH, "rama_remota_borrada": True, "base_local_actualizada": True},
            r,
        )
        self.assertEqual(self.git("rev-parse", "HEAD"), self.base())
        self.assert_closed(squash)

    def test_remote_branch_that_has_moved_is_not_deleted(self):
        squash = self.cut_after_push()
        theirs = self.other_commit("theirs", BRANCH)
        r = self.close("--json")
        self.assertEqual(r.code, 0, r)
        self.assertEqual((r.json()["squash"], r.json()["rama_remota_borrada"]), (squash, False))
        self.assertIn("has moved in origin", r.err)
        self.assertEqual(self.git("rev-parse", BRANCH, cwd=self.origin), theirs)
        self.assertFalse(self.has(BRANCH))

    def test_work_added_after_the_cut_is_not_lost(self):
        self.cut_after_push()
        late = self.commit("late", "late\n", "late", cwd=self.path)
        r = self.close()
        self.assertEqual(r.code, 11, r)
        self.assertEqual(self.git("rev-parse", BRANCH), late)
        self.assertTrue(os.path.isdir(self.path))

    def test_extra_file_does_not_hide_the_published_squash(self):
        self.start()
        source = self.write(os.path.join(self.tmp, "source"), "x\n")
        self.cut(":refs/heads/%s " % self.BASE, "--fichero", "extra=" + source)
        squash = self.base()
        os.remove(source)
        r = self.close("--fichero", "extra=" + source)
        self.assertEqual((r.code, r.out), (0, squash + "\n"), r)
        self.assert_closed(squash)

    def test_folder_of_the_worktree_deleted_by_hand(self):
        self.cut_after_push()
        shutil.rmtree(self.path)
        r = self.close()
        self.assertEqual(r.code, 0, r)
        self.assert_closed(r.out.strip())
        # Not published yet: the folder is needed.
        self.assertEqual(self.gm("start", "12", "login").code, 0)
        self.commit("again", "again\n", "again", cwd=self.path)
        shutil.rmtree(self.path)
        r = self.close(message="feat(#12):Again")
        self.assertEqual(r.code, 3, r)
        self.assertTrue(self.has(BRANCH))

    def test_configuration_left_by_a_cut_does_not_stop_a_new_branch(self):
        self.start()
        self.cut(" update-ref -d ")
        self.assertEqual(self.gm("start", "12", "login").code, 0)
        self.assertTrue(self.has(BRANCH, cwd=self.origin))

    def test_cut_after_the_worktree_needs_the_same_message(self):
        squash = self.cut_after_worktree()
        r = self.close(message="feat(#12):Other")
        self.assertEqual(r.code, 3, r)
        self.assertTrue(self.has(BRANCH))
        r = self.close()
        self.assertEqual((r.code, r.out), (0, squash + "\n"), r)
        self.assert_closed(squash)

    def test_without_worktree_only_the_published_branch_is_removed(self):
        self.start()
        # A copy of the branch and another one with work that is not published.
        self.git("branch", "--no-track", "issue_12_copy", BRANCH)
        self.cut(" worktree remove %s " % self.path)
        self.git("switch", "-q", "-c", "issue_12_other", self.BASE)
        other = self.commit("other", "other\n", "other")
        self.git("push", "-q", "-u", "origin", "issue_12_other")
        self.git("switch", "-q", self.BASE)
        r = self.close()
        self.assertEqual(r.code, 0, r)
        self.assertFalse(self.has(BRANCH))
        self.assertTrue(self.has("issue_12_copy"))
        self.assertEqual(self.git("rev-parse", "issue_12_other"), other)
        r = self.close()
        self.assertEqual(r.code, 3, r)

    def test_unpublished_branch_without_worktree_is_left_alone(self):
        self.start()
        self.git("push", "-q", "origin", BRANCH)
        self.git("worktree", "remove", self.path)
        r = self.close()
        self.assertEqual(r.code, 3, r)
        self.assertTrue(self.has(BRANCH))
        self.assertTrue(self.has(BRANCH, cwd=self.origin))


class OtherSquashTest(CloseBase):
    """A commit with the same message that is not the squash of this issue."""

    def test_commit_of_another_issue(self):
        self.start()
        self.assertEqual(self.gm("start", "5", "other").code, 0)
        other = os.path.join(self.tmp, "app-wt-issue_5_other")
        self.commit("theirs", "theirs\n", "theirs", cwd=other)
        self.assertEqual(self.gm("close", "5", "-m", MESSAGE).code, 0)
        first = self.base()
        self.assertEqual(self.close().code, 11)
        self.assertEqual(self.gm("update", "12").code, 0)
        r = self.close()
        self.assertEqual(r.code, 0, r)
        self.assertNotEqual(r.out.strip(), first)
        self.assertEqual(self.show(self.base() + ":mine"), "mine")

    def test_same_files_on_top_of_something_the_issue_does_not_have(self):
        self.start()
        # Base gets the same content with the same message in two commits: the
        # second one is not made on top of anything the issue has.
        other = self.other_clone(self.BASE)
        self.commit("half", "half\n", "half", cwd=other)
        os.remove(os.path.join(other, "half"))
        self.git("add", "-A", cwd=other)
        self.commit("mine", "mine\n", MESSAGE, cwd=other)
        self.git("push", "-q", "origin", self.BASE, cwd=other)
        self.assert_refused(11)

    def test_message_used_before_the_branch(self):
        self.commit("old", "old\n", MESSAGE)
        self.git("push", "-q", "origin", self.BASE)
        self.start()
        before = self.base()
        r = self.close()
        self.assertEqual(r.code, 0, r)
        self.assertNotEqual(r.out.strip(), before)


if __name__ == "__main__":
    unittest.main()
