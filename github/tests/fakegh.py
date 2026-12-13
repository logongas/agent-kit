"""Test helper for the fake gh (`tests/fakes/gh`): prepares the environment, the rules and reads the calls.

Typical use:

    import fakegh

    class MyTest(unittest.TestCase):
        def setUp(self):
            self.gh = fakegh.FakeGh(self)        # PATH with tests/fakes first; cleaned up by itself
                                                 # (skips the test if jq is not installed)

        def test_something(self):
            self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/7"},
                            stdout={"number": 7, "title": "Hi"})
            self.gh.respond({"mutation": "setIssueStatus"}, responses=[{"stdout": {...}}, {"exit": 1}])
            r = self.gh.run([ISSUE_SH, "view", "7", "--repo", "o/r", "--token", "tok", "--json"])
            self.assertEqual(r.code, 0)
            self.assertEqual(r.json()["title"], "Hi")
            call = self.gh.calls({"endpoint": "repos/o/r/issues/7"})[0]
            self.assertEqual(call.token, "tok")

`FakeGh(test)` changes `os.environ` (PATH, FAKE_GH_DIR; GH_TOKEN, GITHUB_TOKEN, GH_REPO and friends
removed) while the test lasts. Without `test` use it as a context manager (`with FakeGh() as gh:`) or with
`start()` / `stop()`. The format of the rules and of the call record is in the docstring of `fakes/gh`.
"""

import importlib.machinery
import importlib.util
import json
import os
import shutil
import subprocess
import tempfile
import unittest

TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
FAKES_DIR = os.path.join(TESTS_DIR, "fakes")
BIN_DIR = os.path.dirname(TESTS_DIR)  # github/, where the commands are
ENV_DIR = "FAKE_GH_DIR"
# Variables of the real environment that would change how gh or the scripts behave.
CLEARED_ENV = ("GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "GH_REPO",
               "GH_HOST", "GH_CONFIG_DIR", "GH_PROMPT_DISABLED", "GH_DEBUG")

HAS_JQ = shutil.which("jq") is not None


