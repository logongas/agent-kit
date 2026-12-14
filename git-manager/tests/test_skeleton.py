"""Tests of the skeleton of git-manager: help, global options, main folder, base branch, requirements,
environment, the worktree of an issue, the conflict blocks and the helpers of lib/common.sh."""

import os
import shutil
import unittest

import gitrepo

SUBCOMMANDS = ("start", "status", "pull", "update", "push", "close", "remove")


class HelpTest(gitrepo.RepoTest):
    def test_help_needs_no_repository(self):
        for args in (["--help"], ["-h"], ["help"]):
            r = self.gm(*args, cwd=self.tmp)
            self.assertEqual(r.code, 0, r)
            self.assertIn("Usage: git-manager.sh SUBCOMMAND", r.out)
            for sub in SUBCOMMANDS:
                self.assertIn("\n  %s " % sub, r.out)

    def test_help_of_each_subcommand(self):
        for sub in SUBCOMMANDS:
            for args in ([sub, "--help"], ["help", sub]):
                r = self.gm(*args, cwd=self.tmp)
                self.assertEqual(r.code, 0, r)
                self.assertIn("Usage: git-manager.sh %s N" % sub, r.out)

    def test_it_works_through_a_link(self):
        link = os.path.join(self.tmp, "git-manager.sh")
        os.symlink(gitrepo.COMMAND, link)
        r = self.run_script(link, "--help", cwd=self.tmp)
        self.assertEqual(r.code, 0, r)

    def test_usage_errors(self):
        for args in ([], ["nope"], ["help", "nope"], ["--repo"], ["--base="], ["--token", "--json"]):
            r = self.gm(*args)
            self.assertEqual(r.code, 2, (args, r))
            self.assertIn("git-manager.sh: error: ", r.err)
            self.assertEqual(r.out, "", args)


class RepoAndBaseTest(gitrepo.RepoTest):
    def info(self, *args, **kwargs):
        r = self.driver(*args, "info", **kwargs)
        self.assertEqual(r.code, 0, r)
        return dict(line.split("=", 1) for line in r.out.splitlines())

    def test_main_folder_from_a_subfolder_a_worktree_and_the_option(self):
        worktree = self.add_worktree("issue_1_a")
        sub = os.path.join(self.repo, "a", "b")
        os.makedirs(sub)
        self.assertEqual(self.info()["repo"], self.repo)
        self.assertEqual(self.info(cwd=sub)["repo"], self.repo)
        self.assertEqual(self.info(cwd=worktree)["repo"], self.repo)
        self.assertEqual(self.info("--repo", self.repo, cwd=self.tmp)["repo"], self.repo)
        self.assertEqual(self.info("--repo=" + worktree, cwd=self.tmp)["repo"], self.repo)
        self.assertEqual(self.info("--repo", "app", cwd=self.tmp)["repo"], self.repo)

    def test_no_repository_is_3(self):
        for args, cwd in (([], self.tmp), (["--repo", self.tmp], None), (["--repo", "/no/such"], None)):
            r = self.driver(*args, "info", cwd=cwd)
            self.assertEqual(r.code, 3, (args, r))

    def test_bare_repository_is_3(self):
        r = self.driver("--repo", self.origin, "info")
        self.assertEqual(r.code, 3, r)

    def test_base_is_develop_by_default(self):
        self.assertEqual(self.info()["base"], "develop")
        self.write("agents.config.json", '{\n    "wiki": "agents_wiki"\n}\n')
        self.assertEqual(self.info()["base"], "develop")

    def test_base_from_the_config_of_the_main_folder(self):
        worktree = self.add_worktree("issue_1_a")
        self.write("agents.config.json", '{\r\n    "ramaPrincipalDesarrollo": "trunk",\r\n    "planes": "p"\r\n}\r\n')
        self.assertEqual(self.info()["base"], "trunk")
        # The config of the worktree does not count.
        self.write(os.path.join(worktree, "agents.config.json"), '{"ramaPrincipalDesarrollo": "other"}\n')
        self.assertEqual(self.info(cwd=worktree)["base"], "trunk")

    def test_base_option_wins(self):
        self.write("agents.config.json", '{"ramaPrincipalDesarrollo": "trunk"}\n')
        self.assertEqual(self.info("--base", "main")["base"], "main")
        self.assertEqual(self.info("--base=release/1.0")["base"], "release/1.0")

    def test_invalid_base_is_2(self):
        for base in ("a b", "a..b", "-x"):
            r = self.driver("--base=" + base, "info")
            self.assertEqual(r.code, 2, (base, r))

    def test_json_option(self):
        self.assertEqual(self.info()["json"], "0")
        self.assertEqual(self.info("--json")["json"], "1")


