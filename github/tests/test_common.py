"""Tests of github/lib/common.sh (token, repository, requirements, errors, options and helpers).

github-issue.sh does not need to exist for these: they go through the test driver
`fakes/common-driver.sh`, which sources the library and does one thing per run. Everything runs against
the fake gh, never against GitHub.
"""

import json
import os
import shutil
import subprocess
import tempfile
import unittest

import fakegh

DRIVER = os.path.join(fakegh.FAKES_DIR, "common-driver.sh")
UTF8 = {"LC_ALL": "C.UTF-8"}
TOK = "ghp_testtoken0001"  # long enough not to match ordinary words in messages


def parse_kv(text):
    """`key=value` lines of the driver's `info` mode (and the first line of other modes) as a dict."""
    found = {}
    for line in text.splitlines():
        for part in line.split(" "):
            if "=" in part:
                key, _, value = part.partition("=")
                found.setdefault(key, value)
    return found


class Base(unittest.TestCase):
    def setUp(self):
        self.gh = fakegh.FakeGh(self)

    def driver(self, *args, **kwargs):
        return self.gh.run([DRIVER] + list(args), **kwargs)

    def make_repo(self, origin=None):
        """A temporary git repository (with a remote `origin` if given); returns its folder."""
        folder = tempfile.mkdtemp(prefix="common-repo-")
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        subprocess.run(["git", "init", "-q", folder], check=True)
        if origin:
            subprocess.run(["git", "-C", folder, "remote", "add", "origin", origin], check=True)
        return folder

    def info(self, *args, **kwargs):
        r = self.driver(*(list(args) + ["info"]), **kwargs)
        self.assertEqual(r.code, 0, r)
        return r, parse_kv(r.stdout)


class TokenTest(Base):
    """--token > GH_TOKEN > GITHUB_TOKEN > gh session; none: exit 4."""

    def api_token(self, *args, **kwargs):
        """Runs an API call through the driver and returns (result, token seen by gh, has_token)."""
        self.gh.respond({"endpoint": "repos/o/r/x"}, stdout={"ok": True})
        self.gh.clear_calls()
        r = self.driver("--repo", "o/r", *args, "api", "repos/o/r/x", **kwargs)
        self.assertEqual(r.code, 0, r)
        call = self.gh.api_calls()[0]
        return r, call.token, call.has_token

    def test_option_wins_over_everything(self):
        self.gh.set_session_token("sess-tok")
        env = {"GH_TOKEN": "env-gh", "GITHUB_TOKEN": "env-github"}
        r, token, _ = self.api_token("--token", "opt-tok", env=env)
        self.assertEqual(token, "opt-tok")
        self.assertEqual(self.info("--repo", "o/r", "--token", "opt-tok", env=env)[1]["token_source"], "option")
        self.assertEqual(self.gh.calls(kind="auth_token"), [])

    def test_gh_token_wins_over_github_token_and_session(self):
        self.gh.set_session_token("sess-tok")
        r, token, _ = self.api_token(env={"GH_TOKEN": "env-gh", "GITHUB_TOKEN": "env-github"})
        self.assertEqual(token, "env-gh")
        _, kv = self.info("--repo", "o/r", env={"GH_TOKEN": "env-gh", "GITHUB_TOKEN": "env-github"})
        self.assertEqual(kv["token_source"], "GH_TOKEN")

    def test_github_token_is_exported_as_gh_token(self):
        self.gh.set_session_token("sess-tok")
        r, token, has = self.api_token(env={"GITHUB_TOKEN": "env-github"})
        self.assertTrue(has)
        self.assertEqual(token, "env-github")
        _, kv = self.info("--repo", "o/r", env={"GITHUB_TOKEN": "env-github"})
        self.assertEqual(kv["token_source"], "GITHUB_TOKEN")
        self.assertEqual(kv["gh_token_set"], "yes")

    def test_session_is_the_last_resort_and_gh_gets_no_token(self):
        self.gh.set_session_token("sess-tok")
        r, token, has = self.api_token()
        self.assertFalse(has)
        self.assertIsNone(token)
        self.assertEqual(len(self.gh.calls(kind="auth_token")), 1)
        _, kv = self.info("--repo", "o/r")
        self.assertEqual(kv["token_source"], "session")
        self.assertEqual(kv["gh_token_set"], "no")

    def test_empty_variables_are_ignored(self):
        self.gh.set_session_token("sess-tok")
        _, kv = self.info("--repo", "o/r", env={"GH_TOKEN": "", "GITHUB_TOKEN": ""})
        self.assertEqual(kv["token_source"], "session")

    def test_option_forms(self):
        for args in (["--token", "tok1"], ["--token=tok1"]):
            _, token, _ = self.api_token(*args)
            self.assertEqual(token, "tok1")

    def test_no_token_exit_4_and_says_the_three_ways(self):
        r = self.driver("--repo", "o/r", "info")
        self.assertEqual(r.code, 4, r)
        self.assertEqual(r.stdout, "")
        self.assertTrue(r.stderr.startswith("common-driver.sh: error: "), r.stderr)
        for text in ("--token", "GH_TOKEN", "GITHUB_TOKEN", "gh auth login"):
            self.assertIn(text, r.stderr)
        self.assertEqual(self.gh.api_calls(), [])

    def test_session_that_prints_nothing_is_no_token(self):
        self.gh.set_session_token("")
        r = self.driver("--repo", "o/r", "info")
        self.assertEqual(r.code, 4, r)

    def test_token_option_without_value_exit_2(self):
        for args in (["--token"], ["--token", "--json"], ["--token="], ["--token", ""]):
            r = self.driver("info", "--repo", "o/r", *args)
            self.assertEqual(r.code, 2, (args, r))
            self.assertIn("--token", r.stderr)

    def test_token_never_in_output(self):
        secret = "ghp_SECRET0123456789"
        leak = "Bad credentials %s (HTTP 401)" % secret
        sources = {
            "option": (["--token", secret], {}),
            "option=": ([("--token=" + secret)], {}),
            "GH_TOKEN": ([], {"GH_TOKEN": secret}),
            "GITHUB_TOKEN": ([], {"GITHUB_TOKEN": secret}),
        }
        for name, (args, env) in sources.items():
            with self.subTest(source=name):
                self.gh.clear_rules()
                self.gh.respond({}, stdout={"message": leak, "status": "401"},
                                stderr="gh: " + leak, exit=1)
                for mode in (["api", "repos/o/r/x"], ["call", "repos/o/r/x"], ["info"]):
                    r = self.driver("--repo", "o/r", *args, *mode, env=env)
                    self.assertNotIn(secret, r.stderr, (mode, r))
                    if mode[0] != "call":  # `call` prints the raw GHC_OUT by design (a test aid)
                        self.assertNotIn(secret, r.stdout, (mode, r))
                    if mode[0] != "info":
                        self.assertEqual(r.code, 4, r)
                    if mode[0] == "api":
                        self.assertIn("***", r.stderr)

    def test_session_token_never_in_output(self):
        secret = "gho_SESSIONSECRET"
        self.gh.set_session_token(secret)
        self.gh.respond_http_error({}, 401, "Bad credentials %s" % secret)
        r = self.driver("--repo", "o/r", "api", "repos/o/r/x")
        self.assertEqual(r.code, 4, r)
        self.assertNotIn(secret, r.stdout + r.stderr)
        self.assertIn("***", r.stderr)

    def test_token_not_in_repo_or_usage_errors(self):
        secret = "ghp_SECRET0123456789"
        for args in (["--repo", "bad", "--token", secret], ["--repo=bad", "--token=" + secret]):
            r = self.driver(*args, "info")
            self.assertEqual(r.code, 2, r)
            self.assertNotIn(secret, r.stdout + r.stderr)
        r = self.driver("--repo", "o/r", "--token", secret, "parse-opts", "--nope")
        self.assertEqual(r.code, 2)
        self.assertNotIn(secret, r.stdout + r.stderr)

    def test_token_is_exported_only_to_gh_not_printed_by_help(self):
        r = self.driver("--token", "ghp_SECRET0123456789", "--help", "args")
        self.assertEqual(r.code, 0, r)
        self.assertNotIn("ghp_SECRET", r.stdout + r.stderr)