def _load_fake():
    """The module of `fakes/gh` (a script without extension), to reuse its matching code."""
    path = os.path.join(FAKES_DIR, "gh")
    loader = importlib.machinery.SourceFileLoader("fake_gh_script", path)
    spec = importlib.util.spec_from_loader("fake_gh_script", loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


_fake = _load_fake()


def require_jq(test=None):
    """Skips the test (`skipTest`) if there is no `jq` (the fake needs it for --jq)."""
    if not HAS_JQ:
        msg = "jq is not installed: the fake gh cannot apply --jq filters"
        if test is not None:
            test.skipTest(msg)
        raise unittest.SkipTest(msg)


def script(name):
    """Path of a script of github/ (`script("github-issue.sh")`)."""
    return os.path.join(BIN_DIR, name)


class Call(dict):
    """A call of the log: a dict (all the fields of `fakes/gh`) whose keys are also attributes."""

    def __getattr__(self, name):
        try:
            return self[name]
        except KeyError:
            raise AttributeError(name)


class Result:
    """What `FakeGh.run` returns: `code`, `stdout`, `stderr` (also `out`, `err`) and `json()`."""

    def __init__(self, code, stdout, stderr):
        self.code, self.stdout, self.stderr = code, stdout, stderr

    out = property(lambda self: self.stdout)
    err = property(lambda self: self.stderr)

    def json(self):
        """stdout parsed as JSON."""
        return json.loads(self.stdout)

    def __repr__(self):
        return "Result(code=%r, stdout=%r, stderr=%r)" % (self.code, self.stdout, self.stderr)


class FakeGh:
    """The fake gh of a test: a state folder (`dir`), its rules and its log of calls."""

    def __init__(self, test=None, version="2.45.0", session_token=None):
        """`test`: a TestCase (cleanup with addCleanup, skip without jq). `version`: what `gh --version`
        says (None: it fails). `session_token`: what `gh auth token` prints when GH_TOKEN is not set
        (None: no session, it fails with exit 1)."""
        require_jq(test)
        self.dir = None
        self.rules = []
        self.default_cwd = None
        self._saved = None
        self._version = version
        self._session_token = session_token
        self.start()
        if test is not None:
            test.addCleanup(self.stop)

    # -- life cycle --------------------------------------------------------

    def start(self):
        self.dir = tempfile.mkdtemp(prefix="fakegh-")
        self.default_cwd = os.path.join(self.dir, "cwd")  # a folder that is not a git repository
        os.mkdir(self.default_cwd)
        self.rules = []
        self._saved = dict(os.environ)
        for name in CLEARED_ENV:
            os.environ.pop(name, None)
        os.environ["PATH"] = FAKES_DIR + os.pathsep + self._saved.get("PATH", "")
        os.environ[ENV_DIR] = self.dir
        self._write_config()
        self._write_rules()
        open(self.calls_path, "a").close()
        return self

    def stop(self):
        if self._saved is not None:
            os.environ.clear()
            os.environ.update(self._saved)
            self._saved = None
        if self.dir:
            shutil.rmtree(self.dir, ignore_errors=True)
            self.dir = None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.stop()

    # -- configuration -----------------------------------------------------

    @property
    def calls_path(self):
        return os.path.join(self.dir, "calls.jsonl")

    def _write_config(self):
        with open(os.path.join(self.dir, "config.json"), "w", encoding="utf-8") as fh:
            json.dump({"version": self._version, "auth_token": self._session_token}, fh)

    def _write_rules(self):
        with open(os.path.join(self.dir, "responses.json"), "w", encoding="utf-8") as fh:
            json.dump(self.rules, fh)

    def set_version(self, version):
        """What `gh --version` says ("2.39.0" for the too-old case; None: the command fails)."""
        self._version = version
        self._write_config()

    def set_session_token(self, token):
        """What `gh auth token` prints (the stored session). None: no session (it fails). If GH_TOKEN is
        set in the environment of the call, `gh auth token` prints that one, like the real gh."""
        self._session_token = token
        self._write_config()

    def respond(self, match=None, stdout="", stderr="", exit=0, *, pages=None, responses=None, times=None,
                after=None, headers=None):
        """Adds a rule at the end (the first rule that matches a call answers it).

        `match`: dict, see the keys in the docstring of `fakes/gh` (None or {}: any call). `stdout`: text or
        any JSON value (written serialized on one line). `stderr`, `exit`: as they say. `pages`: list of
        JSON values, one per page, used with --paginate (without it, the first). `responses`: a list of
        dicts (`stdout`, `stderr`, `exit`, `pages`, `headers`), one per matching call, in order; when they run out
        the last one repeats, or the rule is skipped if `after="skip"`. `times`: the rule only answers its
        first N matching calls. `headers`: dict of response headers, written for calls with -i. Returns the index of the rule (the `rule` field of the calls it answered)."""
        rule = {"match": match or {}}
        if responses is not None:
            rule["responses"] = responses
        else:
            rule["stdout"], rule["stderr"], rule["exit"] = stdout, stderr, exit
            if pages is not None:
                rule["pages"] = pages
            if headers is not None:
                rule["headers"] = headers
        if times is not None:
            rule["times"] = times
        if after is not None:
            rule["after"] = after
        self.rules.append(rule)
        self._write_rules()
        return len(self.rules) - 1

    def respond_http_error(self, match, status, message, **kwargs):
        """A rule that fails like gh with an HTTP error: body on stdout, `gh: <message> (HTTP <status>)`
        on stderr, exit 1."""
        body = {"message": message, "status": str(status)}
        return self.respond(match, stdout=body, stderr="gh: %s (HTTP %s)" % (message, status), exit=1, **kwargs)

    def respond_graphql_errors(self, match, message, type="NOT_FOUND", exit=0, **kwargs):
        """A rule that answers a GraphQL error. With `exit=0` (the default) it arrives like an HTTP 200
        with an `errors` field and gh succeeds; with `exit=1` gh fails and also prints `gh: <message>`."""
        body = {"data": None, "errors": [{"type": type, "message": message, "path": []}]}
        return self.respond(match, stdout=body, stderr="gh: " + message if exit else "", exit=exit, **kwargs)

    def clear_rules(self):
        """Removes all the rules (and what they have consumed)."""
        self.rules = []
        self._write_rules()
        state = os.path.join(self.dir, "state.json")
        if os.path.exists(state):
            os.remove(state)

    # -- running -----------------------------------------------------------

    def run(self, argv, input=None, env=None, cwd=None, timeout=60):
        """Runs `argv` (a list, or a string for `bash -c`) with the fake gh first in the PATH and returns
        a `Result`. `input`: text for its stdin. `env`: dict added to the environment (a None value
        removes the variable). `cwd`: by default an empty folder that is not a git repository."""
        full = dict(os.environ)
        for k, v in (env or {}).items():
            if v is None:
                full.pop(k, None)
            else:
                full[k] = v
        if isinstance(argv, str):
            argv = ["bash", "-c", argv]
        p = subprocess.run(list(argv), input=input if input is not None else "", stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, universal_newlines=True, env=full,
                           cwd=cwd or self.default_cwd, timeout=timeout)
        return Result(p.returncode, p.stdout, p.stderr)

    # -- the log -----------------------------------------------------------

    def calls(self, match=None, kind=None):
        """The calls so far (a list of `Call`, oldest first). `match`: only those that satisfy that match
        dict (the same keys as the rules). `kind`: only that kind ("api", "version", "auth_token",
        "other"). By default, all of them."""
        found = []
        try:
            with open(self.calls_path, encoding="utf-8") as fh:
                lines = fh.read().splitlines()
        except OSError:
            lines = []
        for line in lines:
            if not line.strip():
                continue
            call = Call(json.loads(line))
            if kind is not None and call["kind"] != kind:
                continue
            if match and not _fake.matches(match, call):
                continue
            found.append(call)
        return found

    def api_calls(self, match=None):
        """`calls(match, kind="api")`."""
        return self.calls(match, kind="api")

    def last_call(self, match=None):
        """The last call (that satisfies `match`), or None."""
        found = self.calls(match)
        return found[-1] if found else None

    def clear_calls(self):
        """Empties the log."""
        open(self.calls_path, "w").close()