class RequirementsAndEnvironmentTest(gitrepo.RepoTest):
    def test_old_git_is_5(self):
        fakes = os.path.join(self.tmp, "fakes")
        fake = self.write(os.path.join(fakes, "git"), "#!/bin/sh\necho 'git version 2.37.1'\n")
        os.chmod(fake, 0o755)
        r = self.driver("info", env={"PATH": fakes + os.pathsep + self.env["PATH"]})
        self.assertEqual(r.code, 5, r)
        self.assertIn("2.38", r.err)

    def test_inherited_repository_variables_are_removed(self):
        env = {
            "GIT_DIR": self.origin,
            "GIT_WORK_TREE": self.tmp,
            "GIT_INDEX_FILE": os.path.join(self.tmp, "no-index"),
            "GIT_COMMON_DIR": self.origin,
        }
        r = self.driver("info", env=env)
        self.assertEqual(r.code, 0, r)
        self.assertIn("repo=%s\n" % self.repo, r.out)
        r = self.driver("child-env", env=env)
        for name in env:
            self.assertNotIn("\n%s=" % name, "\n" + r.out)

    def test_git_speaks_english_and_nothing_else_inherits_it(self):
        r = self.driver("run", "switch", "no-such-branch", env={"LANGUAGE": "es", "LC_ALL": "es_ES.UTF-8"})
        self.assertEqual(r.code, 1, r)
        self.assertIn("git switch failed: fatal: invalid reference", r.err)
        r = self.driver("child-env", env={"LC_ALL": "C.UTF-8"})
        self.assertIn("LC_ALL=C.UTF-8\n", r.out)

    def test_the_configuration_of_the_environment_is_kept(self):
        env = {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "x.y", "GIT_CONFIG_VALUE_0": "z"}
        r = self.driver("git", "config", "x.y", env=env)
        self.assertEqual(r.out, "z\n", r)


class WorktreeTest(gitrepo.RepoTest):
    def test_none_is_3(self):
        r = self.driver("find", "12")
        self.assertEqual(r.code, 3, r)
        self.assertIn("no worktree for issue 12", r.err)
        r = self.driver("find-optional", "12")
        self.assertEqual((r.code, r.out), (0, "none []\n"), r)

    def test_one(self):
        path = self.add_worktree("issue_12_login")
        self.add_worktree("issue_13_other")
        for cwd in (self.repo, path):
            r = self.driver("find", "12", cwd=cwd)
            self.assertEqual(r.code, 0, r)
            self.assertEqual(r.out.splitlines(), ["issue_12_login", path])

    def test_other_names_with_the_number_on_its_own(self):
        path = self.add_worktree("fix-12-login", "wt 12")
        r = self.driver("find", "12")
        self.assertEqual(r.out.splitlines(), ["fix-12-login", path], r)

    def test_the_number_must_be_on_its_own_in_the_folder_and_in_the_branch(self):
        self.add_worktree("issue_123_a")
        self.add_worktree("issue_212_b")
        self.add_worktree("v2012")
        self.add_worktree("issue_12_folder_without", "wt-without")
        self.add_worktree("without_number", "wt-12-branch-without")
        r = self.driver("find", "12")
        self.assertEqual(r.code, 3, r)

    def test_the_main_folder_and_a_detached_worktree_do_not_count(self):
        os.rename(self.repo, self.repo + "-12")
        self.repo += "-12"
        self.git("switch", "-q", "-c", "issue_12_main")
        self.git("worktree", "add", "-q", "--detach", os.path.join(self.tmp, "wt-12"))
        r = self.driver("find", "12")
        self.assertEqual(r.code, 3, r)

    def test_several_is_2_and_lists_them(self):
        first = self.add_worktree("issue_12_a")
        second = self.add_worktree("issue_12_b")
        for action in ("find", "find-optional"):
            r = self.driver(action, "12")
            self.assertEqual(r.code, 2, r)
            self.assertEqual(r.out, "")
            for text in (first, second, "issue_12_a", "issue_12_b"):
                self.assertIn(text, r.err)

    def test_invalid_number_is_2(self):
        for number in ("0", "012", "a", "1a", ""):
            r = self.driver("find", number)
            self.assertEqual(r.code, 2, (number, r))