class RepoTest(Base):
    """--repo > GH_REPO > remote origin; none: exit 2."""

    def repo(self, *args, **kwargs):
        r, kv = self.info("--token", TOK, *args, **kwargs)
        return kv

    def test_option_wins_over_everything(self):
        folder = self.make_repo("https://github.com/from/origin.git")
        kv = self.repo("--repo", "opt/repo", env={"GH_REPO": "env/repo"}, cwd=folder)
        self.assertEqual((kv["repo"], kv["repo_source"]), ("opt/repo", "option"))
        self.assertEqual((kv["owner"], kv["name"]), ("opt", "repo"))

    def test_option_equals_form(self):
        self.assertEqual(self.repo("--repo=a/b")["repo"], "a/b")

    def test_gh_repo_wins_over_origin(self):
        folder = self.make_repo("https://github.com/from/origin.git")
        kv = self.repo(env={"GH_REPO": "env/repo"}, cwd=folder)
        self.assertEqual((kv["repo"], kv["repo_source"]), ("env/repo", "GH_REPO"))

    def test_origin_forms(self):
        urls = [
            "https://github.com/me/app.git",
            "https://github.com/me/app",
            "https://github.com/me/app/",
            "https://user:pass@github.com/me/app.git",
            "http://github.com/me/app.git",
            "ssh://git@github.com/me/app.git",
            "git@github.com:me/app.git",
            "git@github.com:me/app",
            "git://github.com/me/app.git",
        ]
        for url in urls:
            with self.subTest(url=url):
                kv = self.repo(cwd=self.make_repo(url))
                self.assertEqual((kv["repo"], kv["repo_source"]), ("me/app", "origin"))

    def test_names_with_dots_dashes_and_underscores(self):
        kv = self.repo(cwd=self.make_repo("git@github.com:my-org/my_app.v2.git"))
        self.assertEqual(kv["repo"], "my-org/my_app.v2")

    def test_repo_option_accepts_a_url(self):
        self.assertEqual(self.repo("--repo", "https://github.com/me/app.git")["repo"], "me/app")

    def test_no_repository_exit_2(self):
        r = self.driver("--token", TOK, "info")
        self.assertEqual(r.code, 2, r)
        self.assertIn("--repo", r.stderr)
        self.assertIn("GH_REPO", r.stderr)
        self.assertTrue(r.stderr.startswith("common-driver.sh: error: "))

    def test_no_origin_remote_exit_2(self):
        r = self.driver("--token", TOK, "info", cwd=self.make_repo())
        self.assertEqual(r.code, 2, r)

    def test_origin_not_on_github_exit_2_without_printing_it(self):
        folder = self.make_repo("https://user:s3cr3tpw@gitlab.com/me/app.git")
        r = self.driver("--token", TOK, "info", cwd=folder)
        self.assertEqual(r.code, 2, r)
        self.assertNotIn("s3cr3tpw", r.stdout + r.stderr)

    def test_invalid_repo_option_and_variable_exit_2(self):
        for value in ("app", "a/b/c", "a b/c", "https://gitlab.com/o/r"):
            with self.subTest(value=value):
                r = self.driver("--token", TOK, "--repo", value, "info")
                self.assertEqual(r.code, 2, r)
                self.assertIn("--repo", r.stderr)
                r = self.driver("--token", TOK, "info", env={"GH_REPO": value})
                self.assertEqual(r.code, 2, r)
                self.assertIn("GH_REPO", r.stderr)

    def test_empty_repo_option_exit_2(self):
        for args in (["--repo="], ["--repo", ""], ["--repo"], ["--repo", "--json"]):
            r = self.driver("info", "--token", TOK, *args)
            self.assertEqual(r.code, 2, (args, r))

    def test_invalid_option_is_not_rescued_by_origin(self):
        folder = self.make_repo("git@github.com:me/app.git")
        r = self.driver("--token", TOK, "--repo", "bad", "info", cwd=folder)
        self.assertEqual(r.code, 2, r)

    def test_repo_optional(self):
        r = self.driver("--token", TOK, "info", env={"DRIVER_REPO_OPTIONAL": "1"})
        self.assertEqual(r.code, 0, r)
        self.assertEqual(parse_kv(r.stdout)["repo"], "")
        r = self.driver("--token", TOK, "--repo", "a/b", "info", env={"DRIVER_REPO_OPTIONAL": "1"})
        self.assertEqual(parse_kv(r.stdout)["repo"], "a/b")
        r = self.driver("--token", TOK, "--repo", "bad", "info", env={"DRIVER_REPO_OPTIONAL": "1"})
        self.assertEqual(r.code, 2, r)

    def test_parse_repo_string(self):
        good = {
            "o/r": "o/r",
            "github.com/o/r": "o/r",
            "https://www.github.com/o/r.git": "o/r",
            "ssh://git@github.com:22/o/r.git": "o/r",
            "git@github.com:o/r.git/": "o/r",
        }
        for value, expected in good.items():
            with self.subTest(value=value):
                r = self.driver("parse-repo", value)
                self.assertEqual((r.code, r.stdout), (0, expected + "\n"))
        for value in ("", "o", "o/r/x", "https://github.com/o", "https://gitlab.com/o/r", "git@gitlab.com:o/r.git"):
            with self.subTest(value=value):
                r = self.driver("parse-repo", value)
                self.assertEqual(r.code, 1, r)
                self.assertEqual(r.stdout, "")


