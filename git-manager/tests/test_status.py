"""Tests of `status`: the state of the branch of an issue and the checks of a solved conflict."""

import os
import shutil
import subprocess
import unittest

import gitrepo

BRANCH = "issue_12_login"
BLOCK = "<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> origin/develop\n"
MISSING = "0123456789" * 4
FIELDS = ["rama", "worktree", "limpio", "merge_en_curso", "por_delante", "por_detras", "base_dentro", "conflictos"]


class StatusTest(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        self.path = os.path.join(self.tmp, BRANCH)
        r = self.gm("start", "12", "login")
        self.assertEqual(r.code, 0, r)

    def status(self, *args, **kwargs):
        r = self.gm("status", "12", "--json", *args, **kwargs)
        self.assertEqual((r.code, r.err), (0, ""), r)
        return r.json()

    def work(self, path, text):
        """A commit on the issue branch; returns its SHA."""
        return self.commit(path, text, "work on " + path, cwd=self.path)

    def base_commit(self, path, text):
        """A commit on the base branch, pushed to origin; returns its SHA."""
        sha = self.commit(path, text, "base " + path)
        self.git("push", "-q", "origin", self.BASE)
        return sha

    def head(self):
        return self.git("rev-parse", "HEAD", cwd=self.path)

    def merge_base_branch(self, resolution):
        """Merges origin/develop into the issue, writing RESOLUTION (path: text) before the commit."""
        self.git("fetch", "-q")
        subprocess.run(
            ["git", "merge", "--no-commit", "--no-ff", "origin/" + self.BASE], cwd=self.path, env=self.env, capture_output=True
        )
        for path, text in resolution.items():
            self.write(os.path.join(self.path, path), text)
        self.git("add", "-A", cwd=self.path)
        self.git("commit", "-q", "--no-edit", cwd=self.path)

    def fake_git(self, subcommand, script):
        """An environment whose git runs SCRIPT for SUBCOMMAND."""
        folder = os.path.join(self.tmp, "bin")
        path = self.write(
            os.path.join(folder, "git"),
            '#!/bin/sh\nfor a in "$@"; do\n    if [ "$a" = %s ]; then\n        %s\n    fi\ndone\nexec %s "$@"\n'
            % (subcommand, script, shutil.which("git")),
        )
        os.chmod(path, 0o755)
        return {"PATH": folder + os.pathsep + self.env["PATH"]}

    # -- the fields ---------------------------------------------------------

    def test_a_new_branch(self):
        self.assertEqual(
            self.status(),
            {
                "rama": BRANCH,
                "worktree": self.path,
                "limpio": True,
                "merge_en_curso": False,
                "por_delante": 0,
                "por_detras": 0,
                "base_dentro": True,
                "conflictos": [],
            },
        )

    def test_worktree_with_the_old_name(self):
        """`start` used to name the folder <main folder>-wt-<branch>: those are still found."""
        path = self.add_worktree("issue_34_login", "app-wt-issue_34_login")
        r = self.gm("status", "34", "--json")
        self.assertEqual((r.code, r.err), (0, ""), r)
        data = r.json()
        self.assertEqual((data["rama"], data["worktree"]), ("issue_34_login", path))

    def test_text_is_one_line_per_field(self):
        sha = self.head()
        r = self.gm("status", "12", "--desde", sha, "--contiene", sha, cwd=self.path)
        self.assertEqual(r.code, 0, r)
        self.assertEqual(
            r.out.splitlines(),
            [
                "rama: " + BRANCH,
                "worktree: " + self.path,
                "limpio: true",
                "merge_en_curso: false",
                "por_delante: 0",
                "por_detras: 0",
                "base_dentro: true",
                "conflictos: []",
                "desciende_de: true",
                "contiene: true",
                "bloques: []",
            ],
        )

    def test_limpio(self):
        self.write(os.path.join(self.path, "untracked"), "x\n")
        self.assertFalse(self.status()["limpio"])
        os.remove(os.path.join(self.path, "untracked"))
        self.write(os.path.join(self.path, "README.md"), "changed\n")
        self.assertFalse(self.status()["limpio"])

    def test_ahead_and_behind_after_the_fetch(self):
        other = os.path.join(self.tmp, "other")
        self.git("clone", "-q", "-b", BRANCH, self.origin, other, cwd=self.tmp)
        for name in ("a", "b"):
            self.commit(name, name, name, cwd=other)
        self.git("push", "-q", "origin", BRANCH, cwd=other)
        self.work("mine", "mine\n")
        data = self.status()
        self.assertEqual((data["por_delante"], data["por_detras"]), (1, 2))

    def test_not_in_origin_is_null(self):
        self.git("push", "-q", "origin", "--delete", BRANCH)
        data = self.status()
        self.assertEqual((data["por_delante"], data["por_detras"]), (None, None))
        self.assertIn("\npor_delante: null\n", self.gm("status", "12").out)

    def test_base_dentro_and_a_clean_merge(self):
        self.base_commit("new", "new\n")
        self.work("mine", "mine\n")
        data = self.status()
        self.assertEqual((data["base_dentro"], data["conflictos"]), (False, []))

    def test_conflicts_with_odd_names_deletions_and_binaries(self):
        names = ["a b.txt", "año ñ.txt", "gone.txt", "image.bin"]
        for name in names:
            self.base_commit(name, "0\x00\n" if name == "image.bin" else "0\n")
        self.git("merge", "-q", "--ff-only", self.BASE, cwd=self.path)
        for name in names:
            self.base_commit(name, "base\x00\n" if name == "image.bin" else "base\n")
        for name in names:
            if name == "gone.txt":
                self.git("rm", "-q", name, cwd=self.path)
                self.git("commit", "-q", "-m", "rm", cwd=self.path)
            else:
                self.work(name, "issue\x00\n" if name == "image.bin" else "issue\n")
        before = self.head()
        data = self.status()
        self.assertEqual(sorted(data["conflictos"]), sorted(names))
        self.assertFalse(data["base_dentro"])
        # Nothing is touched by the prediction.
        self.assertEqual((self.head(), data["limpio"], data["merge_en_curso"]), (before, True, False))

    def test_merge_in_progress(self):
        self.base_commit("f", "base\n")
        self.work("f", "issue\n")
        subprocess.run(["git", "merge", "origin/" + self.BASE], cwd=self.path, env=self.env, capture_output=True)
        data = self.status()
        self.assertEqual((data["merge_en_curso"], data["limpio"], data["conflictos"]), (True, False, ["f"]))

    # -- a failure of git is never "all good" --------------------------------

    def test_merge_tree_failures_are_errors(self):
        self.base_commit("new", "new\n")
        for script in ("exit 1", "exit 128", "echo tree; exit 2", "printf 'tree\\0'; exit 1"):
            r = self.gm("status", "12", "--json", env=self.fake_git("merge-tree", script))
            self.assertEqual((r.code, r.out), (1, ""), (script, r))
            self.assertIn("git merge-tree failed", r.err)

    def test_unrelated_histories_are_an_error(self):
        self.git("switch", "-q", "--orphan", "lonely", cwd=self.path)
        self.work("alone", "alone\n")
        self.git("branch", "-q", "-M", "lonely", BRANCH, cwd=self.path)
        r = self.gm("status", "12", "--json")
        self.assertEqual((r.code, r.out), (1, ""), r)

    def test_failures_looking_for_blocks_are_errors(self):
        sha = self.head()
        self.work("f", BLOCK)
        temporary = os.path.join(self.tmp, "tmp")
        os.mkdir(temporary)
        for subcommand in ("grep", "diff-tree", "cat-file"):
            env = dict(self.fake_git(subcommand, "exit 128"), TMPDIR=temporary)
            r = self.gm("status", "12", "--desde", sha, env=env)
            self.assertEqual((r.code, r.out), (1, ""), (subcommand, r))
            self.assertEqual(os.listdir(temporary), [], subcommand)

    def test_unreachable_origin_is_4(self):
        shutil.rmtree(self.origin)
        r = self.gm("status", "12")
        self.assertEqual((r.code, r.out), (4, ""), r)

    def test_not_found_is_3(self):
        self.assertEqual(self.gm("status", "13").code, 3)
        self.assertEqual(self.gm("status", "12", "--base", "no-such").code, 3)
        shutil.rmtree(self.path)
        r = self.gm("status", "12")
        self.assertEqual(r.code, 3, r)
        self.assertIn("is missing: " + self.path, r.err)

    # -- --desde and --contiene ----------------------------------------------

    def test_optional_fields(self):
        sha = self.head()
        self.assertEqual(list(self.status()), FIELDS)
        self.assertEqual(list(self.status("--desde", sha)), FIELDS + ["desciende_de", "bloques"])
        self.assertEqual(list(self.status("--contiene=" + sha)), FIELDS + ["contiene", "bloques"])

    def test_desciende_de(self):
        old = self.head()
        rewritten = self.work("a", "a\n")
        self.assertTrue(self.status("--desde", old)["desciende_de"])
        self.assertTrue(self.status("--desde", old[:12].upper())["desciende_de"])
        self.assertTrue(self.status("--desde", rewritten)["desciende_de"])
        self.git("commit", "-q", "--amend", "-m", "again", cwd=self.path)
        self.assertFalse(self.status("--desde", rewritten)["desciende_de"])
        self.assertFalse(self.status("--desde", MISSING)["desciende_de"])
        # A blob is not a commit.
        blob = self.git("rev-parse", "HEAD:a", cwd=self.path)
        self.assertFalse(self.status("--desde", blob)["desciende_de"])

    def test_contiene(self):
        sha = self.base_commit("new", "new\n")
        self.assertFalse(self.status("--contiene", sha)["contiene"])
        self.merge_base_branch({})
        self.assertTrue(self.status("--contiene", sha)["contiene"])
        self.assertFalse(self.status("--contiene", MISSING)["contiene"])

    def test_a_ref_named_like_a_sha_does_not_count(self):
        self.git("branch", "cafe", self.BASE)
        data = self.status("--desde", "cafe", "--contiene", "cafe")
        self.assertEqual((data["desciende_de"], data["contiene"]), (False, False))

    def test_only_shas(self):
        for args in (["--desde", "HEAD"], ["--contiene", self.BASE], ["--desde="], ["--contiene", "abc"],
                     ["--desde"], ["--nope"], ["13"]):
            r = self.gm("status", "12", *args)
            self.assertEqual((r.code, r.out), (2, ""), (args, r))
        self.assertEqual(self.gm("status").code, 2)

    # -- bloques --------------------------------------------------------------

    def test_blocks_badly_solved(self):
        self.base_commit("a b.txt", "base\n")
        self.base_commit("año.txt", "base\n")
        round_sha = self.work("a b.txt", "issue\n")
        self.work("año.txt", "issue\n")
        round_sha = self.head()
        base_sha = self.git("rev-parse", "origin/" + self.BASE)
        self.merge_base_branch({"a b.txt": "ok\n" + BLOCK, "año.txt": BLOCK + "x\n" + BLOCK.replace("\n", "\r\n")})
        data = self.status("--desde", round_sha, "--contiene", base_sha)
        self.assertEqual((data["desciende_de"], data["contiene"], data["conflictos"]), (True, True, []))
        self.assertEqual(data["bloques"], ["a b.txt:2", "año.txt:1", "año.txt:7"])
        text = self.gm("status", "12", "--desde", round_sha).out
        self.assertIn('\nbloques: ["a b.txt:2","año.txt:1","año.txt:7"]\n', text)

    def test_blocks_in_names_that_look_like_code(self):
        since = self.head()
        names = ["-x", "a]b[0].txt", "$(touch pwned) `id`", 'q"uote:1', "line\nbreak", "*"]
        for name in names:
            self.work(name, BLOCK)
        data = self.status("--desde", since, "--contiene", since)
        self.assertEqual(data["bloques"], sorted(name + ":1" for name in names))
        self.assertFalse(os.path.exists(os.path.join(self.path, "pwned")))

    def test_blocks_of_the_base_are_left_out_only_when_it_is_inside(self):
        round_sha = self.head()
        base_sha = self.base_commit("docs.md", BLOCK)
        # Copied by hand instead of merged: the base is not inside, so it counts.
        self.work("docs.md", BLOCK)
        for args in (("--desde", round_sha, "--contiene", base_sha), ("--contiene", base_sha)):
            data = self.status(*args)
            self.assertEqual((data["contiene"], data["bloques"]), (False, ["docs.md:1"]), args)
        self.merge_base_branch({})
        for args in (("--desde", round_sha, "--contiene", base_sha), ("--contiene", base_sha)):
            self.assertEqual(self.status(*args)["bloques"], [], args)
        self.assertEqual(self.status("--desde", round_sha)["bloques"], ["docs.md:1"])

    def test_only_desde_looks_at_what_changed_since(self):
        self.work("old.txt", BLOCK)
        since = self.head()
        self.work("new.txt", "a\n" + BLOCK)
        self.assertEqual(self.status("--desde", since)["bloques"], ["new.txt:2"])
        # Without a commit to start from, every file counts: never an empty list by mistake.
        data = self.status("--desde", MISSING)
        self.assertEqual((data["desciende_de"], data["bloques"]), (False, ["new.txt:2", "old.txt:1"]))

    def test_only_contiene_leaves_out_what_is_as_in_it(self):
        base_sha = self.base_commit("docs.md", BLOCK)
        self.merge_base_branch({})
        self.work("new.txt", BLOCK)
        self.assertEqual(self.status("--contiene", base_sha)["bloques"], ["new.txt:1"])
        data = self.status("--contiene", MISSING)
        self.assertEqual((data["contiene"], data["bloques"]), (False, ["docs.md:1", "new.txt:1"]))

    def test_deleted_files_binaries_and_lone_marks(self):
        self.work("gone.txt", BLOCK)
        since = self.head()
        self.work("title.md", "Title\n=======\n")
        self.work("half.txt", "<<<<<<< a\ntext\n")
        self.git("rm", "-q", "gone.txt", cwd=self.path)
        self.git("commit", "-q", "-m", "rm", cwd=self.path)
        self.assertEqual(self.status("--desde", since)["bloques"], [])
        # A block in a file git takes for binary counts too.
        self.work("data.bin", "\x00\n" + BLOCK)
        self.assertEqual(self.status("--desde", since)["bloques"], ["data.bin:2"])

    def test_blocks_do_not_depend_on_the_configuration(self):
        since = self.head()
        self.work("f", BLOCK)
        for key, value in (("grep.patternType", "fixed"), ("diff.relative", "true"), ("core.quotePath", "true")):
            self.git("config", key, value)
        self.assertEqual(self.status("--desde", since)["bloques"], ["f:1"])


if __name__ == "__main__":
    unittest.main()