class ConflictBlocksTest(gitrepo.RepoTest):
    def blocks(self, text):
        path = self.write(os.path.join(self.tmp, "f"), text)
        r = self.driver("blocks", path)
        self.assertEqual(r.code, 0, r)
        return [int(line.rsplit(":", 1)[1]) for line in r.out.splitlines()]

    def test_whole_blocks(self):
        block = "<<<<<<< HEAD\na\n=======\nb\n>>>>>>> origin/develop\n"
        self.assertEqual(self.blocks("x\n" + block + "y\n" + block), [2, 8])
        self.assertEqual(self.blocks(block.replace("\n", "\r\n")), [1])
        self.assertEqual(self.blocks(block.rstrip("\n")), [1])

    def test_diff3_style(self):
        self.assertEqual(self.blocks("<<<<<<< a\n1\n||||||| base\n2\n=======\n3\n>>>>>>> b\n"), [1])

    def test_not_a_block(self):
        for text in (
            "Title\n=======\n",
            "<<<<<<< a\nb\n>>>>>>> c\n",
            "<<<<<<< a\n=======\n",
            "=======\n>>>>>>> c\n",
            "<<<<<<<a\n=======\n>>>>>>>c\n",
            " <<<<<<< a\n=======\n>>>>>>> c\n",
            "<<<<<<< a\n======= \n>>>>>>> c\n",
        ):
            self.assertEqual(self.blocks(text), [], text)

    def test_a_real_merge_conflict(self):
        self.git("switch", "-q", "-c", "other")
        self.commit("README.md", "other\n", "other")
        self.git("switch", "-q", self.BASE)
        self.commit("README.md", "mine\n", "mine")
        r = self.driver("git", "merge", "other")
        self.assertEqual(r.code, 1, r)
        r = self.driver("blocks", os.path.join(self.repo, "README.md"))
        self.assertEqual(r.out, os.path.join(self.repo, "README.md") + ":1\n", r)


class HelpersTest(gitrepo.RepoTest):
    def out(self, *args):
        r = self.driver(*args)
        self.assertEqual(r.code, 0, r)
        return r.out.rstrip("\n")

    def test_fetch_and_remote_sha(self):
        other = os.path.join(self.tmp, "other")
        self.git("clone", "-q", self.origin, other, cwd=self.tmp)
        sha = self.commit("a", "a\n", "a", cwd=other)
        self.git("push", "-q", "origin", self.BASE, cwd=other)
        self.assertEqual(self.out("fetch"), sha)
        self.assertEqual(self.out("remote-sha", self.BASE), "[%s]" % sha)
        self.assertEqual(self.out("remote-sha", "no-such"), "[]")
        # Only the exact name, not a branch that ends the same way.
        self.git("push", "-q", "origin", "HEAD:refs/heads/x/refs/heads/y")
        self.assertEqual(self.out("remote-sha", "y"), "[]")

    def test_base_missing_in_origin_is_3(self):
        r = self.driver("--base", "no-such", "fetch")
        self.assertEqual(r.code, 3, r)

    def test_no_origin_is_3(self):
        self.git("remote", "remove", "origin")
        r = self.driver("fetch")
        self.assertEqual(r.code, 3, r)

    def test_unreachable_origin_is_4(self):
        shutil.rmtree(self.origin)
        r = self.driver("fetch")
        self.assertEqual(r.code, 4, r)
        self.assertIn("git fetch failed", r.err)

    def test_ancestor_and_clean(self):
        old = self.git("rev-parse", "HEAD")
        new = self.commit("a", "a\n", "a")
        self.assertEqual(self.out("ancestor", old, new), "yes")
        self.assertEqual(self.out("ancestor", new, old), "no")
        self.assertEqual(self.driver("ancestor", "0" * 40, new).code, 1)
        self.assertEqual(self.out("clean", self.repo), "yes")
        self.git("config", "status.showUntrackedFiles", "no")
        self.write("untracked", "x\n")
        self.assertEqual(self.out("clean", self.repo), "no")

    def test_json(self):
        r = self.driver("json", 'a"b', "c\\d\ne\tf\x01", "ñ")
        self.assertEqual(r.json(), ['a"b', "c\\d\ne\tf\x01", "ñ"], r)
        self.assertEqual(self.driver("json").json(), [])


if __name__ == "__main__":
    unittest.main()