class RequirementsTest(Base):
    def test_gh_missing_exit_5(self):
        tools = tempfile.mkdtemp(prefix="common-path-")
        self.addCleanup(shutil.rmtree, tools, ignore_errors=True)
        for name in ("bash", "git", "head", "mktemp", "rm", "cat", "dirname", "readlink", "env"):
            os.symlink(shutil.which(name), os.path.join(tools, name))
        r = self.gh.run([shutil.which("bash"), DRIVER, "--repo", "o/r", "--token", TOK, "info"],
                        env={"PATH": tools})
        self.assertEqual(r.code, 5, r)
        self.assertIn("gh", r.stderr)
        self.assertIn("not installed", r.stderr)
        self.assertTrue(r.stderr.startswith("common-driver.sh: error: "))
        # the requirement is checked before anything else
        r = self.gh.run([shutil.which("bash"), DRIVER, "info"], env={"PATH": tools})
        self.assertEqual(r.code, 5, r)

    def test_old_gh_exit_5(self):
        for version in ("2.39.2", "2.0.0", "1.14.0"):
            with self.subTest(version=version):
                self.gh.set_version(version)
                r = self.driver("--repo", "o/r", "--token", TOK, "info")
                self.assertEqual(r.code, 5, r)
                self.assertIn("too old", r.stderr)
                self.assertIn("2.40", r.stderr)
                self.assertEqual(self.gh.api_calls(), [])

    def test_gh_that_does_not_say_its_version_exit_5(self):
        for version in (None, "dev"):
            with self.subTest(version=version):
                self.gh.set_version(version)
                r = self.driver("--repo", "o/r", "--token", TOK, "info")
                self.assertEqual(r.code, 5, r)

    def test_supported_versions(self):
        for version in ("2.40.0", "2.45.0", "2.100.1", "3.0.0", "2.40"):
            with self.subTest(version=version):
                self.gh.set_version(version)
                r = self.driver("--repo", "o/r", "--token", TOK, "info")
                self.assertEqual(r.code, 0, r)

    def test_requirement_checked_before_repository_and_token(self):
        self.gh.set_version("2.39.0")
        r = self.driver("info")  # no repository and no token either
        self.assertEqual(r.code, 5, r)

    def test_repository_checked_before_token(self):
        r = self.driver("info")
        self.assertEqual(r.code, 2, r)


