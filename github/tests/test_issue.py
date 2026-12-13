"""Tests of github/github-issue.sh, subcommand by subcommand, against the fake gh (never GitHub).

For each subcommand they check the API call that is made (method, path, fields of the body or of the
GraphQL variables), the output in text and in JSON (the fields of the specification), the exit codes
and that the token reaches gh as GH_TOKEN and is never printed.
"""

import json
import re
import unittest
import urllib.parse

import fakegh

ISSUE_SH = fakegh.script("github-issue.sh")
TOK = "ghp_testtoken0001"
SECRET = "ghp_SECRET0123456789"

# The fields of an issue in the JSON of the command, in order.
ISSUE_FIELDS = ["number", "title", "body", "state", "state_reason", "labels", "assignees", "author", "url",
                "node_id", "created_at", "closed_at", "blocked_by"]
LABEL_FIELDS = ["name", "color", "description"]
COMMENT_FIELDS = ["id", "author", "body", "created_at", "node_id", "url"]


def issue(number=7, title="Hello", **kw):
    """An issue as the REST API of GitHub gives it."""
    data = {
        "number": number, "title": title, "body": "The body", "state": "open", "state_reason": None,
        "labels": [{"name": "bug", "color": "d73a4a"}], "assignees": [{"login": "ann"}],
        "user": {"login": "me"}, "html_url": "https://github.com/o/r/issues/%d" % number,
        "node_id": "I_kw%d" % number, "created_at": "2026-01-02T03:04:05Z", "closed_at": None,
        "issue_dependencies_summary": {"blocked_by": 2},
    }
    data.update(kw)
    return data


def pr(number):
    """A pull request, which the issues API also lists."""
    return issue(number, "A pull request", pull_request={"url": "https://api.github.com/x"})


def comment(id_, body="a comment", user="bob"):
    return {"id": id_, "user": {"login": user}, "body": body, "created_at": "2026-02-03T04:05:06Z",
            "html_url": "https://github.com/o/r/issues/7#issuecomment-%d" % id_, "node_id": "IC_kw%d" % id_}


def label(name="bug", color="d73a4a", description="Something is broken"):
    return {"name": name, "color": color, "description": description}


def graphql_data(issue_id="I_1", status="Todo", statuses=("Todo", "In Progress", "Done"), state="OPEN"):
    """The answer of the GraphQL query of `status`."""
    return {"data": {"repository": {
        "issue": {"id": issue_id, "state": state, "status": {"name": status} if status else None},
        "planningStatuses": {"nodes": [{"id": "S_%d" % i, "name": n} for i, n in enumerate(statuses)]},
    }}}


def one_line(test, result):
    """The stdout is exactly one line (JSON on a single line)."""
    test.assertTrue(result.stdout.endswith("\n"), result)
    test.assertEqual(result.stdout.count("\n"), 1, result)


class Base(unittest.TestCase):
    def setUp(self):
        self.gh = fakegh.FakeGh(self)

    def sh(self, *args, **kwargs):
        """Runs github-issue.sh with the repository and the token."""
        return self.gh.run([ISSUE_SH, *args, "--repo", "o/r", "--token", TOK], **kwargs)

    def bare(self, *args, **kwargs):
        """Runs github-issue.sh exactly as given."""
        return self.gh.run([ISSUE_SH, *args], **kwargs)

    def apis(self, match=None):
        return self.gh.api_calls(match)

    def sequence(self):
        """The API calls as `METHOD path` (without the query string), in order."""
        return ["%s %s" % (c.effective_method, c.path) for c in self.apis()]

    def ok(self, result):
        self.assertEqual(result.code, 0, result)
        return result

    def err(self, result, code, text=None):
        self.assertEqual(result.code, code, result)
        self.assertEqual(result.stdout, "", result)
        self.assertTrue(result.stderr.startswith("github-issue.sh: error: "), result.stderr)
        if text:
            self.assertIn(text, result.stderr)
        return result

    def label_exists(self, name="bug"):
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/labels/%s" % urllib.parse.quote(name, safe="")},
                        stdout=label(name))

    def label_missing(self, name):
        self.gh.respond_http_error({"method": "GET", "endpoint": "repos/o/r/labels/%s" % urllib.parse.quote(name, safe="")},
                                   404, "Not Found")


