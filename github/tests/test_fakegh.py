"""Smoke tests of the fake gh and of fakegh.py (they do not touch the scripts of github/)."""

import json
import os
import stat
import unittest

import fakegh


class FakeGhTest(unittest.TestCase):
    def setUp(self):
        self.gh = fakegh.FakeGh(self)

    def gh_run(self, *args, **kwargs):
        return self.gh.run(["gh"] + list(args), **kwargs)

    def test_script_is_executable_and_first_in_path(self):
        path = os.path.join(fakegh.FAKES_DIR, "gh")
        self.assertTrue(os.stat(path).st_mode & stat.S_IXUSR)
        self.assertEqual(self.gh.run("command -v gh").stdout.strip(), path)

    def test_environment_is_clean_and_restored(self):
        self.assertNotIn("GH_TOKEN", os.environ)
        self.assertEqual(os.environ["FAKE_GH_DIR"], self.gh.dir)
        saved = dict(os.environ)
        other = fakegh.FakeGh()
        other.stop()
        self.assertEqual(dict(os.environ), saved)

    def test_version_and_auth_token(self):
        self.assertIn("gh version 2.45.0", self.gh_run("--version").stdout)
        self.gh.set_version("2.39.1")
        self.assertIn("gh version 2.39.1", self.gh_run("--version").stdout)
        self.gh.set_version(None)
        self.assertEqual(self.gh_run("--version").code, 1)
        self.assertEqual(self.gh_run("auth", "token").code, 1)
        self.gh.set_session_token("ghp_session")
        self.assertEqual(self.gh_run("auth", "token").stdout, "ghp_session\n")
        self.assertEqual(self.gh_run("auth", "token", env={"GH_TOKEN": "env"}).stdout, "env\n")
        self.assertEqual(len(self.gh.calls(kind="version")), 3)

    def test_no_rule_fails_and_says_the_call(self):
        r = self.gh_run("api", "repos/o/r")
        self.assertEqual(r.code, 1)
        self.assertIn("no rule matches: gh api repos/o/r", r.stderr)
        self.assertIsNone(self.gh.last_call().rule)
        self.assertEqual(self.gh.last_call().exit, 1)

    def test_first_matching_rule_wins(self):
        self.gh.respond({"endpoint": "repos/o/r/issues/*"}, stdout={"which": "first"})
        self.gh.respond({"endpoint": "repos/o/r/issues/7"}, stdout={"which": "second"})
        self.gh.respond({}, stdout="catch-all")
        self.assertEqual(self.gh_run("api", "repos/o/r/issues/7").stdout, '{"which":"first"}\n')
        self.assertEqual(self.gh_run("api", "repos/o/r/other").stdout, "catch-all\n")
        self.assertEqual([c.rule for c in self.gh.calls()], [0, 2])

    def test_stderr_and_exit(self):
        self.gh.respond_http_error({"method": "DELETE"}, 404, "Not Found")
        r = self.gh_run("api", "-X", "DELETE", "repos/o/r/labels/x")
        self.assertEqual((r.code, r.stderr), (1, "gh: Not Found (HTTP 404)\n"))
        self.assertEqual(r.json()["status"], "404")

    def test_call_record_of_rest_and_token(self):
        self.gh.respond({}, stdout="[]")
        self.gh_run("api", "--method", "PATCH", "/repos/o/r/issues/3?x=1", "-f", "title=Hi", "-F", "n=5",
                    "-f", "labels[]=a", "-f", "labels[]=b", "-H", "Accept: application/json", "--paginate",
                    env={"GH_TOKEN": "tok-123"})
        self.gh_run("api", "repos/o/r")
        c1, c2 = self.gh.calls()
        self.assertEqual((c1.kind, c1.method, c1.effective_method), ("api", "PATCH", "PATCH"))
        self.assertEqual((c1.endpoint, c1.path, c1.url_params), ("repos/o/r/issues/3?x=1", "repos/o/r/issues/3",
                                                                 {"x": "1"}))
        self.assertEqual(c1.fields, {"title": "Hi", "n": "5", "labels[]": ["a", "b"]})
        self.assertEqual(c1.params, {"title": "Hi", "n": 5, "labels": ["a", "b"]})
        self.assertEqual(c1.headers, {"Accept": "application/json"})
        self.assertTrue(c1.paginate)
        self.assertTrue(c1.has_token)
        self.assertEqual(c1.token, "tok-123")
        self.assertFalse(c2.has_token)
        self.assertIsNone(c2.token)
        self.assertEqual((c2.method, c2.effective_method), (None, "GET"))
        self.assertNotIn("tok-123", " ".join(c1.argv))

    def test_matching_keys(self):
        self.gh.respond({"method": "POST", "path": "repos/o/r/issues", "fields": {"title": "T"}}, stdout="a")
        self.gh.respond({"args": ["labels", "--paginate"], "not": {"method": "POST"}}, stdout="b")
        self.gh.respond({"token": "tk", "endpoint": "user"}, stdout="c")
        self.assertEqual(self.gh_run("api", "repos/o/r/issues", "-f", "title=T").stdout, "a\n")
        self.assertEqual(self.gh_run("api", "repos/o/r/issues", "-f", "title=U").code, 1)
        self.assertEqual(self.gh_run("api", "repos/o/r/labels", "--paginate").stdout, "b\n")
        self.assertEqual(self.gh_run("api", "user").code, 1)
        self.assertEqual(self.gh_run("api", "user", env={"GH_TOKEN": "tk"}).stdout, "c\n")
        with self.assertRaises(AssertionError):
            self.assertTrue(self.gh.calls({"method": "DELETE"}))

    def test_graphql_with_fields(self):
        query = ('query($owner:String!,$n:Int!){ repositoryOwner(login:$owner){ id } } ')
        self.gh.respond({"mutation": "setIssueStatus"}, stdout={"data": {"m": 1}})
        self.gh.respond({"query": "repositoryOwner", "variables": {"n": 4}}, stdout={"data": {"q": 1}})
        r = self.gh_run("api", "graphql", "-f", "query=" + query, "-f", "owner=me", "-F", "n=4")
        self.assertEqual(r.json(), {"data": {"q": 1}})
        mutation = "mutation($i:ID!,$s:String!){ setIssueStatus(input:{issueId:$i,statusId:$s}){ issue{id} } }"
        r = self.gh_run("api", "graphql", "-f", "query=" + mutation, "-f", "i=I_1", "-f", "s=S_1")
        self.assertEqual(r.json(), {"data": {"m": 1}})
        q, m = self.gh.calls()
        self.assertEqual((q.operation, q.mutation, q.root_fields), ("query", None, ["repositoryOwner"]))
        self.assertEqual(q.variables, {"owner": "me", "n": 4})
        self.assertEqual((m.operation, m.mutation, m.variables), ("mutation", "setIssueStatus", {"i": "I_1",
                                                                                                "s": "S_1"}))
        self.assertEqual(self.gh.calls({"mutation": "setIssueStatus"}), [m])

    def test_graphql_alias_and_several_root_fields(self):
        self.gh.respond({}, stdout="{}")
        self.gh_run("api", "graphql", "-f", "query=mutation { a: addProjectV2ItemById(input:{x:1}){id} "
                    "deleteProjectV2Item(input:{y:{z:2}}){id} }")
        self.assertEqual(self.gh.last_call().root_fields, ["addProjectV2ItemById", "deleteProjectV2Item"])

    def test_input_from_stdin_is_recorded_as_json(self):
        self.gh.respond({"body": '"title":"Hello"'}, stdout={"number": 9})
        body = {"title": "Hello", "labels": ["x"]}
        r = self.gh_run("api", "repos/o/r/issues", "--input", "-", input=json.dumps(body))
        self.assertEqual(r.json(), {"number": 9})
        call = self.gh.last_call()
        self.assertEqual(call.body, body)
        self.assertEqual(call.effective_method, "POST")
        self.assertEqual(call.input, "-")
        self.assertEqual(json.loads(call.stdin), body)

    def test_graphql_input_body(self):
        self.gh.respond({"mutation": "deleteProjectV2"}, stdout="{}")
        body = {"query": "mutation($p:ID!){ deleteProjectV2(input:{projectId:$p}){clientMutationId} }",
                "variables": {"p": "PVT_1"}}
        self.gh_run("api", "graphql", "--input", "-", input=json.dumps(body))
        call = self.gh.last_call()
        self.assertEqual((call.mutation, call.variables), ("deleteProjectV2", {"p": "PVT_1"}))

    def test_jq_is_really_applied(self):
        self.gh.respond({}, stdout=[{"number": 1, "title": "a b"}, {"number": 2, "title": "c"}])
        r = self.gh_run("api", "repos/o/r/issues", "--jq", '.[] | "\\(.number)\\t\\(.title)"')
        self.assertEqual(r.stdout, "1\ta b\n2\tc\n")
        self.assertEqual(self.gh_run("api", "x", "-q", "length").stdout, "2\n")
        bad = self.gh_run("api", "x", "--jq", ".[ | broken")
        self.assertEqual(bad.code, 1)
        self.assertIn("jq failed", bad.stderr)

    def test_pagination(self):
        self.gh.respond({}, pages=[[{"n": 1}, {"n": 2}], [{"n": 3}]])
        self.assertEqual(self.gh_run("api", "x").stdout, '[{"n":1},{"n":2}]\n')
        r = self.gh_run("api", "x", "--paginate", "--jq", ".[].n")
        self.assertEqual(r.stdout, "1\n2\n3\n")
        r = self.gh_run("api", "x", "--paginate", "--slurp", "--jq", "add | length")
        self.assertEqual(r.stdout, "3\n")
        self.assertEqual(self.gh_run("api", "x", "--paginate").stdout, '[{"n":1},{"n":2}]\n[{"n":3}]\n')

    def test_include_writes_the_status_line_and_the_headers(self):
        self.gh.respond({"endpoint": "user"}, stdout={"login": "ann"}, headers={"X-Oauth-Scopes": "repo"})
        self.gh.respond_http_error({"endpoint": "gone"}, 404, "Not Found", headers={"X-A": "1"})
        self.gh.respond({"endpoint": "down"}, stderr="error connecting", exit=1)
        out = os.path.join(self.gh.dir, "out")  # read as bytes: the line ends matter

        def raw(*args):
            self.gh.run('gh api "$@" > "$OUT"'.replace('"$@"', " ".join(args)), env={"OUT": out})
            with open(out, "rb") as fh:
                return fh.read()

        head = b"HTTP/2.0 200 OK\nX-Oauth-Scopes: repo\r\n\r\n"
        self.assertEqual(raw("-i", "user"), head + b'{"login":"ann"}\n')
        self.assertEqual(raw("-i", "user", "--jq", ".login"), head + b"ann\n")
        self.assertEqual(raw("--include", "user", "--silent"), head)
        self.assertEqual(raw("user"), b'{"login":"ann"}\n')
        self.assertTrue(raw("-i", "gone").startswith(b"HTTP/2.0 404 Not Found\nX-A: 1\r\n\r\n{"))
        self.assertEqual(raw("-i", "down"), b"")
        self.assertEqual([c.include for c in self.gh.calls()], [True, True, True, False, True, True])

    def test_sequences_and_times(self):
        self.gh.respond({"method": "GET"}, responses=[{"stdout": "one"}, {"stdout": "two"}])
        self.gh.respond({"method": "POST"}, responses=[{"stdout": "p1"}], after="skip")
        self.gh.respond({"method": "POST"}, stdout="fallback", times=1)
        self.assertEqual([self.gh_run("api", "x").stdout for _ in range(3)], ["one\n", "two\n", "two\n"])
        posts = [self.gh_run("api", "x", "-X", "POST").stdout for _ in range(3)]
        self.assertEqual(posts, ["p1\n", "fallback\n", ""])  # the third finds no rule: it fails
        self.assertEqual(self.gh.last_call().exit, 1)

    def test_graphql_errors_helper_and_silent(self):
        self.gh.respond_graphql_errors({"mutation": "x"}, "Could not resolve to a node", exit=1)
        r = self.gh_run("api", "graphql", "-f", "query=mutation{x(input:{}){id}}")
        self.assertEqual(r.code, 1)
        self.assertIn("NOT_FOUND", r.stdout)
        self.assertEqual(r.stderr, "gh: Could not resolve to a node\n")
        self.gh.respond({}, stdout="data")
        self.assertEqual(self.gh_run("api", "y", "--silent").stdout, "")

    def test_clear(self):
        self.gh.respond({}, stdout="x")
        self.gh_run("api", "a")
        self.assertEqual(len(self.gh.api_calls()), 1)
        self.gh.clear_calls()
        self.assertEqual(self.gh.calls(), [])
        self.gh.clear_rules()
        self.assertEqual(self.gh_run("api", "a").code, 1)

    def test_run_env_cwd_and_stdin(self):
        r = self.gh.run("echo $FOO; pwd; cat", env={"FOO": "bar"}, input="in")
        self.assertEqual(r.stdout.split("\n")[:2], ["bar", self.gh.default_cwd])
        self.assertTrue(r.stdout.endswith("in"))
        self.assertEqual(self.gh.run(["git", "remote", "get-url", "origin"]).code != 0, True)


if __name__ == "__main__":
    unittest.main()