class ErrorMappingTest(Base):
    """ghc_call turns what gh says into the exit codes of the specification."""

    def api(self, *extra, **kwargs):
        return self.driver("--repo", "o/r", "--token", TOK, "api", *(extra or ("repos/o/r/x",)), **kwargs)

    def assert_error(self, r, code, text=None):
        self.assertEqual(r.code, code, r)
        self.assertEqual(r.stdout, "")
        self.assertTrue(r.stderr.startswith("common-driver.sh: error: "), r.stderr)
        self.assertEqual(r.stderr.count("\n"), 1, r.stderr)
        if text:
            self.assertIn(text, r.stderr)

    def test_success_prints_stdout(self):
        self.gh.respond({"endpoint": "repos/o/r/x"}, stdout={"number": 7})
        r = self.api()
        self.assertEqual((r.code, r.stdout, r.stderr), (0, '{"number":7}\n', ""))

    def test_success_with_empty_stdout(self):
        self.gh.respond({"endpoint": "repos/o/r/x"}, stdout="")
        r = self.api()
        self.assertEqual((r.code, r.stdout, r.stderr), (0, "", ""))

    def test_http_401_is_4(self):
        self.gh.respond_http_error({}, 401, "Bad credentials")
        self.assert_error(self.api(), 4, "Bad credentials")

    def test_http_403_is_4(self):
        self.gh.respond_http_error({}, 403, "Resource not accessible by personal access token")
        self.assert_error(self.api(), 4, "Resource not accessible")

    def test_scope_messages_are_4(self):
        messages = [
            ("gh: Resource not accessible by personal access token (HTTP 403)", None),
            ('gh: Your token has not been granted the required scopes to execute this query. The \'name\' field requires one of the following scopes: [\'project\'] (HTTP 200)', None),
            ('error: your authentication token is missing required scopes [project]\n'
             'To request it, run:  gh auth refresh -s project', None),
            ('gh: This API operation needs the "project" scope. (HTTP 404)', None),
        ]
        for stderr, _ in messages:
            with self.subTest(stderr=stderr):
                self.gh.clear_rules()
                self.gh.respond({}, stderr=stderr, exit=1)
                self.assertEqual(self.api().code, 4)

    def test_graphql_insufficient_scopes_is_4(self):
        for exit_code in (0, 1):
            with self.subTest(exit=exit_code):
                self.gh.clear_rules()
                self.gh.respond_graphql_errors({}, "Your token has not been granted the required permissions",
                                               type="INSUFFICIENT_SCOPES", exit=exit_code)
                self.assert_error(self.api("graphql", "-f", "query=query { viewer { login } }"), 4)

    def test_http_404_is_3(self):
        self.gh.respond_http_error({}, 404, "Not Found")
        self.assert_error(self.api(), 3, "Not Found")

    def test_graphql_not_found_with_http_200_is_3(self):
        self.gh.respond_graphql_errors({}, "Could not resolve to a Repository with the name 'o/nope'.")
        self.assert_error(self.api("graphql", "-f", "query=query { repository { id } }"), 3, "Could not resolve to")

    def test_graphql_not_found_when_gh_fails_is_3(self):
        self.gh.respond_graphql_errors({}, "Could not resolve to a User with the login of 'x'.", exit=1)
        self.assert_error(self.api("graphql", "-f", "query=query { user { id } }"), 3)

    def test_graphql_not_found_type_without_the_usual_text_is_3(self):
        self.gh.respond_graphql_errors({}, "Project not there")
        self.assert_error(self.api("graphql", "-f", "query=q"), 3, "Project not there")

    def test_graphql_other_errors_with_http_200_are_1(self):
        self.gh.respond_graphql_errors({}, "Field 'nope' doesn't exist on type 'Query'", type="undefinedField")
        self.assert_error(self.api("graphql", "-f", "query=q"), 1, "doesn't exist")

    def test_errors_field_is_only_a_failure_for_graphql(self):
        self.gh.respond({}, stdout={"errors": [{"message": "just data"}]})
        r = self.api()
        self.assertEqual(r.code, 0, r)

    def test_graphql_success_with_null_errors_is_not_a_failure(self):
        self.gh.respond({}, stdout={"data": {"viewer": {"login": "me"}}})
        r = self.api("graphql", "-f", "query=q")
        self.assertEqual(r.code, 0, r)

    def test_other_statuses_are_1(self):
        for status, message in ((500, "Server Error"), (502, "Bad Gateway"), (422, "Validation Failed"),
                                (409, "Conflict"), (400, "Bad Request")):
            with self.subTest(status=status):
                self.gh.clear_rules()
                self.gh.respond_http_error({}, status, message)
                self.assert_error(self.api(), 1, message)

    PRIMARY = "API rate limit exceeded for user ID 1."
    SECONDARY = "You have exceeded a secondary rate limit."
    RESETS = {"resources": {"core": {"reset": 1700000001}, "graphql": {"reset": 1700000002}}}

    def assert_rate_limit(self, r, wait, message):
        self.assertEqual(r.code, 6, r)
        self.assertEqual(r.stdout, "")
        lines = r.stderr.splitlines()
        self.assertEqual(lines[0], "rate limit; " + wait, r)
        self.assertTrue(lines[1].startswith("common-driver.sh: error: "), r.stderr)
        self.assertIn(message, lines[1])
        self.assertEqual(len(lines), 2, r.stderr)

    def test_primary_rate_limit_is_6_with_the_core_reset(self):
        for status in (403, 429):
            with self.subTest(status=status):
                self.gh.clear_rules()
                self.gh.respond({"endpoint": "rate_limit"}, stdout=self.RESETS)
                self.gh.respond_http_error({}, status, self.PRIMARY)
                r = self.api()
                self.assert_rate_limit(r, "reset=1700000001", self.PRIMARY + " (HTTP %d)" % status)

    def test_graphql_rate_limit_is_6_with_the_graphql_reset(self):
        for exit_code in (0, 1):
            with self.subTest(exit=exit_code):
                self.gh.clear_rules()
                self.gh.respond({"endpoint": "rate_limit"}, stdout=self.RESETS)
                self.gh.respond_graphql_errors({}, self.PRIMARY, type="RATE_LIMITED", exit=exit_code)
                r = self.api("graphql", "-f", "query=q")
                self.assert_rate_limit(r, "reset=1700000002", self.PRIMARY)

    def test_secondary_rate_limit_is_6_with_retry_after(self):
        self.gh.respond({"endpoint": "rate_limit"}, stdout=self.RESETS)
        self.gh.respond_http_error({}, 403, self.SECONDARY)
        self.assert_rate_limit(self.api(), "retry-after=60", self.SECONDARY)
        self.assertEqual(self.gh.api_calls({"endpoint": "rate_limit"}), [])

    def test_rate_limit_without_a_readable_reset_says_retry_after(self):
        answers = {
            "fails": {"stderr": "gh: Server Error (HTTP 500)", "exit": 1},
            "fails with a number": {"stdout": "123", "exit": 1},
            "no reset in the answer": {"stdout": {"resources": {}}},
        }
        for name, answer in answers.items():
            with self.subTest(rate_limit=name):
                self.gh.clear_rules()
                self.gh.respond({"endpoint": "rate_limit"}, **answer)
                self.gh.respond_http_error({}, 403, self.PRIMARY)
                self.assert_rate_limit(self.api(), "retry-after=60", self.PRIMARY)

    def test_rate_limit_check_does_not_take_stdin(self):
        self.gh.respond({"endpoint": "rate_limit"}, stdout=self.RESETS)
        self.gh.respond_http_error({}, 403, self.PRIMARY)
        r = self.api("-X", "POST", "repos/o/r/issues", "--input", "-", input='{"title":"hi"}')
        self.assertEqual(r.code, 6, r)
        self.assertEqual(self.gh.api_calls()[0].body, {"title": "hi"})
        self.assertIsNone(self.gh.api_calls({"endpoint": "rate_limit"})[0].stdin)

    def test_http_status_ends_the_message(self):
        cases = [
            # (stderr of gh, stdout, exit code of the command, message)
            ("gh: Not Found (HTTP 404)", "", 3, "Not Found (HTTP 404)"),
            ("gh: Validation Failed (HTTP 422)\nname already exists", "", 1,
             "Validation Failed name already exists (HTTP 422)"),
            ("gh: HTTP 502", "<html>bad gateway</html>", 1, "HTTP 502 (HTTP 502)"),
            ("", {"message": "Server Error", "status": "500"}, 1, "Server Error (HTTP 500)"),
        ]
        for stderr, stdout, code, message in cases:
            with self.subTest(stderr=stderr, stdout=stdout):
                self.gh.clear_rules()
                self.gh.respond({}, stdout=stdout, stderr=stderr, exit=1)
                r = self.api()
                self.assert_error(r, code)
                self.assertEqual(r.stderr, "common-driver.sh: error: %s\n" % message)

    def test_no_http_status_no_suffix(self):
        self.gh.respond_graphql_errors({}, "Something broke", type="X")
        r = self.api("graphql", "-f", "query=q")
        self.assert_error(r, 1)
        self.assertEqual(r.stderr, "common-driver.sh: error: Something broke\n")

    def test_unclassified_failure_is_1(self):
        self.gh.respond({}, stderr="gh: something odd\n", exit=1)
        self.assert_error(self.api(), 1, "something odd")
        self.gh.clear_rules()
        self.gh.respond({}, exit=1)
        self.assert_error(self.api(), 1, "exit code 1")

    def test_gh_without_credentials_is_4(self):
        self.gh.respond({}, stderr="To get started with GitHub CLI, please run:  gh auth login\n"
                                   "Alternatively, populate the GH_TOKEN environment variable.", exit=4)
        self.assert_error(self.api(), 4)

    def test_message_falls_back_to_the_json_body(self):
        self.gh.respond({}, stdout={"message": "Not Found", "status": "404"}, exit=1)
        self.assert_error(self.api(), 3, "Not Found")

    def test_call_mode_sets_the_variables(self):
        self.gh.respond_http_error({}, 404, "Not Found")
        r = self.driver("--repo", "o/r", "--token", TOK, "call", "repos/o/r/x")
        self.assertEqual(r.code, 3, r)
        self.assertEqual(r.stdout.splitlines()[0], "rc=3 http=404")
        self.assertIn("err=Not Found", r.stdout)
        self.gh.clear_rules()
        self.gh.respond({}, stdout={"a": 1})
        r = self.driver("--repo", "o/r", "--token", TOK, "call", "repos/o/r/x")
        self.assertEqual((r.code, r.stdout.splitlines()[0]), (0, "rc=0 http="))

    def test_call_runs_gh_api_with_the_arguments_and_passes_stdin_through(self):
        self.gh.respond({}, stdout={"id": 5})
        r = self.driver("--repo", "o/r", "--token", TOK, "api", "-X", "POST", "repos/o/r/issues",
                        "--input", "-", input='{"title":"hi"}')
        self.assertEqual(r.code, 0, r)
        call = self.gh.api_calls()[0]
        self.assertEqual((call.method, call.endpoint), ("POST", "repos/o/r/issues"))
        self.assertEqual(call.body, {"title": "hi"})

    def test_no_temporary_files_left_behind(self):
        tmp = tempfile.mkdtemp(prefix="common-tmp-")
        self.addCleanup(shutil.rmtree, tmp, ignore_errors=True)
        self.gh.respond_http_error({}, 404, "Not Found")
        self.api(env={"TMPDIR": tmp})
        self.assertEqual(os.listdir(tmp), [])