class CreateTest(Base):
    def setUp(self):
        super().setUp()
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/labels"}, stdout=label("x"))
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues"}, stdout=issue(12, "New one"))

    def test_text_output_is_only_the_number(self):
        r = self.ok(self.sh("create", "--title", "New one"))
        self.assertEqual((r.stdout, r.stderr), ("12\n", ""))
        self.assertEqual(self.sequence(), ["POST repos/o/r/issues"])
        call = self.apis()[0]
        self.assertEqual(call.body, {"title": "New one"})  # no body, labels, assignees or milestone
        self.assertEqual(call.jq, ".number")

    def test_json_output(self):
        r = self.ok(self.sh("create", "--title", "New one", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ISSUE_FIELDS)
        self.assertEqual(data["number"], 12)
        self.assertEqual(data["title"], "New one")
        self.assertEqual(data["body"], "The body")
        self.assertEqual(data["state"], "open")
        self.assertIsNone(data["state_reason"])
        self.assertEqual(data["labels"], ["bug"])
        self.assertEqual(data["assignees"], ["ann"])
        self.assertEqual(data["author"], "me")
        self.assertEqual(data["url"], "https://github.com/o/r/issues/12")
        self.assertEqual(data["node_id"], "I_kw12")
        self.assertEqual(data["created_at"], "2026-01-02T03:04:05Z")
        self.assertIsNone(data["closed_at"])
        self.assertEqual(data["blocked_by"], 2)

    def test_json_defaults_for_missing_values(self):
        self.gh.clear_rules()
        self.gh.respond({"method": "POST"}, stdout=issue(3, "Bare", body=None, user=None, labels=[],
                                                          assignees=[], issue_dependencies_summary=None))
        data = self.ok(self.sh("create", "--title", "Bare", "--json")).json()
        self.assertEqual((data["body"], data["author"], data["labels"], data["assignees"], data["blocked_by"]),
                         ("", "ghost", [], [], 0))

    def test_fields_of_the_body(self):
        self.label_exists("bug")
        self.label_exists("p1")
        self.ok(self.sh("create", "--title", "T", "--body", "Some text", "--label", "bug", "--label=p1",
                        "--assignee", "ann", "--assignee=bob", "--milestone", "4"))
        call = self.apis({"method": "POST", "path": "repos/o/r/issues"})[0]
        self.assertEqual(call.body, {"title": "T", "body": "Some text", "labels": ["bug", "p1"],
                                     "assignees": ["ann", "bob"], "milestone": 4})
        self.assertEqual(call.input, "-")

    def test_empty_body_is_sent(self):
        self.ok(self.sh("create", "--title", "T", "--body", ""))
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/issues"})[0].body,
                         {"title": "T", "body": ""})

    def test_labels_that_exist_are_not_created(self):
        self.label_exists("bug")
        self.label_exists("p1")
        self.ok(self.sh("create", "--title", "T", "--label", "bug", "--label", "p1"))
        self.assertEqual(self.sequence(), ["GET repos/o/r/labels/bug", "GET repos/o/r/labels/p1",
                                           "POST repos/o/r/issues"])

    def test_labels_that_do_not_exist_are_created_first(self):
        self.label_exists("bug")
        self.label_missing("brand new")
        self.ok(self.sh("create", "--title", "T", "--label", "bug", "--label", "brand new"))
        self.assertEqual(self.sequence(), [
            "GET repos/o/r/labels/bug",
            "GET repos/o/r/labels/brand%20new",
            "POST repos/o/r/labels",
            "POST repos/o/r/issues",
        ])
        create = self.apis({"method": "POST", "path": "repos/o/r/labels"})[0]
        self.assertEqual(create.body, {"name": "brand new"})
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/issues"})[0].body["labels"],
                         ["bug", "brand new"])

    def test_non_ascii_label_name_is_encoded_in_the_path(self):
        self.gh.respond_http_error({"method": "GET", "endpoint": "repos/o/r/labels/*"}, 404, "Not Found")
        self.ok(self.sh("create", "--title", "T", "--label", "área/ñ"))
        self.assertEqual(self.apis()[0].endpoint, "repos/o/r/labels/%C3%A1rea%2F%C3%B1")
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/labels"})[0].body, {"name": "área/ñ"})

    def test_label_check_failure_stops_before_creating_the_issue(self):
        self.gh.respond_http_error({"method": "GET", "endpoint": "repos/o/r/labels/*"}, 500, "Server Error")
        self.err(self.sh("create", "--title", "T", "--label", "bug"), 1, "Server Error")
        self.assertEqual(self.apis({"method": "POST"}), [])

    def test_body_file_from_stdin(self):
        text = 'Line 1 "quoted"\n\n- ñ \\ back\n\ttab\n\n'
        r = self.ok(self.sh("create", "--title", "T", "--body-file", "-", input=text, env={"LC_ALL": "C.UTF-8"}))
        self.assertEqual(r.stdout, "12\n")
        call = self.apis({"method": "POST", "path": "repos/o/r/issues"})[0]
        self.assertEqual(call.body, {"title": "T", "body": text})

    def test_body_file_from_a_file(self):
        import os
        import tempfile
        folder = tempfile.mkdtemp(prefix="issue-body-")
        self.addCleanup(__import__("shutil").rmtree, folder, ignore_errors=True)
        path = os.path.join(folder, "note.md")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("From a file\nsecond line\n")
        self.ok(self.sh("create", "--title", "T", "--body-file=" + path))
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/issues"})[0].body["body"],
                         "From a file\nsecond line\n")

    def test_body_file_that_does_not_exist_is_a_usage_error(self):
        self.err(self.sh("create", "--title", "T", "--body-file", "/nonexistent/x.md"), 2, "cannot read body file")
        self.assertEqual(self.gh.calls(), [])

    def test_title_and_body_with_special_characters(self):
        title = 'He said "hi" \\ and\ttabbed'
        body = "a\nb\r\nc \x01 end"
        self.ok(self.sh("create", "--title", title, "--body", body))
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/issues"})[0].body,
                         {"title": title, "body": body})

    def test_milestone_by_number_needs_no_lookup(self):
        self.ok(self.sh("create", "--title", "T", "--milestone", "3"))
        self.assertEqual(self.sequence(), ["POST repos/o/r/issues"])
        self.assertEqual(self.apis()[0].body["milestone"], 3)

    def test_milestone_by_title(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/milestones"},
                        pages=[[{"number": 2, "title": "v0.9"}], [{"number": 5, "title": "v1.0"}]])
        self.ok(self.sh("create", "--title", "T", "--milestone", "v1.0"))
        lookup = self.apis({"method": "GET", "path": "repos/o/r/milestones"})[0]
        self.assertEqual(lookup.endpoint, "repos/o/r/milestones?state=all&per_page=100")
        self.assertTrue(lookup.paginate)
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/issues"})[0].body["milestone"], 5)

    def test_milestone_not_found_is_3_and_creates_nothing(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/milestones"}, pages=[[{"number": 2, "title": "v0.9"}]])
        r = self.err(self.sh("create", "--title", "T", "--milestone", "v9"), 3, "milestone not found: v9")
        self.assertEqual(r.stdout, "")
        self.assertEqual(self.apis({"method": "POST"}), [])

    def test_milestone_title_is_compared_exactly(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/milestones"},
                        pages=[[{"number": 2, "title": 'v1 "x"'}, {"number": 3, "title": "v1"}]])
        self.ok(self.sh("create", "--title", "T", "--milestone", "v1"))
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/issues"})[0].body["milestone"], 3)

    def test_usage_errors(self):
        for args, text in (
            ([], "--title is required"),
            (["--body", "x"], "--title is required"),
            (["--title", ""], "--title is required"),
            (["--title", "T", "--body", "x", "--body-file", "-"], "not both"),
            (["--title", "T", "--bogus"], "unknown option: --bogus"),
            (["--title", "T", "-x"], "unknown option: -x"),
            (["--title"], "requires a value"),
            (["--title", "T", "--label"], "requires a value"),
            (["--title", "T", "extra"], "unexpected argument: extra"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("create", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_api_errors(self):
        self.gh.clear_rules()
        for status, message, code in ((401, "Bad credentials", 4), (404, "Not Found", 3),
                                      (422, "Validation Failed", 1)):
            with self.subTest(status=status):
                self.gh.clear_rules()
                self.gh.respond_http_error({"method": "POST"}, status, message)
                self.err(self.sh("create", "--title", "T"), code, message)


class ViewTest(Base):
    def setUp(self):
        super().setUp()
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/7"}, stdout=issue())

    def test_text_output(self):
        r = self.ok(self.sh("view", "7"))
        self.assertEqual(r.stderr, "")
        lines = r.stdout.splitlines()
        self.assertEqual(lines[0], "#7 Hello")
        self.assertEqual(lines[1:7], ["State: open", "Author: me", "Labels: bug", "Assignees: ann",
                                      "URL: https://github.com/o/r/issues/7", "Created: 2026-01-02T03:04:05Z"])
        self.assertIn("Blocked by: 2 open issue(s)", lines)
        self.assertEqual(lines[-1], "The body")
        self.assertNotIn("Closed:", r.stdout)
        self.assertEqual(self.sequence(), ["GET repos/o/r/issues/7"])

    def test_text_of_a_closed_issue(self):
        self.gh.clear_rules()
        self.gh.respond({}, stdout=issue(state="closed", state_reason="not_planned",
                                         closed_at="2026-03-04T00:00:00Z", issue_dependencies_summary={"blocked_by": 0}))
        r = self.ok(self.sh("view", "7"))
        self.assertIn("State: closed (not_planned)", r.stdout)
        self.assertIn("Closed: 2026-03-04T00:00:00Z", r.stdout)
        self.assertNotIn("Blocked by", r.stdout)

    def test_json_fields(self):
        r = self.ok(self.sh("view", "7", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ISSUE_FIELDS)
        self.assertEqual(data["number"], 7)
        self.assertEqual(data["labels"], ["bug"])
        self.assertEqual(data["author"], "me")
        self.assertEqual(data["blocked_by"], 2)
        self.assertNotIn("comments", data)
        self.assertEqual(self.sequence(), ["GET repos/o/r/issues/7"])

    def test_json_of_a_closed_issue(self):
        self.gh.clear_rules()
        self.gh.respond({}, stdout=issue(state="closed", state_reason="completed", closed_at="2026-03-04T00:00:00Z"))
        data = self.ok(self.sh("view", "7", "--json")).json()
        self.assertEqual((data["state"], data["state_reason"], data["closed_at"]),
                         ("closed", "completed", "2026-03-04T00:00:00Z"))

    def test_json_with_comments(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues/7/comments"},
                        pages=[[comment(1, "first\nsecond"), comment(2, "two", "cat")], [comment(3, None, "dan")]])
        r = self.ok(self.sh("view", "7", "--comments", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ISSUE_FIELDS + ["comments"])
        self.assertEqual(data["title"], "Hello")
        self.assertEqual([list(c) for c in data["comments"]], [COMMENT_FIELDS] * 3)
        self.assertEqual([c["id"] for c in data["comments"]], [1, 2, 3])
        self.assertEqual(data["comments"][0], {"id": 1, "author": "bob", "body": "first\nsecond",
                                                "created_at": "2026-02-03T04:05:06Z", "node_id": "IC_kw1",
                                                "url": "https://github.com/o/r/issues/7#issuecomment-1"})
        self.assertEqual((data["comments"][1]["author"], data["comments"][2]["body"]), ("cat", ""))
        call = self.apis({"path": "repos/o/r/issues/7/comments"})[0]
        self.assertEqual(call.endpoint, "repos/o/r/issues/7/comments?per_page=100")
        self.assertTrue(call.paginate)

    def test_json_with_no_comments(self):
        self.gh.respond({"path": "repos/o/r/issues/7/comments"}, stdout=[])
        data = self.ok(self.sh("view", "7", "--comments", "--json")).json()
        self.assertEqual(data["comments"], [])
        self.assertEqual(data["number"], 7)

    def test_text_with_comments(self):
        self.gh.respond({"path": "repos/o/r/issues/7/comments"}, stdout=[comment(11, "Looks good"), comment(12, "Thanks", "cat")])
        r = self.ok(self.sh("view", "7", "--comments"))
        self.assertTrue(r.stdout.startswith("#7 Hello\n"))
        self.assertIn("The body\n", r.stdout)
        self.assertIn("--- Comment 11 by bob on 2026-02-03T04:05:06Z ---\nLooks good\n", r.stdout)
        self.assertIn("--- Comment 12 by cat on 2026-02-03T04:05:06Z ---\nThanks\n", r.stdout)
        self.assertLess(r.stdout.index("The body"), r.stdout.index("Comment 11"))

    def test_without_comments_flag_comments_are_not_read(self):
        self.ok(self.sh("view", "7"))
        self.assertEqual(self.apis({"path": "repos/o/r/issues/7/comments"}), [])

    def test_flag_position_is_free(self):
        self.gh.respond({"path": "repos/o/r/issues/7/comments"}, stdout=[])
        for args in (["--comments", "7"], ["7", "--comments"]):
            with self.subTest(args=args):
                self.assertEqual(self.ok(self.sh("view", *args, "--json")).json()["comments"], [])

    def test_issue_that_does_not_exist_is_3(self):
        self.gh.clear_rules()
        self.gh.respond_http_error({"method": "GET"}, 404, "Not Found")
        self.err(self.sh("view", "99"), 3, "Not Found")
        self.err(self.sh("view", "99", "--json"), 3, "Not Found")
        self.err(self.sh("view", "99", "--comments"), 3, "Not Found")

    def test_comments_that_fail(self):
        self.gh.respond_http_error({"path": "repos/o/r/issues/7/comments"}, 500, "Server Error")
        self.err(self.sh("view", "7", "--comments"), 1, "Server Error")

    def test_no_permissions_is_4(self):
        self.gh.clear_rules()
        self.gh.respond_http_error({}, 403, "Resource not accessible by personal access token")
        self.err(self.sh("view", "7"), 4)


class ListTest(Base):
    def url(self, state="open", page=1):
        return "repos/o/r/issues?state=%s&sort=created&direction=asc&per_page=100&page=%d" % (state, page)

    def test_text_output_without_pull_requests(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"},
                        stdout=[issue(1, "First"), pr(2), issue(3, "Third", labels=[{"name": "a"}, {"name": "b"}]),
                                issue(4, "Closed one", state="closed", labels=[])])
        r = self.ok(self.sh("list"))
        self.assertEqual(r.stdout, "1\topen\tFirst\tbug\n3\topen\tThird\ta,b\n4\tclosed\tClosed one\t\n")
        call = self.apis()[0]
        self.assertEqual((call.effective_method, call.endpoint), ("GET", self.url()))
        self.assertFalse(call.paginate)

    def test_json_output(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[issue(1, "First"), pr(2), issue(3, "Third")])
        r = self.ok(self.sh("list", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual([i["number"] for i in data], [1, 3])
        expected = [f for f in ISSUE_FIELDS if f != "body"]
        self.assertEqual([list(i) for i in data], [expected, expected])
        self.assertEqual(data[0]["labels"], ["bug"])
        self.assertEqual(data[0]["assignees"], ["ann"])

    def test_empty_list(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[])
        r = self.ok(self.sh("list"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        r = self.ok(self.sh("list", "--json"))
        self.assertEqual(r.stdout, "[]\n")

    def test_list_that_has_only_pull_requests_is_empty(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[pr(1), pr(2)])
        self.assertEqual(self.ok(self.sh("list")).stdout, "")
        self.assertEqual(self.ok(self.sh("list", "--json")).stdout, "[]\n")

    def test_state_option(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[])
        for state in ("open", "closed", "all"):
            with self.subTest(state=state):
                self.gh.clear_calls()
                self.ok(self.sh("list", "--state", state))
                self.assertEqual(self.apis()[0].endpoint, self.url(state))
        self.gh.clear_calls()
        self.ok(self.sh("list", "--state=closed"))
        self.assertEqual(self.apis()[0].endpoint, self.url("closed"))

    def test_label_and_assignee_filters(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[])
        self.ok(self.sh("list", "--label", "bug", "--label", "good first", "--assignee", "ann"))
        self.assertEqual(self.apis()[0].endpoint, self.url() .replace("&page=1", "") + "&labels=bug,good%20first&assignee=ann&page=1")

    def test_limit_stops_early(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[issue(n, "I%d" % n) for n in range(1, 6)])
        r = self.ok(self.sh("list", "--limit", "2"))
        self.assertEqual(r.stdout, "1\topen\tI1\tbug\n2\topen\tI2\tbug\n")
        r = self.ok(self.sh("list", "--limit=3", "--json"))
        self.assertEqual([i["number"] for i in r.json()], [1, 2, 3])

    def test_limit_does_not_count_pull_requests(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[pr(1), issue(2), pr(3), issue(4), issue(5)])
        r = self.ok(self.sh("list", "--limit", "2", "--json"))
        self.assertEqual([i["number"] for i in r.json()], [2, 4])

    def test_default_limit_is_30(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[issue(n) for n in range(1, 51)])
        r = self.ok(self.sh("list", "--json"))
        self.assertEqual([i["number"] for i in r.json()], list(range(1, 31)))
        self.assertEqual(len(self.apis()), 1)

    def test_limit_0_reads_all_the_pages(self):
        page1 = [issue(n) for n in range(1, 100)] + [pr(100)]  # 100 items (a PR among them): there is a next page
        page2 = [issue(101), pr(102), issue(103)]
        self.gh.respond({"endpoint": self.url(page=1)}, stdout=page1)
        self.gh.respond({"endpoint": self.url(page=2)}, stdout=page2)
        r = self.ok(self.sh("list", "--limit", "0", "--json"))
        self.assertEqual([i["number"] for i in r.json()], list(range(1, 100)) + [101, 103])
        self.assertEqual([c.endpoint for c in self.apis()], [self.url(page=1), self.url(page=2)])

    def test_limit_across_pages(self):
        self.gh.respond({"endpoint": self.url(page=1)}, stdout=[issue(n) for n in range(1, 101)])
        self.gh.respond({"endpoint": self.url(page=2)}, stdout=[issue(n) for n in range(101, 151)])
        r = self.ok(self.sh("list", "--limit", "120", "--json"))
        self.assertEqual([i["number"] for i in r.json()], list(range(1, 121)))
        self.assertEqual(len(self.apis()), 2)

    def test_a_short_page_is_the_last_one(self):
        self.gh.respond({"endpoint": self.url(page=1)}, stdout=[issue(n) for n in range(1, 11)])
        self.ok(self.sh("list", "--limit", "0"))
        self.assertEqual(len(self.apis()), 1)

    def test_search(self):
        self.gh.respond({"method": "GET", "path": "search/issues"},
                        stdout={"items": [issue(5, "Found"), pr(6), issue(8, "Found too")]})
        r = self.ok(self.sh("list", "--search", "login in:title", "--state", "closed", "--label", "bug",
                            "--assignee", "ann"))
        self.assertEqual(r.stdout, "5\topen\tFound\tbug\n8\topen\tFound too\tbug\n")
        call = self.apis()[0]
        self.assertEqual(call.path, "search/issues")
        params = {k: urllib.parse.unquote(v) for k, v in call.url_params.items()}
        self.assertEqual(params["q"], 'repo:o/r is:issue is:closed label:"bug" assignee:ann login in:title')
        self.assertEqual((params["sort"], params["order"], params["per_page"], params["page"]),
                         ("created", "asc", "100", "1"))

    def test_search_with_all_states_has_no_is_state(self):
        self.gh.respond({"method": "GET", "path": "search/issues"}, stdout={"items": []})
        self.ok(self.sh("list", "--search", "x", "--state", "all"))
        q = urllib.parse.unquote(self.apis()[0].url_params["q"])
        self.assertEqual(q, "repo:o/r is:issue x")

    def test_search_json_and_limit(self):
        self.gh.respond({"method": "GET", "path": "search/issues"},
                        stdout={"items": [issue(n) for n in range(1, 6)]})
        r = self.ok(self.sh("list", "--search", "x", "--limit", "2", "--json"))
        self.assertEqual([i["number"] for i in r.json()], [1, 2])

    def test_usage_errors(self):
        for args, text in (
            (["--state", "bogus"], "invalid --state"),
            (["--limit", "abc"], "invalid --limit"),
            (["--limit", "-1"], "invalid --limit"),
            (["--limit", "1.5"], "invalid --limit"),
            (["--bogus"], "unknown option: --bogus"),
            (["--state"], "requires a value"),
            (["extra"], "unexpected argument: extra"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("list", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_api_errors(self):
        self.gh.respond_http_error({"method": "GET"}, 404, "Not Found")
        self.err(self.sh("list"), 3, "Not Found")


class EditTest(Base):
    def setUp(self):
        super().setUp()
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/issues/7"}, stdout=issue())
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/7"},
                        stdout=issue(title="New title", labels=[{"name": "bug"}, {"name": "p1"}]))

    def test_title_and_body(self):
        r = self.ok(self.sh("edit", "7", "--title", "New title", "--body", "New body"))
        self.assertEqual(r.stdout, "7\topen\tNew title\tbug,p1\n")
        self.assertEqual(self.sequence(), ["PATCH repos/o/r/issues/7", "GET repos/o/r/issues/7"])
        self.assertEqual(self.apis()[0].body, {"title": "New title", "body": "New body"})

    def test_only_the_title(self):
        self.ok(self.sh("edit", "7", "--title=Only"))
        self.assertEqual(self.apis()[0].body, {"title": "Only"})

    def test_body_from_stdin(self):
        self.ok(self.sh("edit", "7", "--body-file", "-", input="From stdin\n\nlast\n"))
        self.assertEqual(self.apis()[0].body, {"body": "From stdin\n\nlast\n"})

    def test_empty_title_is_sent(self):
        # the API will reject it, but the command does not decide that
        self.ok(self.sh("edit", "7", "--title", ""))
        self.assertEqual(self.apis()[0].body, {"title": ""})

    def test_json_output_is_the_issue_read_at_the_end(self):
        r = self.ok(self.sh("edit", "7", "--title", "New title", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ISSUE_FIELDS)
        self.assertEqual((data["number"], data["title"], data["labels"]), (7, "New title", ["bug", "p1"]))
        self.assertEqual(self.apis()[-1].effective_method, "GET")

    def test_add_labels_creating_the_missing_ones(self):
        self.label_exists("p1")
        self.label_missing("new label")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/labels"}, stdout=label("new label"))
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/labels"}, stdout=[])
        self.ok(self.sh("edit", "7", "--add-label", "p1", "--add-label=new label"))
        self.assertEqual(self.sequence(), [
            "GET repos/o/r/labels/p1",
            "GET repos/o/r/labels/new%20label",
            "POST repos/o/r/labels",
            "POST repos/o/r/issues/7/labels",
            "GET repos/o/r/issues/7",
        ])
        self.assertEqual(self.apis({"method": "POST", "path": "repos/o/r/issues/7/labels"})[0].body,
                         {"labels": ["p1", "new label"]})

    def test_remove_labels(self):
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/issues/7/labels/*"}, stdout=[])
        self.ok(self.sh("edit", "7", "--remove-label", "bug", "--remove-label", "good first"))
        self.assertEqual(self.sequence(), ["DELETE repos/o/r/issues/7/labels/bug",
                                           "DELETE repos/o/r/issues/7/labels/good%20first",
                                           "GET repos/o/r/issues/7"])

    def test_removing_a_label_the_issue_does_not_have_is_not_an_error(self):
        self.gh.respond_http_error({"method": "DELETE", "endpoint": "repos/o/r/issues/7/labels/gone"}, 404, "Label does not exist")
        r = self.ok(self.sh("edit", "7", "--remove-label", "gone"))
        self.assertEqual(r.stderr, "")
        self.assertEqual(r.stdout, "7\topen\tNew title\tbug,p1\n")
        self.assertEqual(self.sequence(), ["DELETE repos/o/r/issues/7/labels/gone", "GET repos/o/r/issues/7"])
        r = self.ok(self.sh("edit", "7", "--remove-label", "gone", "--json"))
        self.assertEqual(r.json()["number"], 7)

    def test_a_missing_label_does_not_stop_the_next_ones(self):
        self.gh.respond_http_error({"method": "DELETE", "endpoint": "repos/o/r/issues/7/labels/gone"}, 404, "Not Found")
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/issues/7/labels/bug"}, stdout=[])
        self.ok(self.sh("edit", "7", "--remove-label", "gone", "--remove-label", "bug"))
        self.assertEqual(self.sequence()[:2], ["DELETE repos/o/r/issues/7/labels/gone",
                                               "DELETE repos/o/r/issues/7/labels/bug"])

    def test_other_errors_removing_a_label_are_not_ignored(self):
        self.gh.respond_http_error({"method": "DELETE"}, 500, "Server Error")
        self.err(self.sh("edit", "7", "--remove-label", "bug"), 1, "Server Error")
        self.gh.clear_rules()
        self.gh.respond_http_error({"method": "DELETE"}, 403, "Forbidden")
        self.err(self.sh("edit", "7", "--remove-label", "bug"), 4)

    def test_assignees(self):
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/assignees"}, stdout={})
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/issues/7/assignees"}, stdout={})
        self.ok(self.sh("edit", "7", "--add-assignee", "bob", "--add-assignee=cat", "--remove-assignee", "ann"))
        self.assertEqual(self.sequence(), ["POST repos/o/r/issues/7/assignees",
                                           "DELETE repos/o/r/issues/7/assignees", "GET repos/o/r/issues/7"])
        self.assertEqual(self.apis()[0].body, {"assignees": ["bob", "cat"]})
        self.assertEqual(self.apis()[1].body, {"assignees": ["ann"]})

    def test_everything_at_once_in_order(self):
        self.label_exists("p1")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/labels"}, stdout=[])
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/issues/7/labels/bug"}, stdout=[])
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/assignees"}, stdout={})
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/issues/7/assignees"}, stdout={})
        self.ok(self.sh("edit", "7", "--title", "T", "--add-label", "p1", "--remove-label", "bug",
                        "--add-assignee", "bob", "--remove-assignee", "ann"))
        self.assertEqual(self.sequence(), [
            "PATCH repos/o/r/issues/7",
            "GET repos/o/r/labels/p1",
            "POST repos/o/r/issues/7/labels",
            "DELETE repos/o/r/issues/7/labels/bug",
            "POST repos/o/r/issues/7/assignees",
            "DELETE repos/o/r/issues/7/assignees",
            "GET repos/o/r/issues/7",
        ])

    def test_nothing_to_change_is_a_usage_error(self):
        self.err(self.sh("edit", "7"), 2, "nothing to change")
        self.assertEqual(self.gh.calls(), [])

    def test_issue_that_does_not_exist_is_3(self):
        self.gh.clear_rules()
        self.gh.respond_http_error({"method": "PATCH"}, 404, "Not Found")
        self.err(self.sh("edit", "99", "--title", "x"), 3, "Not Found")
        self.gh.clear_rules()
        self.gh.respond_http_error({"method": "DELETE"}, 404, "Not Found")
        self.gh.respond_http_error({"method": "GET"}, 404, "Not Found")
        self.err(self.sh("edit", "99", "--remove-label", "x"), 3, "Not Found")

    def test_usage_errors(self):
        for args, text in (
            (["abc", "--title", "x"], "invalid issue number"),
            (["--title", "x"], "missing argument"),
            (["7", "--title", "x", "--bogus"], "unknown option: --bogus"),
            (["7", "--body", "x", "--body-file", "-"], "not both"),
            (["7", "8", "--title", "x"], "unexpected argument: 8"),
            (["7", "--add-label"], "requires a value"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("edit", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class CommentTest(Base):
    def setUp(self):
        super().setUp()
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/comments"}, stdout=comment(99))

    def test_text_output_is_only_the_id(self):
        r = self.ok(self.sh("comment", "7", "--body", "Fixed in abc123"))
        self.assertEqual((r.stdout, r.stderr), ("99\n", ""))
        self.assertEqual(self.sequence(), ["POST repos/o/r/issues/7/comments"])
        self.assertEqual(self.apis()[0].body, {"body": "Fixed in abc123"})

    def test_json_output(self):
        r = self.ok(self.sh("comment", "7", "--body", "x", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), {"id": 99, "url": "https://github.com/o/r/issues/7#issuecomment-99"})
        self.assertEqual(list(r.json()), ["id", "url"])

    def test_body_from_stdin(self):
        text = "Multi\nline \"text\"\n"
        self.ok(self.sh("comment", "7", "--body-file", "-", input=text))
        self.assertEqual(self.apis()[0].body, {"body": text})

    def test_option_before_the_number(self):
        self.ok(self.sh("comment", "--body=hi", "7"))
        self.assertEqual(self.apis()[0].endpoint, "repos/o/r/issues/7/comments")

    def test_issue_that_does_not_exist_is_3(self):
        self.gh.clear_rules()
        self.gh.respond_http_error({"method": "POST"}, 404, "Not Found")
        self.err(self.sh("comment", "99", "--body", "x"), 3, "Not Found")

    def test_usage_errors(self):
        for args, text in (
            (["7"], "--body or --body-file is required"),
            (["--body", "x"], "missing argument"),
            (["abc", "--body", "x"], "invalid issue number"),
            (["7", "--body", "x", "--body-file", "-"], "not both"),
            (["7", "--body", "x", "--bogus"], "unknown option: --bogus"),
            (["7", "--body"], "requires a value"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("comment", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class CloseReopenTest(Base):
    def closed(self, reason="completed"):
        return issue(state="closed", state_reason=reason, closed_at="2026-03-04T00:00:00Z")

    def test_close_defaults_to_completed(self):
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/issues/7"}, stdout=self.closed())
        r = self.ok(self.sh("close", "7"))
        self.assertEqual(r.stdout, "7\tclosed\tHello\tbug\n")
        self.assertEqual(self.sequence(), ["PATCH repos/o/r/issues/7"])
        self.assertEqual(self.apis()[0].body, {"state": "closed", "state_reason": "completed"})

    def test_close_not_planned_with_a_comment(self):
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/comments"}, stdout=comment(5))
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/issues/7"}, stdout=self.closed("not_planned"))
        r = self.ok(self.sh("close", "7", "--reason", "not_planned", "--comment", "Duplicate of #3", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ISSUE_FIELDS)
        self.assertEqual((data["state"], data["state_reason"], data["closed_at"]),
                         ("closed", "not_planned", "2026-03-04T00:00:00Z"))
        # the comment is added before closing
        self.assertEqual(self.sequence(), ["POST repos/o/r/issues/7/comments", "PATCH repos/o/r/issues/7"])
        self.assertEqual(self.apis()[0].body, {"body": "Duplicate of #3"})
        self.assertEqual(self.apis()[1].body, {"state": "closed", "state_reason": "not_planned"})

    def test_reason_equals_form_and_completed(self):
        self.gh.respond({"method": "PATCH"}, stdout=self.closed())
        self.ok(self.sh("close", "7", "--reason=completed"))
        self.assertEqual(self.apis()[0].body["state_reason"], "completed")

    def test_an_empty_comment_is_still_added(self):
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/comments"}, stdout=comment(5))
        self.gh.respond({"method": "PATCH"}, stdout=self.closed())
        self.ok(self.sh("close", "7", "--comment", ""))
        self.assertEqual(self.sequence(), ["POST repos/o/r/issues/7/comments", "PATCH repos/o/r/issues/7"])

    def test_the_comment_failing_stops_before_closing(self):
        self.gh.respond_http_error({"method": "POST"}, 403, "Forbidden")
        self.err(self.sh("close", "7", "--comment", "x"), 4)
        self.assertEqual(self.apis({"method": "PATCH"}), [])

    def test_closing_a_closed_issue_is_not_an_error(self):
        self.gh.respond({"method": "PATCH"}, stdout=self.closed())
        self.ok(self.sh("close", "7"))
        self.ok(self.sh("close", "7"))

    def test_close_issue_that_does_not_exist_is_3(self):
        self.gh.respond_http_error({"method": "PATCH"}, 404, "Not Found")
        self.err(self.sh("close", "99"), 3, "Not Found")

    def test_close_usage_errors(self):
        for args, text in (
            (["7", "--reason", "wontfix"], "invalid --reason"),
            (["7", "--reason", ""], "invalid --reason"),
            (["7", "--reason"], "requires a value"),
            (["7", "--bogus"], "unknown option: --bogus"),
            ([], "missing argument"),
            (["abc"], "invalid issue number"),
            (["7", "8"], "unexpected argument: 8"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("close", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_reopen(self):
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/issues/7"}, stdout=issue())
        r = self.ok(self.sh("reopen", "7"))
        self.assertEqual(r.stdout, "7\topen\tHello\tbug\n")
        self.assertEqual(self.sequence(), ["PATCH repos/o/r/issues/7"])
        self.assertEqual(self.apis()[0].body, {"state": "open"})

    def test_reopen_json(self):
        self.gh.respond({"method": "PATCH"}, stdout=issue())
        r = self.ok(self.sh("reopen", "7", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ISSUE_FIELDS)
        self.assertEqual((data["state"], data["state_reason"]), ("open", None))

    def test_reopen_issue_that_does_not_exist_is_3(self):
        self.gh.respond_http_error({"method": "PATCH"}, 404, "Not Found")
        self.err(self.sh("reopen", "99"), 3, "Not Found")

    def test_reopen_usage_errors(self):
        for args, text in (([], "missing argument"), (["abc"], "invalid issue number"),
                           (["7", "--bogus"], "unknown option"), (["7", "8"], "unexpected argument")):
            with self.subTest(args=args):
                self.err(self.sh("reopen", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class StatusTest(Base):
    def respond_status(self, **kwargs):
        self.gh.respond({"query": "planningStatuses"}, stdout=graphql_data(**kwargs))

    def mutation_rule(self):
        self.gh.respond({"mutation": "setIssueStatus"}, stdout={"data": {"setIssueStatus": {"clientMutationId": None}}})

    def test_without_status_shows_the_current_and_the_available_ones(self):
        self.respond_status()
        r = self.ok(self.sh("status", "7"))
        self.assertEqual(r.stdout, "status: Todo\navailable: Todo, In Progress, Done\n")
        self.assertEqual(len(self.apis()), 1)
        call = self.apis()[0]
        self.assertEqual((call.effective_method, call.path, call.operation), ("POST", "graphql", "query"))
        self.assertIn("planningStatuses", call.query)
        self.assertEqual(call.variables, {"owner": "o", "name": "r", "number": 7})

    def test_json_output(self):
        self.respond_status()
        r = self.ok(self.sh("status", "7", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), {"number": 7, "status": "Todo", "available": ["Todo", "In Progress", "Done"]})
        self.assertEqual(list(r.json()), ["number", "status", "available"])

    def test_issue_without_a_status(self):
        self.respond_status(status=None)
        self.assertEqual(self.ok(self.sh("status", "7")).stdout,
                         "status: (none)\navailable: Todo, In Progress, Done\n")
        self.assertEqual(self.ok(self.sh("status", "7", "--json")).json(),
                         {"number": 7, "status": None, "available": ["Todo", "In Progress", "Done"]})

    def test_set_the_status(self):
        self.mutation_rule()
        self.respond_status()
        r = self.ok(self.sh("status", "7", "Done"))
        self.assertEqual(r.stdout, "status: Done\navailable: Todo, In Progress, Done\n")
        self.assertEqual(len(self.apis()), 2)
        mutation = self.apis()[1]
        self.assertEqual((mutation.operation, mutation.mutation), ("mutation", "setIssueStatus"))
        self.assertEqual(mutation.variables, {"issueId": "I_1", "statusId": "S_2"})

    def test_set_the_status_json(self):
        self.mutation_rule()
        self.respond_status()
        r = self.ok(self.sh("status", "7", "In Progress", "--json"))
        one_line(self, r)
        self.assertEqual(r.json()["status"], "In Progress")
        self.assertEqual(self.apis()[1].variables["statusId"], "S_1")

    def test_the_status_name_ignores_case_and_gives_the_real_name(self):
        self.mutation_rule()
        self.respond_status()
        r = self.ok(self.sh("status", "7", "in progress", "--json"))
        self.assertEqual(r.json()["status"], "In Progress")
        self.assertEqual(self.apis()[1].variables["statusId"], "S_1")

    def test_exact_name_wins_over_a_name_that_differs_in_case(self):
        self.mutation_rule()
        self.respond_status(statuses=("done", "Done"))
        self.ok(self.sh("status", "7", "Done"))
        self.assertEqual(self.apis()[1].variables["statusId"], "S_1")

    def test_already_in_that_status_makes_no_mutation(self):
        self.mutation_rule()
        self.respond_status(status="Done")
        r = self.ok(self.sh("status", "7", "done"))
        self.assertEqual(r.stdout, "status: Done\navailable: Todo, In Progress, Done\n")
        self.assertEqual(len(self.apis()), 1)
        self.assertEqual(self.apis({"mutation": "setIssueStatus"}), [])

    def test_the_query_reads_the_state_of_the_issue(self):
        self.respond_status()
        self.ok(self.sh("status", "7"))
        self.assertIn("issue(number: $number) { id state status { name } }", self.apis()[0].query)

    def test_a_closed_issue_is_changed_without_skip_closed(self):
        self.mutation_rule()
        self.respond_status(state="CLOSED")
        r = self.ok(self.sh("status", "7", "Done"))
        self.assertEqual(r.stdout, "status: Done\navailable: Todo, In Progress, Done\n")
        self.assertEqual(len(self.apis({"mutation": "setIssueStatus"})), 1)

    def test_skip_closed_on_a_closed_issue_does_nothing(self):
        self.mutation_rule()
        self.respond_status(state="CLOSED")
        for args in (["7", "Done", "--skip-closed"], ["--skip-closed", "7", "Done"], ["7", "--skip-closed"],
                     ["7", "Blocked", "--skip-closed"]):
            with self.subTest(args=args):
                r = self.ok(self.sh("status", *args))
                self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.sequence(), ["POST graphql"] * 4)
        self.assertEqual(self.apis({"mutation": "setIssueStatus"}), [])

    def test_skip_closed_json_gives_the_issue_and_skipped(self):
        self.mutation_rule()
        self.respond_status(state="CLOSED")
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/7"},
                        stdout=issue(7, "Braces {}", state="closed", state_reason="completed"))
        r = self.ok(self.sh("status", "7", "Done", "--skip-closed", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ISSUE_FIELDS + ["skipped"])
        self.assertEqual((data["number"], data["title"], data["state"], data["skipped"]),
                         (7, "Braces {}", "closed", True))
        self.assertEqual(self.sequence(), ["POST graphql", "GET repos/o/r/issues/7"])

    def test_skip_closed_on_a_closed_issue_of_a_repository_without_statuses(self):
        self.respond_status(state="CLOSED", statuses=())
        self.assertEqual(self.ok(self.sh("status", "7", "Done", "--skip-closed")).stdout, "")

    def test_skip_closed_on_an_open_issue_changes_the_status(self):
        self.mutation_rule()
        self.respond_status()
        r = self.ok(self.sh("status", "7", "Done", "--skip-closed", "--json"))
        self.assertEqual(r.json(), {"number": 7, "status": "Done", "available": ["Todo", "In Progress", "Done"]})
        self.assertEqual(self.apis()[1].variables, {"issueId": "I_1", "statusId": "S_2"})

    def test_unknown_status_is_3_and_lists_the_available_ones(self):
        self.mutation_rule()
        self.respond_status()
        r = self.err(self.sh("status", "7", "Blocked"), 3, "unknown issue status: Blocked")
        self.assertIn("available: Todo, In Progress, Done", r.stderr)
        self.assertEqual(self.apis({"mutation": "setIssueStatus"}), [])

    def test_issue_that_does_not_exist_is_3(self):
        self.gh.respond({"query": "planningStatuses"}, stdout={"data": {"repository": {
            "issue": None, "planningStatuses": {"nodes": [{"id": "S_0", "name": "Todo"}]}}}})
        self.err(self.sh("status", "99"), 3, "issue #99 not found")
        self.err(self.sh("status", "99", "Todo"), 3, "issue #99 not found")

    def test_graphql_not_found_for_the_issue_is_3(self):
        self.gh.respond_graphql_errors({"query": "planningStatuses"}, "Could not resolve to an Issue with the number of 99.")
        self.err(self.sh("status", "99"), 3, "Could not resolve to an Issue")

    def test_repository_without_issue_statuses_is_3(self):
        self.respond_status(statuses=())
        self.err(self.sh("status", "7"), 3, "no issue statuses")

    def test_schema_without_planning_statuses_is_3(self):
        self.gh.respond_graphql_errors({"query": "planningStatuses"},
                                       "Field 'planningStatuses' doesn't exist on type 'Repository'",
                                       type="undefinedField")
        self.err(self.sh("status", "7"), 3, "issue statuses are not available")
        self.gh.clear_rules()
        self.gh.respond_graphql_errors({"query": "planningStatuses"},
                                       "Field 'planningStatuses' doesn't exist on type 'Repository'",
                                       type="undefinedField", exit=1)
        self.err(self.sh("status", "7"), 3, "issue statuses are not available")

    def test_the_mutation_failing_is_reported(self):
        self.respond_status()
        self.gh.respond_graphql_errors({"mutation": "setIssueStatus"}, "Your token has not been granted the required permissions",
                                       type="INSUFFICIENT_SCOPES")
        self.err(self.sh("status", "7", "Done"), 4)

    def test_other_graphql_errors(self):
        self.gh.respond_graphql_errors({"query": "planningStatuses"}, "Something odd", type="INTERNAL")
        self.err(self.sh("status", "7"), 1, "Something odd")

    def test_no_permissions_is_4(self):
        self.gh.respond_http_error({"path": "graphql"}, 401, "Bad credentials")
        self.err(self.sh("status", "7"), 4)

    def test_usage_errors(self):
        for args, text in (
            ([], "missing argument"),
            (["abc"], "invalid issue number"),
            (["7", ""], "STATUS is empty"),
            (["7", "A", "B"], "unexpected argument: B"),
            (["7", "--bogus"], "unknown option: --bogus"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("status", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class PermissionTest(Base):
    PATH = "repos/o/r/collaborators/ann/permission"

    def answer(self, permission="write", path=PATH):
        self.gh.respond({"method": "GET", "endpoint": path},
                        stdout={"permission": permission, "role_name": permission, "user": {"login": "ann"}})

    def fail_with(self, status, message):
        self.gh.clear_rules()
        self.gh.respond_http_error({"method": "GET", "path": "repos/o/r/collaborators/*"}, status, message)

    def test_text_output_is_the_permission(self):
        for permission in ("admin", "write", "read", "none"):
            with self.subTest(permission=permission):
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.answer(permission)
                r = self.ok(self.sh("permission", "ann"))
                self.assertEqual((r.stdout, r.stderr), (permission + "\n", ""))
                self.assertEqual(self.sequence(), ["GET " + self.PATH])

    def test_json_output(self):
        self.answer("admin")
        r = self.ok(self.sh("permission", "ann", "--json"))
        self.assertEqual(r.stdout, '{"login":"ann","permission":"admin"}\n')

    def test_an_account_that_does_not_exist_is_none(self):
        # "microscope": a login in the message must not turn it into an error about scopes
        for login in ("nobody", "microscope"):
            with self.subTest(login=login):
                self.fail_with(404, "%s is not a user" % login)
                r = self.ok(self.sh("permission", login))
                self.assertEqual((r.stdout, r.stderr), ("none\n", ""))
                self.assertEqual(self.ok(self.sh("permission", login, "--json")).json(),
                                 {"login": login, "permission": "none"})

    def test_a_404_of_the_repository_is_not_none(self):
        self.fail_with(404, "Not Found")
        self.err(self.sh("permission", "ann"), 3, "Not Found (HTTP 404)")
        self.err(self.sh("permission", "ann", "--json"), 3)

    def test_other_errors_are_not_none(self):
        for status, message, code in ((401, "Bad credentials", 4),
                                      (403, "Must have push access to view collaborator permission.", 4),
                                      (403, "API rate limit exceeded", 6),
                                      (500, "Server Error", 1)):
            with self.subTest(status=status, message=message):
                self.fail_with(status, message)
                r = self.sh("permission", "ann")
                self.assertEqual((r.code, r.stdout), (code, ""), r)
                self.assertIn("(HTTP %d)" % status, r.stderr)

    def test_a_network_error_is_not_none(self):
        self.gh.respond({}, stderr="error connecting to api.github.com", exit=1)
        self.err(self.sh("permission", "ann"), 1, "error connecting")

    def test_an_answer_without_a_known_permission_is_an_error(self):
        for body in ({}, {"permission": None}, {"permission": "owner"}):
            with self.subTest(body=body):
                self.gh.clear_rules()
                self.gh.respond({"method": "GET", "endpoint": self.PATH}, stdout=body)
                self.err(self.sh("permission", "ann"), 1, "unexpected answer")

    def test_logins_of_apps_and_managed_users(self):
        for login, encoded in (("dependabot[bot]", "dependabot%5Bbot%5D"), ("ann_corp", "ann_corp"),
                               ("a-b-1", "a-b-1")):
            with self.subTest(login=login):
                self.gh.clear_calls()
                self.answer("read", "repos/o/r/collaborators/%s/permission" % encoded)
                self.assertEqual(self.ok(self.sh("permission", login)).stdout, "read\n")
                self.assertEqual(self.sequence(), ["GET repos/o/r/collaborators/%s/permission" % encoded])

    def test_invalid_logins_are_usage_errors(self):
        for login in ("", ".", "..", "a/b", "../../x", "a?b", "a#b", "a%2Fb", "a b", "a\nb", "@ann", "a[x]",
                      "ñandú"):
            with self.subTest(login=login):
                self.err(self.sh("permission", login, env={"LC_ALL": "C.UTF-8"}), 2, "invalid login")
        # after "--" nothing is a global option, so they go first
        self.err(self.bare("--repo", "o/r", "--token", TOK, "permission", "--", "-ann"), 2, "invalid login")
        self.assertEqual(self.gh.calls(), [])

    def test_usage_errors(self):
        self.err(self.sh("permission"), 2, "missing argument")
        self.err(self.sh("permission", "ann", "bob"), 2, "unexpected argument: bob")
        self.err(self.sh("permission", "ann", "--bogus"), 2, "unknown option: --bogus")
        self.assertEqual(self.gh.calls(), [])


class WhoamiTest(Base):
    USER = {"login": "ann", "id": 42, "name": "Ann Lee", "email": "ann@example.com"}

    def answer(self, scopes="repo, project, workflow", name="X-Oauth-Scopes", user=None):
        """GitHub's answer for the account; `scopes=None`: no scopes header. (gh writes the names
        of the headers like "X-Oauth-Scopes".)"""
        headers = {"Content-Type": "application/json", "X-Accepted-Oauth-Scopes": "user"}
        if scopes is not None:
            headers[name] = scopes
        headers["X-Ratelimit-Remaining"] = "4999"
        self.gh.clear_rules()
        self.gh.respond({"method": "GET", "endpoint": "user"}, stdout=self.USER if user is None else user,
                        headers=headers)

    def who(self, *args, **kwargs):
        return self.bare("whoami", "--token", TOK, *args, **kwargs)

    def test_with_scopes(self):
        self.answer()
        r = self.ok(self.who())
        self.assertEqual((r.stdout, r.stderr), ("ann\trepo,project,workflow\n", ""))
        r = self.ok(self.who("--json"))
        self.assertEqual(r.stdout,
                         '{"login":"ann","id":42,"name":"Ann Lee","scopes":["repo","project","workflow"]}\n')
        self.assertEqual(self.sequence(), ["GET user", "GET user"])
        self.assertTrue(all(c.include and c.token == TOK for c in self.apis()))

    def test_without_the_header_the_scopes_are_null(self):
        self.answer(None)
        self.assertEqual(self.ok(self.who()).stdout, "ann\t\n")
        self.assertEqual(self.ok(self.who("--json")).json(),
                         {"login": "ann", "id": 42, "name": "Ann Lee", "scopes": None})

    def test_with_an_empty_header_the_scopes_are_an_empty_list(self):
        self.answer("")
        self.assertEqual(self.ok(self.who()).stdout, "ann\t\n")
        self.assertEqual(self.ok(self.who("--json")).json()["scopes"], [])

    def test_the_header_is_found_in_any_case(self):
        for name in ("X-OAuth-Scopes", "x-oauth-scopes", "X-OAUTH-SCOPES"):
            with self.subTest(name=name):
                self.answer("repo, read:org", name=name)
                self.assertEqual(self.ok(self.who("--json")).json()["scopes"], ["repo", "read:org"])

    def test_an_account_without_name(self):
        self.answer(user={"login": "bot", "id": 7, "name": None})
        self.assertEqual(self.ok(self.who("--json")).stdout,
                         '{"login":"bot","id":7,"name":null,"scopes":["repo","project","workflow"]}\n')

    def test_it_needs_no_repository(self):
        self.answer("repo")
        for args, env in (([], {}), ([], {"GH_REPO": "not a repository"}), (["--repo", "o/r"], {})):
            with self.subTest(args=args, env=env):
                self.assertEqual(self.ok(self.who(*args, env=env)).stdout, "ann\trepo\n")

    def test_errors_are_classified_as_without_the_headers(self):
        for status, message, code in ((401, "Bad credentials", 4),
                                      (403, "Resource not accessible by personal access token", 4),
                                      (403, "You have exceeded a secondary rate limit.", 6),
                                      (500, "Server Error", 1)):
            for args in ([], ["--json"]):
                with self.subTest(status=status, message=message, args=args):
                    self.gh.clear_rules()
                    self.gh.respond_http_error({"endpoint": "user"}, status, message,
                                               headers={"X-Oauth-Scopes": "repo"})
                    r = self.who(*args)
                    self.assertEqual((r.code, r.stdout), (code, ""), r)
                    self.assertIn("github-issue.sh: error: %s (HTTP %d)" % (message, status), r.stderr)

    def test_a_primary_rate_limit_says_the_reset(self):
        self.gh.respond({"endpoint": "rate_limit"}, stdout={"resources": {"core": {"reset": 1700000001}}})
        self.gh.respond_http_error({"endpoint": "user"}, 403, "API rate limit exceeded for user ID 1.",
                                   headers={"X-Ratelimit-Remaining": "0"})
        r = self.who()
        self.assertEqual((r.code, r.stdout), (6, ""), r)
        self.assertEqual(r.stderr.splitlines()[0], "rate limit; reset=1700000001")

    def test_a_network_error_is_1(self):
        self.gh.respond({}, stderr="error connecting to api.github.com", exit=1)
        self.err(self.who(), 1, "error connecting")

    def test_an_answer_without_login_is_an_error(self):
        self.answer(user={})
        self.err(self.who(), 1, "unexpected answer")
        self.err(self.who("--json"), 1, "unexpected answer")

    def test_usage_errors(self):
        self.err(self.who("ann"), 2, "unexpected argument: ann")
        self.err(self.who("--bogus"), 2, "unknown option: --bogus")
        self.assertEqual(self.gh.calls(), [])


def edits(*logins, more=False, cursor=None, id_=123):
    """A page of the GraphQL answer of `comment-editors` (a None login is a null editor)."""
    return {"data": {"node": {
        "url": "https://github.com/o/r/issues/7#issuecomment-%d" % id_,
        "userContentEdits": {
            "pageInfo": {"hasNextPage": more, "endCursor": cursor},
            "nodes": [{"editor": {"login": n} if n else None} for n in logins],
        },
    }}}


class CommentEditorsTest(Base):
    NODE = "IC_kwDOAbc-_123"
    REST = "repos/o/r/issues/comments/123"

    def respond_comment(self, node_id=NODE):
        self.gh.respond({"method": "GET", "endpoint": self.REST}, stdout={"id": 123, "node_id": node_id})

    def respond_edits(self, *pages, **kwargs):
        self.gh.respond({"query": "userContentEdits"}, pages=list(pages), **kwargs)

    def test_numeric_id_reads_the_node_id_first(self):
        self.respond_comment()
        self.respond_edits(edits("bob", "ann"))
        r = self.ok(self.sh("comment-editors", "123"))
        self.assertEqual((r.stdout, r.stderr), ("bob\nann\n", ""))
        self.assertEqual(self.sequence(), ["GET " + self.REST, "POST graphql"])
        call = self.apis()[1]
        self.assertEqual(call.variables, {"id": self.NODE})
        self.assertTrue(call.paginate)
        for text in ("$endCursor: String", "... on IssueComment", "userContentEdits(first: 100, after: $endCursor)",
                     "pageInfo { hasNextPage endCursor }", "editor { login }"):
            self.assertIn(text, call.query)

    def test_node_id_is_used_as_it_is(self):
        for node_id in (self.NODE, "MDEyOklzc3VlQ29tbWVudDEyMw=="):
            with self.subTest(node_id=node_id):
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.respond_edits(edits("bob"))
                self.assertEqual(self.ok(self.sh("comment-editors", node_id)).stdout, "bob\n")
                self.assertEqual(self.sequence(), ["POST graphql"])
                self.assertEqual(self.apis()[0].variables, {"id": node_id})

    def test_json_output(self):
        self.respond_comment()
        self.respond_edits(edits("bob", "ann"))
        expected = '{"id":123,"node_id":"%s","editors":["bob","ann"]}\n' % self.NODE
        for arg in ("123", self.NODE):
            with self.subTest(arg=arg):
                self.assertEqual(self.ok(self.sh("comment-editors", arg, "--json")).stdout, expected)

    def test_all_the_pages_without_repeats_in_order_and_ghost(self):
        self.respond_edits(edits("bob", None, "bob", more=True, cursor="c1"),
                           edits("ann", "bob", None, "carl"))
        r = self.ok(self.sh("comment-editors", self.NODE, "--json"))
        self.assertEqual(r.json()["editors"], ["bob", "ghost", "ann", "carl"])

    def test_a_comment_that_was_never_edited(self):
        self.respond_edits(edits())
        self.assertEqual(self.ok(self.sh("comment-editors", self.NODE)).stdout, "")
        self.assertEqual(self.ok(self.sh("comment-editors", self.NODE, "--json")).json()["editors"], [])

    def test_a_number_that_does_not_exist_is_3(self):
        self.gh.respond_http_error({"method": "GET", "endpoint": self.REST}, 404, "Not Found")
        self.err(self.sh("comment-editors", "123"), 3, "Not Found (HTTP 404)")
        self.err(self.sh("comment-editors", "123", "--json"), 3)
        self.assertEqual(self.apis({"path": "graphql"}), [])

    def test_a_node_id_that_does_not_exist_is_3(self):
        for exit_code in (0, 1):  # HTTP 200 with errors, as gh succeeds or fails
            with self.subTest(exit=exit_code):
                self.gh.clear_rules()
                self.gh.respond_graphql_errors({"query": "userContentEdits"},
                                               "Could not resolve to a node with the global id of 'IC_x'",
                                               exit=exit_code)
                self.err(self.sh("comment-editors", "IC_x"), 3, "Could not resolve to a node")

    def test_a_node_that_is_not_a_comment_is_3(self):
        for node in (None, {}):
            with self.subTest(node=node):
                self.gh.clear_rules()
                self.respond_edits({"data": {"node": node}})
                self.err(self.sh("comment-editors", "I_kw1"), 3, "comment not found: I_kw1")
                self.err(self.sh("comment-editors", "I_kw1", "--json"), 3)

    def test_a_graphql_error_with_http_200_is_an_error(self):
        body = edits("bob")
        body["errors"] = [{"type": "FORBIDDEN", "message": "Something went wrong"}]
        self.respond_edits(body)
        self.err(self.sh("comment-editors", self.NODE), 1, "Something went wrong")
        self.err(self.sh("comment-editors", self.NODE, "--json"), 1)

    def test_an_error_in_a_later_page_gives_no_partial_list(self):
        self.respond_edits(edits("bob", more=True, cursor="c1"),
                           {"data": None, "errors": [{"message": "timeout"}]})
        self.err(self.sh("comment-editors", self.NODE), 1, "timeout")

    def test_an_incomplete_or_strange_answer_is_an_error(self):
        url = "https://github.com/o/r/issues/7#issuecomment-123"
        no_edits = {"data": {"node": {"url": url, "userContentEdits": None}}}
        no_nodes = {"data": {"node": {"url": url, "userContentEdits": {"pageInfo": {"hasNextPage": False},
                                                                        "nodes": None}}}}
        for pages in ([no_edits], [no_nodes], [edits("bob", more=True, cursor="c1")], [""],
                      [edits("bob", more=True, cursor="c1"), no_edits]):
            with self.subTest(pages=pages):
                self.gh.clear_rules()
                self.respond_edits(*pages)
                self.err(self.sh("comment-editors", self.NODE), 1, "answer from GitHub")
                self.err(self.sh("comment-editors", self.NODE, "--json"), 1)

    def test_a_comment_without_node_id_is_an_error(self):
        for node_id in (None, ""):
            with self.subTest(node_id=node_id):
                self.gh.clear_rules()
                self.respond_comment(node_id)
                self.err(self.sh("comment-editors", "123"), 1, "unexpected answer")
        self.assertEqual(self.apis({"path": "graphql"}), [])

    def test_failures_of_the_call_keep_their_code(self):
        for status, message, code in ((401, "Bad credentials", 4), (403, "API rate limit exceeded", 6),
                                      (500, "Server Error", 1)):
            with self.subTest(status=status):
                self.gh.clear_rules()
                self.gh.respond_http_error({"query": "userContentEdits"}, status, message)
                r = self.sh("comment-editors", self.NODE)
                self.assertEqual((r.code, r.stdout), (code, ""), r)

    def test_invalid_ids_are_usage_errors(self):
        for value in ("", "0", "07", "1.5", "#7", "a b", "a?b", "a\nb", "a%b", "\u0663"):
            with self.subTest(value=value):
                self.err(self.sh("comment-editors", value, env={"LC_ALL": "C.UTF-8"}), 2, "invalid comment id")
        self.err(self.sh("comment-editors"), 2, "missing argument")
        self.err(self.sh("comment-editors", "1", "2"), 2, "unexpected argument: 2")
        self.err(self.sh("comment-editors", "1", "--bogus"), 2, "unknown option: --bogus")
        self.assertEqual(self.gh.calls(), [])


class LabelTest(Base):
    def test_list_text(self):
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/labels?per_page=100"},
                        pages=[[label("bug", "d73a4a", "Something is broken"), label("p1", "ff0000", None)],
                               [label("good first issue", "7057ff", "")]])
        r = self.ok(self.sh("label", "list"))
        self.assertEqual(r.stdout, "bug\td73a4a\tSomething is broken\np1\tff0000\t\ngood first issue\t7057ff\t\n")
        call = self.apis()[0]
        self.assertTrue(call.paginate)

    def test_list_json(self):
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/labels?per_page=100"},
                        pages=[[label("bug"), label("p1", "ff0000", None)], [label("x", "000000", "")]])
        r = self.ok(self.sh("label", "list", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual([list(d) for d in data], [LABEL_FIELDS] * 3)
        self.assertEqual(data[0], {"name": "bug", "color": "d73a4a", "description": "Something is broken"})
        self.assertEqual(data[1]["description"], "")
        self.assertEqual([d["name"] for d in data], ["bug", "p1", "x"])

    def test_list_empty(self):
        self.gh.respond({"method": "GET", "path": "repos/o/r/labels"}, stdout=[])
        self.assertEqual(self.ok(self.sh("label", "list")).stdout, "")
        self.assertEqual(self.ok(self.sh("label", "list", "--json")).stdout, "[]\n")

    def test_list_that_fails(self):
        self.gh.respond_http_error({"method": "GET"}, 404, "Not Found")
        self.err(self.sh("label", "list"), 3, "Not Found")

    def test_create_a_new_label(self):
        self.label_missing("good first issue")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/labels"}, stdout=label("good first issue", "7057ff", "For newcomers"))
        r = self.ok(self.sh("label", "create", "good first issue", "--color", "7057ff", "--description", "For newcomers"))
        self.assertEqual(r.stdout, "good first issue\t7057ff\tFor newcomers\n")
        self.assertEqual(self.sequence(), ["GET repos/o/r/labels/good%20first%20issue", "POST repos/o/r/labels"])
        self.assertEqual(self.apis()[1].body, {"name": "good first issue", "color": "7057ff", "description": "For newcomers"})

    def test_create_json(self):
        self.label_missing("x")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/labels"}, stdout=label("x", "00ff00", None))
        r = self.ok(self.sh("label", "create", "x", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), {"name": "x", "color": "00ff00", "description": ""})
        self.assertEqual(list(r.json()), LABEL_FIELDS)
        self.assertEqual(self.apis()[1].body, {"name": "x"})  # no color or description given

    def test_create_color_forms(self):
        self.label_missing("x")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/labels"}, stdout=label("x"))
        self.ok(self.sh("label", "create", "x", "--color", "#AbCdEf"))
        self.assertEqual(self.apis({"method": "POST"})[0].body["color"], "AbCdEf")

    def test_create_an_empty_description_is_sent(self):
        self.label_missing("x")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/labels"}, stdout=label("x"))
        self.ok(self.sh("label", "create", "x", "--description", ""))
        self.assertEqual(self.apis({"method": "POST"})[0].body, {"name": "x", "description": ""})

    def test_create_a_label_that_exists_is_an_error_without_force(self):
        self.label_exists("bug")
        r = self.err(self.sh("label", "create", "bug", "--color", "ffffff"), 1, "the label already exists: bug")
        self.assertIn("--force", r.stderr)
        self.assertEqual(self.sequence(), ["GET repos/o/r/labels/bug"])

    def test_create_force_on_a_label_that_exists_updates_it(self):
        self.label_exists("bug")
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/labels/bug"}, stdout=label("bug", "ffffff", "New text"))
        r = self.ok(self.sh("label", "create", "bug", "--color", "ffffff", "--description", "New text", "--force"))
        self.assertEqual(r.stdout, "bug\tffffff\tNew text\n")
        self.assertEqual(self.sequence(), ["GET repos/o/r/labels/bug", "PATCH repos/o/r/labels/bug"])
        self.assertEqual(self.apis()[1].body, {"color": "ffffff", "description": "New text"})

    def test_create_force_updates_only_what_was_given(self):
        self.label_exists("bug")
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/labels/bug"}, stdout=label("bug", "ffffff"))
        self.ok(self.sh("label", "create", "bug", "--color", "ffffff", "--force"))
        self.assertEqual(self.apis()[1].body, {"color": "ffffff"})

    def test_create_force_json(self):
        self.label_exists("bug")
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/labels/bug"}, stdout=label("bug", "ffffff", "d"))
        r = self.ok(self.sh("label", "create", "bug", "--description", "d", "--force", "--json"))
        self.assertEqual(r.json(), {"name": "bug", "color": "ffffff", "description": "d"})

    def test_create_force_with_nothing_to_change_just_shows_it(self):
        self.label_exists("bug")
        r = self.ok(self.sh("label", "create", "bug", "--force"))
        self.assertEqual(r.stdout, "bug\td73a4a\tSomething is broken\n")
        self.assertEqual(self.sequence(), ["GET repos/o/r/labels/bug"])

    def test_create_force_on_a_label_that_does_not_exist_creates_it(self):
        self.label_missing("new")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/labels"}, stdout=label("new", "123456", ""))
        self.ok(self.sh("label", "create", "new", "--color", "123456", "--force"))
        self.assertEqual(self.sequence(), ["GET repos/o/r/labels/new", "POST repos/o/r/labels"])

    def test_create_when_the_check_fails_with_another_error(self):
        self.gh.respond_http_error({"method": "GET"}, 500, "Server Error")
        self.err(self.sh("label", "create", "x"), 1, "Server Error")
        self.assertEqual(self.apis({"method": "POST"}), [])

    def test_create_usage_errors(self):
        for args, text in (
            ([], "missing argument"),
            (["x", "--color", "red"], "invalid --color"),
            (["x", "--color", "fffff"], "invalid --color"),
            (["x", "--color", "#fffffff"], "invalid --color"),
            (["x", "--bogus"], "unknown option: --bogus"),
            (["x", "y"], "unexpected argument: y"),
            ([""], "NAME is empty"),
            (["x", "--color"], "requires a value"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("label", "create", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_delete(self):
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/labels/good%20first%20issue"}, stdout="")
        r = self.ok(self.sh("label", "delete", "good first issue"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.sequence(), ["DELETE repos/o/r/labels/good%20first%20issue"])
        r = self.ok(self.sh("label", "delete", "good first issue", "--json"))
        self.assertEqual(r.stdout, "")

    def test_delete_a_label_that_does_not_exist_is_3(self):
        self.gh.respond_http_error({"method": "DELETE"}, 404, "Not Found")
        self.err(self.sh("label", "delete", "gone"), 3, "Not Found")

    def test_delete_without_permissions_is_4(self):
        self.gh.respond_http_error({"method": "DELETE"}, 403, "Resource not accessible by personal access token")
        self.err(self.sh("label", "delete", "bug"), 4)

    def test_delete_usage_errors(self):
        for args, text in (([], "missing argument"), ([""], "NAME is empty"), (["a", "b"], "unexpected argument: b"),
                           (["a", "--bogus"], "unknown option")):
            with self.subTest(args=args):
                self.err(self.sh("label", "delete", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_label_subcommand_errors(self):
        self.err(self.sh("label"), 2, "missing subcommand")
        self.err(self.sh("label", "rename", "a", "b"), 2, "unknown subcommand: label rename")
        self.assertEqual(self.gh.calls(), [])

    def test_list_usage_errors(self):
        self.err(self.sh("label", "list", "--bogus"), 2, "unknown option")
        self.err(self.sh("label", "list", "extra"), 2, "unexpected argument")


class UsageTest(Base):
    """General usage errors: the subcommand, the NUMBER and the options."""

    SUBCOMMANDS = ("create", "view", "list", "edit", "comment", "close", "reopen", "status", "permission",
                   "comment-editors", "whoami", "label")

    def test_no_subcommand_prints_the_help_on_stderr_and_exits_2(self):
        r = self.bare()
        self.assertEqual((r.code, r.stdout), (2, ""))
        self.assertIn("Usage: github-issue.sh SUBCOMMAND", r.stderr)
        self.assertIn("github-issue.sh: error: missing subcommand", r.stderr)
        self.assertEqual(self.gh.calls(), [])
        r = self.bare("--repo", "o/r", "--token", TOK, "--json")
        self.assertEqual((r.code, r.stdout), (2, ""))

    def test_unknown_subcommand(self):
        self.err(self.sh("frobnicate"), 2, "unknown subcommand: frobnicate")
        self.assertEqual(self.gh.calls(), [])

    def test_non_numeric_numbers_are_usage_errors(self):
        for value in ("abc", "0", "07", "1.5", "7x", "#7", "1e3", "٣"):
            for sub in ("view", "edit", "comment", "close", "reopen", "status"):
                with self.subTest(sub=sub, value=value):
                    extra = {"edit": ["--title", "x"], "comment": ["--body", "x"]}.get(sub, [])
                    self.err(self.sh(sub, value, *extra), 2, "invalid issue number: %s" % value)
        self.assertEqual(self.gh.calls(), [])

    def test_digits_of_other_scripts_are_not_numbers_in_any_locale(self):
        # in some UTF-8 locales a regex range such as [0-9] also matches Arabic-Indic digits
        for locale in ("es_ES.UTF-8", "en_US.UTF-8", "C.UTF-8", "C"):
            with self.subTest(locale=locale):
                self.err(self.sh("view", "\u0663", env={"LC_ALL": locale}), 2, "invalid issue number")
                self.err(self.sh("list", "--limit", "\u0663", env={"LC_ALL": locale}), 2, "invalid --limit")
        self.assertEqual(self.gh.calls(), [])

    def test_missing_number(self):
        for sub in ("view", "edit", "comment", "close", "reopen", "status"):
            with self.subTest(sub=sub):
                self.err(self.sh(sub), 2, "missing argument")
        self.assertEqual(self.gh.calls(), [])

    def test_unknown_options(self):
        for sub, args in (("create", ["--title", "x"]), ("view", ["7"]), ("list", []), ("edit", ["7", "--title", "x"]),
                          ("comment", ["7", "--body", "x"]), ("close", ["7"]), ("reopen", ["7"]), ("status", ["7"])):
            for opt in ("--bogus", "-z", "--bogus=1"):
                with self.subTest(sub=sub, opt=opt):
                    self.err(self.sh(sub, *args, opt), 2, "unknown option: %s" % opt)
        self.assertEqual(self.gh.calls(), [])

    def test_missing_option_value(self):
        for sub, opt in (("create", "--title"), ("create", "--label"), ("list", "--limit"), ("edit", "--add-label"),
                         ("comment", "--body"), ("close", "--reason")):
            with self.subTest(sub=sub, opt=opt):
                args = ["7"] if sub in ("edit", "comment", "close") else []
                self.err(self.bare(sub, *args, opt), 2, "option %s requires a value" % opt)

    def test_missing_repository_is_2(self):
        r = self.bare("view", "7", "--token", TOK)
        self.err(r, 2, "--repo")
        self.assertEqual(self.gh.api_calls(), [])

    def test_missing_token_is_4(self):
        r = self.bare("view", "7", "--repo", "o/r")
        self.err(r, 4, "GH_TOKEN")
        self.assertEqual(self.gh.api_calls(), [])

    def test_gh_that_is_too_old_is_5(self):
        self.gh.set_version("2.39.0")
        self.err(self.sh("view", "7"), 5, "too old")

    def test_the_global_options_are_valid_anywhere(self):
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/7"}, stdout=issue())
        for args in (["--json", "--repo", "o/r", "--token", TOK, "view", "7"],
                     ["view", "--json", "7", "--repo=o/r", "--token=" + TOK],
                     ["view", "7", "--token", TOK, "--json", "--repo", "o/r"]):
            with self.subTest(args=args):
                self.assertEqual(self.ok(self.bare(*args)).json()["number"], 7)

    def test_repo_and_token_from_the_environment(self):
        self.gh.respond({"method": "GET", "endpoint": "repos/e/f/issues/7"}, stdout=issue())
        r = self.ok(self.bare("view", "7", "--json", env={"GH_REPO": "e/f", "GH_TOKEN": "env-token"}))
        self.assertEqual(r.json()["number"], 7)
        self.assertEqual(self.apis()[0].token, "env-token")
        r = self.ok(self.bare("view", "7", "--json", env={"GH_REPO": "e/f", "GITHUB_TOKEN": "github-token"}))
        self.assertEqual(self.apis()[1].token, "github-token")


class HelpTest(Base):
    TOPICS = [[], ["create"], ["view"], ["list"], ["edit"], ["comment"], ["close"], ["reopen"], ["status"],
              ["permission"], ["comment-editors"], ["whoami"], ["label"],
              ["label", "list"], ["label", "create"], ["label", "delete"]]

    def test_help_of_every_subcommand_exits_0_without_token_repository_or_gh(self):
        self.gh.set_version(None)  # not even gh is needed
        for topic in self.TOPICS:
            for form in (topic + ["--help"], topic + ["-h"], ["help"] + topic):
                with self.subTest(form=form):
                    r = self.bare(*form)
                    self.assertEqual(r.code, 0, r)
                    self.assertEqual(r.stderr, "")
                    self.assertTrue(r.stdout.startswith("Usage: github-issue.sh"), r.stdout)
                    self.assertIn("Global options", r.stdout)
        self.assertEqual(self.gh.calls(), [])

    def test_help_after_other_arguments(self):
        r = self.bare("create", "--title", "x", "--help")
        self.assertEqual(r.code, 0, r)
        self.assertTrue(r.stdout.startswith("Usage: github-issue.sh create "), r.stdout)
        r = self.bare("--help", "label", "create")
        self.assertTrue(r.stdout.startswith("Usage: github-issue.sh label create "), r.stdout)

    def test_the_help_of_each_subcommand_is_its_own(self):
        seen = {}
        for topic in self.TOPICS:
            r = self.bare(*(topic + ["--help"]))
            seen[tuple(topic)] = r.stdout
        self.assertEqual(len(set(seen.values())), len(self.TOPICS))
        main = seen[()]
        for sub in self.SUBS:
            self.assertIn(sub, main)

    SUBS = ("create", "view", "list", "edit", "comment", "close", "reopen", "status", "permission", "comment-editors",
            "whoami", "label list", "label create", "label delete")

    def test_help_is_in_english_and_mentions_the_options(self):
        self.assertIn("--title", self.bare("create", "--help").stdout)
        self.assertIn("--body-file", self.bare("create", "--help").stdout)
        self.assertIn("--limit", self.bare("list", "--help").stdout)
        self.assertIn("--force", self.bare("label", "create", "--help").stdout)
        self.assertIn("--reason", self.bare("close", "--help").stdout)
        self.assertIn("--comments", self.bare("view", "--help").stdout)
        self.assertIn("--token", self.bare("--help").stdout)
        self.assertIn("ps", self.bare("--help").stdout)  # the warning about the token in the command line

    def test_help_for_an_unknown_topic_is_a_usage_error(self):
        self.err(self.bare("help", "bogus"), 2, "unknown subcommand: bogus")
        self.err(self.bare("help", "label", "bogus"), 2, "unknown subcommand: label bogus")
        self.err(self.bare("bogus", "--help"), 2, "unknown subcommand: bogus")

    def test_help_does_not_print_the_token(self):
        r = self.bare("view", "--token", SECRET, "--help")
        self.assertEqual(r.code, 0, r)
        self.assertNotIn(SECRET, r.stdout + r.stderr)


class TokenAndJsonTest(Base):
    """The token reaches gh as GH_TOKEN and is never printed; JSON is always one line."""

    def setUp(self):
        super().setUp()
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/7"}, stdout=issue(body="line1\nline2\n\ttab"))
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues"}, stdout=[issue(1), issue(2, body="a\nb")])
        self.gh.respond({"method": "GET", "path": "repos/o/r/issues/7/comments"}, stdout=[comment(1, "x\ny")])
        self.gh.respond({"method": "PATCH", "endpoint": "repos/o/r/labels/*"}, stdout=label("x", "ffffff", "line1\nline2"))
        self.gh.respond({"method": "DELETE", "endpoint": "repos/o/r/labels/*"}, stdout="")
        self.gh.respond({"method": "POST", "endpoint": "repos/o/r/issues/7/labels"}, stdout=[])
        self.gh.respond({"method": "PATCH"}, stdout=issue(body="a\nb"))
        self.gh.respond({"method": "POST", "path": "repos/o/r/issues"}, stdout=issue(body="a\nb"))
        self.gh.respond({"method": "POST", "path": "repos/o/r/issues/7/comments"}, stdout=comment(9))
        self.gh.respond({"method": "GET", "path": "repos/o/r/labels"}, stdout=[label("a\nb", "000000", "x\ny")])
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/labels/*"}, stdout=label("x"))
        self.gh.respond({"mutation": "setIssueStatus"}, stdout={"data": {}})
        self.gh.respond({"query": "planningStatuses"}, stdout=graphql_data())
        self.gh.respond({"method": "GET", "path": "repos/o/r/collaborators/ann/permission"},
                        stdout={"permission": "write"})
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/comments/123"},
                        stdout={"id": 123, "node_id": "IC_1"})
        self.gh.respond({"query": "userContentEdits"}, stdout=edits("bob"))
        self.gh.respond({"method": "GET", "endpoint": "user"}, stdout={"login": "me", "id": 1, "name": "Me"},
                        headers={"X-Oauth-Scopes": "repo"})

    COMMANDS = (
        ["create", "--title", "T", "--label", "bug"],
        ["view", "7"],
        ["view", "7", "--comments"],
        ["list"],
        ["edit", "7", "--title", "x", "--add-label", "p1"],
        ["comment", "7", "--body", "x"],
        ["close", "7", "--comment", "bye"],
        ["reopen", "7"],
        ["status", "7"],
        ["status", "7", "Done"],
        ["permission", "ann"],
        ["comment-editors", "123"],
        ["whoami"],
        ["label", "list"],
        ["label", "create", "x", "--color", "ffffff", "--force"],
        ["label", "delete", "x"],
    )

    def test_the_token_reaches_every_gh_call_as_gh_token(self):
        for args in self.COMMANDS:
            with self.subTest(args=args):
                self.gh.clear_calls()
                r = self.ok(self.gh.run([ISSUE_SH, *args, "--repo", "o/r", "--token", SECRET]))
                self.assertNotIn(SECRET, r.stdout + r.stderr)
                calls = self.apis()
                self.assertTrue(calls)
                for call in calls:
                    self.assertEqual((call.has_token, call.token), (True, SECRET), call)
                    self.assertNotIn(SECRET, " ".join(call.argv))
                self.assertEqual(self.gh.calls(kind="auth_token"), [])  # no session was needed

    def test_the_token_option_wins_over_the_environment(self):
        self.ok(self.gh.run([ISSUE_SH, "view", "7", "--repo", "o/r", "--token", SECRET], env={"GH_TOKEN": "other"}))
        self.assertEqual(self.apis()[0].token, SECRET)

    def test_the_token_is_not_in_the_environment_of_the_test_process(self):
        self.ok(self.sh("view", "7"))
        import os
        self.assertNotIn("GH_TOKEN", os.environ)

    def test_the_token_is_redacted_in_errors(self):
        leak = "Bad credentials %s" % SECRET
        for args in (["view", "7"], ["create", "--title", "x"], ["list"], ["status", "7"], ["label", "delete", "x"]):
            with self.subTest(args=args):
                self.gh.clear_rules()
                self.gh.respond_http_error({}, 401, leak)
                r = self.gh.run([ISSUE_SH, *args, "--repo", "o/r", "--token", SECRET])
                self.assertEqual(r.code, 4, r)
                self.assertNotIn(SECRET, r.stdout + r.stderr)
                self.assertIn("***", r.stderr)

    def test_the_token_is_not_in_usage_errors(self):
        for args in (["view", "abc"], ["frobnicate"], ["create"], ["view", "7", "--bogus"]):
            with self.subTest(args=args):
                r = self.gh.run([ISSUE_SH, *args, "--repo", "o/r", "--token", SECRET])
                self.assertEqual(r.code, 2, r)
                self.assertNotIn(SECRET, r.stdout + r.stderr)

    def test_json_is_always_on_one_line(self):
        for args in self.COMMANDS:
            if args[0] == "label" and args[1] == "delete":
                continue  # prints nothing
            with self.subTest(args=args):
                r = self.ok(self.sh(*args, "--json"))
                one_line(self, r)
                json.loads(r.stdout)

    def test_json_of_each_command_has_the_documented_shape(self):
        issue_commands = (["create", "--title", "T"], ["view", "7"], ["edit", "7", "--title", "x"],
                          ["close", "7"], ["reopen", "7"])
        for args in issue_commands:
            with self.subTest(args=args):
                self.assertEqual(list(self.ok(self.sh(*args, "--json")).json()), ISSUE_FIELDS)
        self.assertEqual(list(self.ok(self.sh("view", "7", "--comments", "--json")).json()),
                         ISSUE_FIELDS + ["comments"])
        self.assertEqual([list(i) for i in self.ok(self.sh("list", "--json")).json()],
                         [[f for f in ISSUE_FIELDS if f != "body"]] * 2)
        self.assertEqual(list(self.ok(self.sh("comment", "7", "--body", "x", "--json")).json()), ["id", "url"])
        self.assertEqual(list(self.ok(self.sh("status", "7", "--json")).json()), ["number", "status", "available"])
        self.assertEqual(list(self.ok(self.sh("permission", "ann", "--json")).json()), ["login", "permission"])
        self.assertEqual(list(self.ok(self.sh("comment-editors", "123", "--json")).json()),
                         ["id", "node_id", "editors"])
        self.assertEqual(list(self.ok(self.sh("whoami", "--json")).json()), ["login", "id", "name", "scopes"])
        self.assertEqual([list(x) for x in self.ok(self.sh("label", "list", "--json")).json()], [LABEL_FIELDS])
        self.assertEqual(list(self.ok(self.sh("label", "create", "x", "--color", "ffffff", "--force", "--json")).json()),
                         LABEL_FIELDS)

    def test_text_output_has_no_json(self):
        for args in self.COMMANDS:
            with self.subTest(args=args):
                r = self.ok(self.sh(*args))
                self.assertFalse(re.match(r"^[\[{]", r.stdout), r.stdout)


if __name__ == "__main__":
    unittest.main()
