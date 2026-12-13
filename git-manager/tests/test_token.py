"""The token: it reaches git as a header in GIT_CONFIG_*, never in argv or in a file, and it does not
show up in any message."""

import base64
import http.server
import os
import shutil
import threading
import unittest

import gitrepo

TOKEN = "ghp_SECRET0123456789"


def basic(user, token=TOKEN):
    return base64.b64encode(("%s:%s" % (user, token)).encode()).decode()


class TokenTest(gitrepo.RepoTest):
    def set_origin(self, url):
        self.git("remote", "set-url", "origin", url)

    def header(self, url, *args, **kwargs):
        r = self.driver(*args, "git", "config", "--get-all", "http.%s.extraheader" % url, **kwargs)
        return r.out.splitlines()

    def assert_hidden(self, result, user="x-access-token", token=TOKEN):
        for text in (result.out, result.err):
            self.assertNotIn(token, text)
            self.assertNotIn(basic(user, token), text)

    def test_header_of_github_from_the_option_and_the_variable(self):
        self.set_origin("https://github.com/o/r.git")
        wanted = ["", "Authorization: Basic " + basic("x-access-token")]
        self.assertEqual(self.header("https://github.com/", "--token", TOKEN), wanted)
        self.assertEqual(self.header("https://github.com/", env={"GIT_MANAGER_TOKEN": TOKEN}), wanted)

    def test_option_wins_over_the_variable(self):
        self.set_origin("https://github.com/o/r.git")
        values = self.header("https://github.com/", "--token=" + TOKEN, env={"GIT_MANAGER_TOKEN": "other"})
        self.assertEqual(values[-1], "Authorization: Basic " + basic("x-access-token"))

    def test_header_of_gitlab_and_port_and_user_in_the_url(self):
        self.set_origin("https://someone@GitLab.example.com:8443/g/r.git")
        values = self.header("https://GitLab.example.com:8443/", "--token", TOKEN)
        self.assertEqual(values[-1], "Authorization: Basic " + basic("oauth2"))

    def test_without_token_nothing_is_configured(self):
        self.set_origin("https://github.com/o/r.git")
        self.assertEqual(self.header("https://github.com/"), [])

    def test_with_token_no_other_credentials(self):
        self.set_origin("https://github.com/o/r.git")
        self.git("config", "credential.helper", "store")
        r = self.driver("--token", TOKEN, "git", "config", "--get-all", "credential.helper")
        self.assertEqual(r.out.splitlines(), ["store", ""], r)

    def test_token_with_an_ssh_origin_warns(self):
        self.set_origin("git@github.com:o/r.git")
        r = self.driver("--token", TOKEN, "info")
        self.assertEqual(r.code, 0, r)
        self.assertIn("warning: the token is not used", r.err)
        self.assert_hidden(r)

    def test_children_that_are_not_git_do_not_inherit_it(self):
        self.set_origin("https://github.com/o/r.git")
        r = self.driver("child-env", env={"GIT_MANAGER_TOKEN": TOKEN})
        self.assertEqual(r.code, 0, r)
        self.assert_hidden(r)
        for name in ("GIT_CONFIG_COUNT", "GIT_MANAGER_TOKEN", "GIT_TERMINAL_PROMPT"):
            self.assertNotIn(name + "=", r.out)

    def test_hidden_in_error_messages(self):
        self.set_origin("https://github.com/o/r.git")
        text = "bad %s and %s" % (TOKEN, basic("x-access-token"))
        for args, env in ((["--token", TOKEN], {}), ([], {"GIT_MANAGER_TOKEN": TOKEN})):
            r = self.driver(*args, "fail", text, env=env)
            self.assertEqual(r.code, 1, r)
            self.assertIn("bad *** and ***", r.err)
            self.assert_hidden(r)
        # Also when the error comes before the token is used.
        r = self.driver("--repo", "/no/" + TOKEN, "info", env={"GIT_MANAGER_TOKEN": TOKEN})
        self.assertEqual(r.code, 3, r)
        self.assert_hidden(r)

    def test_hidden_in_unknown_options(self):
        for args in (["--tokn=" + TOKEN], ["help", "--tokn=" + TOKEN]):
            r = self.gm(*args)
            self.assertEqual(r.code, 2, r)
            self.assert_hidden(r)

    def test_credentials_of_a_url_are_hidden(self):
        r = self.driver("redact", "a https://u:p4ss@h.example/r b ssh://git@h.example/r c")
        self.assertEqual(r.out, "a https://***@h.example/r b ssh://***@h.example/r c\n", r)

    def test_invalid_token_is_2_and_not_printed(self):
        r = self.driver("--token", "abc def", "info")
        self.assertEqual(r.code, 2, r)
        self.assertNotIn("abc", r.err)

    def test_never_in_argv(self):
        self.set_origin("https://github.com/o/r.git")
        fakes = os.path.join(self.tmp, "fakes")
        log = os.path.join(self.tmp, "argv.log")
        real = shutil.which("git", path=self.env["PATH"])
        fake = self.write(
            os.path.join(fakes, "git"), '#!/bin/sh\nprintf "%%s\\n" "$*" >>"%s"\nexec "%s" "$@"\n' % (log, real)
        )
        os.chmod(fake, 0o755)
        r = self.driver("--token", TOKEN, "info", env={"PATH": fakes + os.pathsep + self.env["PATH"]})
        self.assertEqual(r.code, 0, r)
        with open(log) as file:
            argv = file.read()
        self.assertIn("remote get-url origin", argv)
        self.assertNotIn(TOKEN, argv)
        self.assertNotIn(basic("x-access-token"), argv)


class EchoingServer(http.server.BaseHTTPRequestHandler):
    """Refuses everything with 403 and echoes the credentials it got, as a hostile server would."""

    def do_GET(self):
        header = self.headers.get("Authorization") or ""
        self.server.seen.append(header)
        decoded = base64.b64decode(header.split()[-1]).decode() if header else "nothing"
        body = ("you sent %s that is %s\n" % (header, decoded)).encode()
        self.send_response(403)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class TokenOverHttpTest(gitrepo.RepoTest):
    def setUp(self):
        super().setUp()
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), EchoingServer)
        self.server.seen = []
        thread = threading.Thread(target=self.server.serve_forever)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.git("remote", "set-url", "origin", "http://127.0.0.1:%d/r.git" % self.server.server_port)

    def test_sent_to_origin_refused_with_4_and_hidden(self):
        r = self.driver("--token", TOKEN, "fetch")
        self.assertEqual(r.code, 4, r)
        self.assertEqual(self.server.seen[0], "Basic " + basic("x-access-token"))
        self.assertIn("remote: you sent Basic *** that is x-access-token:***", r.err)
        self.assertNotIn(TOKEN, r.out + r.err)
        self.assertNotIn(basic("x-access-token"), r.out + r.err)

    def test_not_written_in_the_repository(self):
        self.driver("fetch", env={"GIT_MANAGER_TOKEN": TOKEN})
        for folder, _, files in os.walk(self.repo):
            for name in files:
                with open(os.path.join(folder, name), "rb") as file:
                    content = file.read()
                self.assertNotIn(TOKEN.encode(), content, name)
                self.assertNotIn(basic("x-access-token").encode(), content, name)


if __name__ == "__main__":
    unittest.main()