class OptionsTest(Base):
    """Global options: --opt value and --opt=value, in any position."""

    def test_any_position(self):
        flags = ["--token", TOK, "--repo", "o/r", "--json"]
        expected = ["args", "a", "b", "--title", "x"]
        for argv in (
            flags + ["args", "a", "b", "--title", "x"],
            ["args", "a", "b", "--title", "x"] + flags,
            ["args", "a"] + flags + ["b", "--title", "x"],
            ["--json", "args", "a", "--token", TOK, "b", "--title", "x", "--repo", "o/r"],
        ):
            with self.subTest(argv=argv):
                r = self.driver(*argv[:])
                # the driver takes the mode from the first non-global argument
                self.assertEqual(r.code, 0, r)
                self.assertEqual(r.stdout.splitlines()[0], "help=0 json=1")
                self.assertEqual(r.stdout.splitlines()[1:], expected[1:])

    def test_info_sees_the_values_wherever_they_are(self):
        r = self.driver("info", "--repo", "a/b", "--token=" + TOK, "--json")
        self.assertEqual(r.code, 0, r)
        kv = parse_kv(r.stdout)
        self.assertEqual((kv["repo"], kv["token_source"], kv["json"]), ("a/b", "option", "1"))

    def test_value_and_equals_forms_are_the_same(self):
        a = self.driver("--repo", "a/b", "--token", TOK, "info")
        b = self.driver("--repo=a/b", "--token=" + TOK, "info")
        self.assertEqual(a.stdout, b.stdout)
        self.assertEqual(a.code, 0)

    def test_equals_value_may_contain_equals_signs(self):
        self.gh.respond({}, stdout={})
        self.driver("--repo", "o/r", "--token=a=b=c", "api", "repos/o/r/x")
        self.assertEqual(self.gh.api_calls()[0].token, "a=b=c")

    def test_the_last_value_wins(self):
        r = self.driver("--repo", "a/b", "--repo=c/d", "--token", TOK, "info")
        self.assertEqual(parse_kv(r.stdout)["repo"], "c/d")

    def test_help_flags(self):
        for flag in ("-h", "--help"):
            r = self.driver(flag, "args", "x")
            self.assertEqual(r.code, 0, r)
            self.assertEqual(r.stdout.splitlines(), ["help=1 json=0", "x"])
            r = self.driver("args", "x", flag)
            self.assertEqual(r.stdout.splitlines(), ["help=1 json=0", "x"])

    def test_help_needs_no_gh_repo_or_token(self):
        self.gh.set_version(None)
        r = self.driver("--help", "args")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.gh.calls(), [])

    def test_double_dash_stops_the_search(self):
        r = self.driver("args", "--", "--json", "--repo", "x", "-h")
        self.assertEqual(r.stdout.splitlines(), ["help=0 json=0", "--", "--json", "--repo", "x", "-h"])

    def test_other_options_and_values_are_left_alone_in_order(self):
        r = self.driver("args", "--title", "A B", "--label=x", "-x", "", "--json", "last")
        self.assertEqual(r.stdout.splitlines(), ["help=0 json=1", "--title", "A B", "--label=x", "-x", "", "last"])

    def test_arguments_with_spaces_and_newlines_survive(self):
        r = self.driver("args", "a b", "c\nd", "*", "$HOME")
        self.assertEqual(r.stdout.split("\n", 1)[1], "a b\nc\nd\n*\n$HOME\n")

    def test_empty_value_for_a_global_option_is_a_usage_error(self):
        r = self.driver("--token=", "args")
        self.assertEqual(r.code, 2, r)

    def test_unknown_option_is_a_usage_error_with_the_subcommand_parser(self):
        r = self.driver("parse-opts", "--nope")
        self.assertEqual(r.code, 2, r)
        self.assertEqual(r.stderr, "common-driver.sh: error: unknown option: --nope\n")
        self.assertEqual(r.stdout, "")
        r = self.driver("parse-opts", "--title", "x", "--bogus=1")
        self.assertEqual(r.code, 2, r)
        self.assertIn("unknown option: --bogus=1", r.stderr)

    def test_opt_value_both_forms(self):
        cases = [
            (["--title", "hello world"], "value=[hello world] shift=2"),
            (["--title=hello world"], "value=[hello world] shift=1"),
            (["--title=a=b"], "value=[a=b] shift=1"),
            (["--title="], "value=[] shift=1"),
            (["--title", ""], "value=[] shift=2"),
            (["--title", "-x"], "value=[-x] shift=2"),
            (["--title=-h"], "value=[-h] shift=1"),
            (["--title", "v", "--other", "w"], "value=[v] shift=2"),
        ]
        for argv, expected in cases:
            with self.subTest(argv=argv):
                r = self.driver("opt", *argv)
                self.assertEqual((r.code, r.stdout.strip()), (0, expected), r)

    def test_opt_value_missing_is_a_usage_error(self):
        r = self.driver("opt", "--title")
        self.assertEqual(r.code, 2, r)
        self.assertEqual(r.stderr, "common-driver.sh: error: option --title requires a value\n")

    def test_subcommand_parser_with_both_forms_and_repeats(self):
        r = self.driver("parse-opts", "--title", "T 1", "--label", "a b", "--label=c", "42", "--flag")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.stdout.strip(), "title=[T 1] flag=1 labels=[a b,c] positional=[42]")
        r = self.driver("parse-opts", "--title")
        self.assertEqual(r.code, 2, r)

    def test_global_options_mixed_with_subcommand_options(self):
        r = self.driver("parse-opts", "--json", "--title=x", "--token", TOK, "--label", "l", "--repo=o/r")
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.stdout.strip(), "title=[x] flag=0 labels=[l] positional=[]")


class UrlencodeTest(Base):
    def enc(self, value, **env):
        r = self.driver("urlencode", value, env=dict(UTF8, **env))
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.stderr, "")
        return r.stdout[:-1]

    def test_unreserved_characters_stay(self):
        self.assertEqual(self.enc("bug-fix_1.0~x"), "bug-fix_1.0~x")
        self.assertEqual(self.enc("ABCxyz019"), "ABCxyz019")

    def test_spaces_and_reserved_characters(self):
        self.assertEqual(self.enc("good first issue"), "good%20first%20issue")
        self.assertEqual(self.enc("a/b"), "a%2Fb")
        self.assertEqual(self.enc("a+b&c=d?e#f%g"), "a%2Bb%26c%3Dd%3Fe%23f%25g")
        self.assertEqual(self.enc('say "hi" \'x\' <y> [z] {w}'),
                         "say%20%22hi%22%20%27x%27%20%3Cy%3E%20%5Bz%5D%20%7Bw%7D")
        self.assertEqual(self.enc(":@!$()*,;|\\^`"), "%3A%40%21%24%28%29%2A%2C%3B%7C%5C%5E%60")

    def test_non_ascii_is_encoded_byte_by_byte(self):
        self.assertEqual(self.enc("ñandú"), "%C3%B1and%C3%BA")
        self.assertEqual(self.enc("日本語"), "%E6%97%A5%E6%9C%AC%E8%AA%9E")
        self.assertEqual(self.enc("bug 🐛"), "bug%20%F0%9F%90%9B")
        self.assertEqual(self.enc("área crítica/ñ"), "%C3%A1rea%20cr%C3%ADtica%2F%C3%B1")

    def test_same_result_in_the_c_locale(self):
        self.assertEqual(self.enc("ñandú 日", LC_ALL="C"), "%C3%B1and%C3%BA%20%E6%97%A5")

    def test_empty_and_newline(self):
        self.assertEqual(self.enc(""), "")
        self.assertEqual(self.enc("a\nb\tc"), "a%0Ab%09c")

    def test_roundtrip_with_python(self):
        import urllib.parse
        for value in ("good first issue", "ñ/日本 #1", "a%20b", "x" * 300):
            self.assertEqual(urllib.parse.unquote(self.enc(value)), value)
            self.assertEqual(self.enc(value), urllib.parse.quote(value, safe=""))

    def test_encoded_name_reaches_gh_in_the_endpoint(self):
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/issues/1/labels/*"}, stdout=[])
        r = self.driver("--repo", "o/r", "--token", TOK, "api", "-X", "DELETE",
                        "repos/o/r/issues/1/labels/" + self.enc("good first ñ"))
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.gh.api_calls()[0].endpoint, "repos/o/r/issues/1/labels/good%20first%20%C3%B1")


class JsonStrTest(Base):
    def roundtrip(self, value):
        r = self.driver("jsonstr", value, env=UTF8)
        self.assertEqual(r.code, 0, r)
        self.assertEqual(r.stdout.count("\n"), 1, "one line: %r" % r.stdout)
        return json.loads(r.stdout), r.stdout[:-1]

    def test_plain_and_unicode(self):
        self.assertEqual(self.roundtrip("hello"), ("hello", '"hello"'))
        self.assertEqual(self.roundtrip("ñandú 日本 🐛")[0], "ñandú 日本 🐛")
        self.assertEqual(self.roundtrip("")[0], "")

    def test_escapes(self):
        for value in ('a "q" b', "back\\slash", "line1\nline2\r\n", "tab\there", "\x01\x1f ctl", "\x08\x0c",
                      'mix "\\" \n \t \x02 end', "a/b", "\x7f"):
            with self.subTest(value=value):
                self.assertEqual(self.roundtrip(value)[0], value)

    def test_exact_text(self):
        self.assertEqual(self.roundtrip('a"b\\c\nd')[1], '"a\\"b\\\\c\\nd"')
        self.assertEqual(self.roundtrip("\x01")[1], '"\\u0001"')


class BodyFileTest(Base):
    def write(self, content, name="body.md"):
        folder = tempfile.mkdtemp(prefix="common-body-")
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        path = os.path.join(folder, name)
        with open(path, "wb") as fh:
            fh.write(content)
        return path

    def test_file_is_read_exactly(self):
        for content in (b"hello", b"line 1\nline 2\n", b"trailing blanks\n\n\n", b"  indented\n", b"",
                        "ñandú 日本\n".encode(), b"fox", b"x", b"xx\n", b"$HOME `date` \\n\n"):
            with self.subTest(content=content):
                r = self.driver("bodyfile", self.write(content))
                self.assertEqual(r.code, 0, r)
                self.assertEqual(r.stdout.encode(), b"[" + content + b"]")

    def test_stdin(self):
        for content in ("from stdin", "two\nlines\n\n", "", "ñ\n", "ends with x"):
            with self.subTest(content=content):
                r = self.driver("bodyfile", "-", input=content, env=UTF8)
                self.assertEqual(r.code, 0, r)
                self.assertEqual(r.stdout, "[" + content + "]")

    def test_stdin_large(self):
        content = "line of text\n" * 20000
        r = self.driver("bodyfile", "-", input=content)
        self.assertEqual(r.stdout, "[" + content + "]")

    def test_missing_or_unreadable_exit_2(self):
        folder = tempfile.mkdtemp(prefix="common-body-")
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        for path in (os.path.join(folder, "nope.md"), folder):
            with self.subTest(path=path):
                r = self.driver("bodyfile", path)
                self.assertEqual(r.code, 2, r)
                self.assertIn("cannot read body file", r.stderr)
                self.assertEqual(r.stdout, "")

    def test_unreadable_file_exit_2(self):
        path = self.write(b"secret")
        os.chmod(path, 0)
        if os.access(path, os.R_OK):
            self.skipTest("running as a user that can read anything")
        r = self.driver("bodyfile", path)
        self.assertEqual(r.code, 2, r)

    def test_body_goes_to_gh_as_json(self):
        # the way a command builds a body for `gh api --input -`
        self.gh.respond({"method": "POST"}, stdout={"id": 1})
        script = ('source "%s/lib/common.sh"; ghc_read_body_file "$1"; '
                  'printf \'{"body":%%s}\' "$(ghc_json_str "$GHC_BODY")" | gh api -X POST repos/o/r/issues/1/comments --input -'
                  % os.path.dirname(fakegh.TESTS_DIR))
        content = 'Hello "world"\n\n- ñ\n\tindented \\ back\n'
        path = self.write(content.encode())
        r = self.gh.run(["bash", "-c", script, "bash", path], env=UTF8)
        self.assertEqual(r.code, 0, r)
        self.assertEqual(self.gh.api_calls()[0].body, {"body": content})


if __name__ == "__main__":
    unittest.main()
