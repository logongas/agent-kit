"""Tests of github/github-kanban.sh against the fake gh (never GitHub): projects, columns and cards.

How they are built (the tests of the cards, at the end, add their own base, `CardsBase`, on this one):

  * `KanbanBase` describes a small GitHub account in attributes, and installs the rules of the fake gh
    from them the first time a command is run (`sh()`): the owner `o`, the repository `o/r`, the
    projects (`projects`; `project` is the one that is worked on, #5 `Board`), its single select field
    (`field_name`, `options`: the columns, in order, with id, color and description), the cards
    (`items`: the option id of each one, None for a card without a column) and the repositories the
    project is linked to (`linked`). A test changes the attributes before the first `sh()` and may
    add its own rules (`self.gh.respond(...)`) before it too: the first rule that matches wins.
  * `will_write(...)` says what GitHub answers to `updateProjectV2Field` (the fake cannot compute it).
  * What the script sent is read from the log of the fake gh: `sequence()` (the kind of each API
    call, in order), `sent()` (the `singleSelectOptions` of the write), `mutations()`.

  * `CardsBase` (the cards) gives the project `nodes` with a `content` (the issues of the board, one of
    another repository, a pull request, a draft...), in pages of `page_size`, and the issues of the
    repository (`issues`: number -> what REST answers). `kind()` calls `issue` the REST read of an issue.

The tests check the API calls (query, variables), the output in text and in JSON, the exit codes and that
the token reaches gh as GH_TOKEN and is never printed.
"""

import json
import os
import shutil
import subprocess
import tempfile
import unittest

import fakegh

KANBAN_SH = fakegh.script("github-kanban.sh")
TOK = "ghp_testtoken0001"
SECRET = "ghp_SECRET0123456789"
OWNER = "o"

# The fields of a project in the JSON of the command, in order.
PROJECT_FIELDS = ["number", "title", "url", "id", "closed"]
VIEW_FIELDS = PROJECT_FIELDS + ["columns"]
COLUMN_FIELDS = ["name", "color", "description", "count", "id"]

# What each GraphQL call of the script is, by a piece of its query (the first one that is in it).
QUERY_KINDS = (
    ("projectV2(number: $number) { id number title url closed }", "project"),
    ("projectsV2(first: 100", "projects"),
    ("field(name: $field)", "field"),
    ("items(first: 100", "items"),
    ("repositories(first: 100", "linked"),
    ("views(first: 100", "views"),
    ("repository(owner: $repoOwner", "owner+repo"),
    ("repositoryOwner(login: $login) { __typename id }", "owner"),
)


def project(number=5, title="Board", closed=False, id_=None, owner=OWNER):
    """A project as the GraphQL API gives it."""
    return {"id": id_ or "PVT_%d" % number, "number": number, "title": title,
            "url": "https://github.com/users/%s/projects/%d" % (owner, number), "closed": closed}


def opt(id_, name, color="GRAY", desc=""):
    """An option of the single select field, as the API gives it."""
    return {"id": id_, "name": name, "color": color, "description": desc}


def sent_opt(name, color="GRAY", desc="", id_=None):
    """An option as the script sends it: without id if it is new."""
    out = {"name": name, "color": color, "description": desc}
    if id_ is not None:
        out = dict({"id": id_}, **out)
    return out


def default_options():
    return [opt("O_todo", "Todo", "GRAY", ""), opt("O_doing", "Doing", "BLUE", "In progress"),
            opt("O_done", "Done", "GREEN", "")]


def default_projects():
    return [project(5, "Board"), project(6, "Old", closed=True), project(7, "Dup"), project(8, "Dup"),
            project(9, "2024")]


def one_line(test, result):
    """The stdout is exactly one line (JSON on a single line)."""
    test.assertTrue(result.stdout.endswith("\n"), result)
    test.assertEqual(result.stdout.count("\n"), 1, result)


def chunks(items, size):
    """`items` in pages of `size` (one empty page if there are none)."""
    return [items[i:i + size] for i in range(0, len(items), size)] or [[]]


class KanbanBase(unittest.TestCase):
    """A fake GitHub account for github-kanban.sh. See the docstring of the module."""

    def setUp(self):
        self.gh = fakegh.FakeGh(self)
        self.owner = OWNER
        self.projects = default_projects()
        self.project = self.projects[0]      # the project that is worked on (its field, items and links)
        self.field_name = "Status"
        self.field_id = "F_status"
        self.options = default_options()
        # The option id of each card of the project: Todo 2, Doing 1, Done 0, and one without a column.
        self.items = ["O_todo", "O_todo", "O_doing", None]
        self.linked = []                     # node ids of the repositories the project is linked to
        self.write_options = None            # what updateProjectV2Field answers (see will_write)
        self.repository_id = "R_1"
        self.owner_id = "U_1"
        self.installed = False

    # -- the fake account ---------------------------------------------------

    def field_data(self, options):
        return {"id": self.field_id, "name": self.field_name, "options": options}

    def will_write(self, *options):
        """GitHub will answer to updateProjectV2Field with these options (dicts made with `opt`)."""
        self.write_options = list(options)

    def install(self):
        """Adds the rules of the fake gh that describe the account (after the ones the test added)."""
        gh = self.gh
        login = self.owner
        p = self.project
        gh.respond({"query": "repository(owner: $repoOwner", "variables": {"login": login}},
                   stdout={"data": {"repositoryOwner": {"__typename": "User", "id": self.owner_id},
                                    "repository": {"id": self.repository_id}}})
        gh.respond({"query": "repositoryOwner(login: $login) { __typename id }", "variables": {"login": login}},
                   stdout={"data": {"repositoryOwner": {"__typename": "User", "id": self.owner_id}}})
        for each in self.projects:
            gh.respond({"query": QUERY_KINDS[0][0], "variables": {"login": login, "number": each["number"]}},
                       stdout={"data": {"repositoryOwner": {"projectV2": each}}})
        gh.respond({"query": QUERY_KINDS[0][0], "variables": {"login": login}},
                   stdout={"data": {"repositoryOwner": {"projectV2": None}}})
        pages = [{"data": {"repositoryOwner": {"projectsV2": {
            "pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": page}}}}
            for page in chunks(self.projects, 3)]
        gh.respond({"query": "projectsV2(first: 100", "variables": {"login": login}}, pages=pages)
        gh.respond({"query": "field(name: $field)",
                    "variables": {"login": login, "field": self.field_name}},
                   stdout={"data": {"repositoryOwner": {"projectV2": {"field": self.field_data(self.options)}}}})
        gh.respond({"query": "field(name: $field)"},
                   stdout={"data": {"repositoryOwner": {"projectV2": {"field": None}}}})
        nodes = [{"fieldValueByName": {"optionId": i} if i else None} for i in self.items]
        gh.respond({"query": "items(first: 100", "variables": {"login": login}},
                   pages=[{"data": {"repositoryOwner": {"projectV2": {"items": {
                       "pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": page}}}}}
                       for page in chunks(nodes, 2)])
        gh.respond({"query": "repositories(first: 100", "variables": {"projectId": p["id"]}},
                   pages=[{"data": {"node": {"repositories": {
                       "pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": page}}}}
                       for page in chunks([{"id": r} for r in self.linked], 1)])
        written = self.write_options if self.write_options is not None else self.options
        gh.respond({"mutation": "updateProjectV2Field"},
                   stdout={"data": {"updateProjectV2Field": {"projectV2Field": self.field_data(written)}}})
        gh.respond({"mutation": "createProjectV2"},
                   stdout={"data": {"createProjectV2": {"projectV2": self.project}}})
        gh.respond({"mutation": "linkProjectV2ToRepository"},
                   stdout={"data": {"linkProjectV2ToRepository": {"repository": {"id": self.repository_id}}}})
        gh.respond({"mutation": "unlinkProjectV2FromRepository"},
                   stdout={"data": {"unlinkProjectV2FromRepository": {"repository": {"id": self.repository_id}}}})
        gh.respond({"mutation": "createProjectV2View"},
                   stdout={"data": {"createProjectV2View": {"projectV2View": {"id": "V_1"}}}})
        gh.respond({"mutation": "deleteProjectV2"},
                   stdout={"data": {"deleteProjectV2": {"projectV2": {"id": p["id"]}}}})
        self.installed = True

    # -- running ------------------------------------------------------------

    def _ensure_installed(self):
        if not self.installed:
            self.install()

    def sh(self, *args, **kwargs):
        """Runs github-kanban.sh with the repository `o/r` and the token."""
        self._ensure_installed()
        return self.gh.run([KANBAN_SH, *args, "--repo", "o/r", "--token", TOK], **kwargs)

    def on(self, *args, **kwargs):
        """`sh` on the project that is worked on (`--project 5`)."""
        return self.sh(*args, "--project", str(self.project["number"]), **kwargs)

    def bare(self, *args, **kwargs):
        """Runs github-kanban.sh exactly as given."""
        self._ensure_installed()
        return self.gh.run([KANBAN_SH, *args], **kwargs)

    def norepo(self, *args, **kwargs):
        """With the token but without a repository (--owner is then needed)."""
        self._ensure_installed()
        return self.gh.run([KANBAN_SH, *args, "--token", TOK], **kwargs)

    # -- what happened ------------------------------------------------------

    def apis(self, match=None):
        return self.gh.api_calls(match)

    def kind(self, call):
        """What an API call is: `project`, `projects`, `field`, `items`, `linked`, `owner+repo`, `owner`,
        or the name of its mutation."""
        if call.mutation:
            return call.mutation
        for piece, name in QUERY_KINDS:
            if piece in (call.query or ""):
                return name
        return "?"

    def sequence(self):
        """The kind of each API call, in order."""
        return [self.kind(c) for c in self.apis()]

    def mutations(self):
        return [c.mutation for c in self.apis() if c.mutation]

    def writes(self):
        return self.apis({"mutation": "updateProjectV2Field"})

    def sent(self):
        """The `singleSelectOptions` the script sent to updateProjectV2Field (exactly one write)."""
        calls = self.writes()
        self.assertEqual(len(calls), 1, self.sequence())
        call = calls[0]
        self.assertEqual((call.effective_method, call.path, call.input), ("POST", "graphql", "-"))
        self.assertEqual(list(call.variables), ["input"])
        self.assertEqual(list(call.variables["input"]), ["fieldId", "singleSelectOptions"])
        self.assertEqual(call.variables["input"]["fieldId"], self.field_id)
        return call.variables["input"]["singleSelectOptions"]

    def kept(self, which, **changes):
        """The existing option called `which` as the script must send it back (with its id), with `changes`."""
        for o in default_options():
            if o["name"] == which:
                return dict(o, **changes)
        raise KeyError(which)

    def columns_text(self, options):
        """What `columns` prints for these options (name, color and cards, tab separated)."""
        return "".join("%s\t%s\t%d\n" % (o["name"], o["color"], self.items.count(o["id"])) for o in options)

    def ok(self, result):
        self.assertEqual(result.code, 0, result)
        return result

    def err(self, result, code, text=None):
        self.assertEqual(result.code, code, result)
        self.assertEqual(result.stdout, "", result)
        self.assertTrue(result.stderr.startswith("github-kanban.sh: error: "), result.stderr)
        if text:
            self.assertIn(text, result.stderr)
        return result


# ---------------------------------------------------------------------------
# The project: --project, owner and field
# ---------------------------------------------------------------------------

class ProjectResolutionTest(KanbanBase):
    """`--project NUMBER|TITLE`, `--owner` and `--field`, tried with `view`."""

    def test_by_number(self):
        r = self.ok(self.sh("view", "--project", "5"))
        self.assertEqual(r.stdout.splitlines()[0], "#5 Board")
        self.assertEqual(self.sequence(), ["project", "field", "items"])
        call = self.apis()[0]
        self.assertEqual(call.variables, {"login": "o", "number": 5})  # -f login (text), -F number (typed)
        self.assertEqual(call.effective_method, "POST")

    def test_by_title(self):
        r = self.ok(self.sh("view", "--project", "Board"))
        self.assertEqual(r.stdout.splitlines()[0], "#5 Board")
        self.assertEqual(self.sequence(), ["projects", "field", "items"])  # a title is not tried as a number
        lookup = self.apis()[0]
        self.assertTrue(lookup.paginate)
        self.assertEqual(lookup.variables, {"login": "o"})
        self.assertEqual(self.apis()[1].variables["number"], 5)

    def test_by_title_in_a_later_page(self):
        # the projects come in pages of 3: "2024" is the 5th
        r = self.ok(self.sh("view", "--project", "2024", "--json"))
        self.assertEqual(r.json()["number"], 9)

    def test_a_number_that_is_not_a_project_is_tried_as_a_title(self):
        self.projects.append(project(31, "77"))
        r = self.ok(self.sh("view", "--project", "77", "--json"))
        self.assertEqual(r.json()["number"], 31)
        self.assertEqual(self.sequence(), ["project", "projects", "field", "items"])

    def test_a_number_the_api_says_it_cannot_resolve_is_tried_as_a_title(self):
        self.gh.respond_graphql_errors({"query": QUERY_KINDS[0][0], "variables": {"number": 77}},
                                       "Could not resolve to a ProjectV2 with the number 77.")
        self.projects.append(project(31, "77"))
        self.assertEqual(self.ok(self.sh("view", "--project", "77", "--json")).json()["number"], 31)

    def test_a_number_that_is_a_project_wins_over_a_title(self):
        self.projects.append(project(41, "5"))
        self.assertEqual(self.ok(self.sh("view", "--project", "5", "--json")).json()["number"], 5)

    def test_number_without_project_or_title_is_3(self):
        self.err(self.sh("view", "--project", "99"), 3, "project not found: 99")
        self.assertEqual(self.sequence(), ["project", "projects"])

    def test_title_without_match_is_3(self):
        self.err(self.sh("view", "--project", "Nothing here"), 3, "project not found: Nothing here (owner o)")
        self.assertEqual(self.sequence(), ["projects"])

    def test_the_title_is_compared_exactly(self):
        for title in ("board", "Boar", "Board ", "oard"):
            with self.subTest(title=title):
                self.err(self.sh("view", "--project", title), 3, "project not found")

    def test_a_title_with_quotes_backslashes_and_accents(self):
        title = 'He said "hi" \\ ñ'
        self.projects.append(project(21, title))
        self.assertEqual(self.ok(self.sh("view", "--project", title, "--json")).json()["title"], title)

    def test_several_projects_with_the_title_is_2_and_lists_the_numbers(self):
        self.err(self.sh("view", "--project", "Dup"), 2, "several projects are called 'Dup' (#7, #8)")
        self.assertEqual(self.sequence(), ["projects"])

    def test_several_projects_with_the_title_change_nothing(self):
        for args in (["delete", "--yes"], ["link"], ["unlink"], ["columns", "set", "A"],
                     ["column", "add", "X"], ["column", "delete", "Todo", "--yes"]):
            with self.subTest(args=args):
                self.gh.clear_calls()
                self.err(self.sh(*args, "--project", "Dup"), 2, "several projects")
                self.assertEqual(self.mutations(), [])

    def test_a_project_title_that_looks_like_a_number_but_is_not_a_valid_one(self):
        # 0, a leading zero, ten digits and digits of other scripts are not numbers: straight to the title
        for value in ("0", "05", "1234567890", "٣"):
            with self.subTest(value=value):
                self.gh.clear_calls()
                self.err(self.sh("view", "--project", value), 3, "project not found")
                self.assertEqual(self.sequence(), ["projects"])

    def test_forms_with_an_equals_sign(self):
        r = self.ok(self.sh("view", "--project=5", "--owner=o", "--field=Status", "--json"))
        self.assertEqual(r.json()["number"], 5)

    def test_the_project_is_required(self):
        for args in (["view"], ["delete", "--yes"], ["link"], ["unlink"], ["columns"], ["columns", "set", "A"],
                     ["column", "add", "X"], ["column", "rename", "A", "B"], ["column", "edit", "A", "--color", "red"],
                     ["column", "move", "A", "--position", "1"], ["column", "delete", "A"]):
            with self.subTest(args=args):
                self.err(self.sh(*args), 2, "--project NUMBER|TITLE is required")
        self.assertEqual(self.gh.calls(), [])

    def test_the_project_is_not_a_global_option_of_create_and_list(self):
        self.err(self.sh("list", "--project", "5"), 2, "unknown option: --project")
        self.err(self.sh("create", "--title", "T", "--project", "5"), 2, "unknown option: --project")
        self.assertEqual(self.gh.calls(), [])

    def test_empty_values_of_the_options_are_usage_errors(self):
        for opt_name in ("--project", "--owner", "--field"):
            with self.subTest(opt=opt_name):
                self.err(self.sh("view", opt_name, ""), 2, "option %s requires a non-empty value" % opt_name)
        self.assertEqual(self.gh.calls(), [])

    def test_the_owner_defaults_to_the_owner_of_the_repository(self):
        self.ok(self.sh("view", "--project", "5"))
        self.assertEqual({c.variables["login"] for c in self.apis()}, {"o"})

    def test_owner_option(self):
        self.owner = "acme"
        self.projects = [project(5, "Board", owner="acme")]
        self.project = self.projects[0]
        r = self.ok(self.sh("view", "--project", "5", "--owner", "acme", "--json"))
        self.assertEqual(r.json()["url"], "https://github.com/users/acme/projects/5")
        self.assertEqual({c.variables["login"] for c in self.apis()}, {"acme"})

    def test_owner_option_without_a_repository(self):
        self.owner = "acme"
        self.projects = [project(5, "Board", owner="acme")]
        self.project = self.projects[0]
        r = self.ok(self.norepo("view", "--project", "5", "--owner", "acme", "--json"))
        self.assertEqual(r.json()["number"], 5)
        self.ok(self.norepo("list", "--owner", "acme"))
        self.ok(self.norepo("columns", "--project", "5", "--owner", "acme"))

    def test_without_owner_and_repository_is_2(self):
        r = self.norepo("view", "--project", "5")
        self.err(r, 2, "--repo")
        self.assertEqual(self.apis(), [])

    def test_owner_that_does_not_exist_is_3(self):
        self.gh.respond({"variables": {"login": "ghost"}}, stdout={"data": {"repositoryOwner": None}})
        self.err(self.sh("view", "--project", "5", "--owner", "ghost"), 3, "owner not found: ghost")
        self.err(self.sh("view", "--project", "Board", "--owner", "ghost"), 3, "owner not found: ghost")
        self.err(self.sh("list", "--owner", "ghost"), 3, "owner not found: ghost")

    def test_the_default_field_is_status(self):
        self.ok(self.on("view"))
        self.assertEqual(self.apis({"query": "field(name: $field)"})[0].variables["field"], "Status")

    def test_field_option(self):
        self.field_name = "Estado"
        self.options = [opt("E_1", "Pendiente"), opt("E_2", "Hecho", "GREEN")]
        r = self.ok(self.on("view", "--field", "Estado"))
        self.assertIn("Columns (Estado):\n  Pendiente (GRAY)\n  Hecho (GREEN)\n", r.stdout)
        self.assertEqual(self.apis({"query": "field(name: $field)"})[0].variables["field"], "Estado")

    def test_field_that_does_not_exist_is_3(self):
        for args in (["view"], ["columns"], ["column", "add", "X"], ["columns", "set", "A"]):
            with self.subTest(args=args):
                self.gh.clear_calls()
                self.err(self.on(*args, "--field", "Nope"), 3, "field not found in project #5: Nope")
                self.assertEqual(self.mutations(), [])

    def test_field_that_is_not_a_single_select_is_3(self):
        # the inline fragment on ProjectV2SingleSelectField leaves an empty object for other kinds of field
        self.gh.respond({"query": "field(name: $field)", "variables": {"field": "Title"}},
                        stdout={"data": {"repositoryOwner": {"projectV2": {"field": {}}}}})
        self.err(self.on("view", "--field", "Title"), 3, "'Title' of project #5 is not a single select field")
        self.err(self.on("columns", "--field", "Title"), 3, "not a single select field")

    def test_field_name_is_not_a_filter_of_the_options(self):
        self.err(self.on("columns", "--field", ""), 2, "requires a non-empty value")


# ---------------------------------------------------------------------------
# create, list, view, delete, link, unlink
# ---------------------------------------------------------------------------

class CreateTest(KanbanBase):
    def setUp(self):
        super().setUp()
        self.project = project(11, "New board", id_="PVT_new")
        self.projects = [self.project]
        # a new project comes with Todo, In Progress and Done
        self.options = [opt("N_1", "Todo", "GRAY"), opt("N_2", "In Progress", "YELLOW"), opt("N_3", "Done", "GREEN")]
        self.items = []

    def test_without_columns_keeps_the_default_ones(self):
        r = self.ok(self.sh("create", "--title", "New board"))
        self.assertEqual((r.stdout, r.stderr), ("11\n", ""))
        self.assertEqual(self.sequence(), ["owner+repo", "createProjectV2", "linkProjectV2ToRepository",
                                           "createProjectV2View"])
        self.assertEqual(self.writes(), [])
        self.assertEqual(self.apis({"query": "field(name: $field)"}), [])  # the field is not even read

    def test_the_arguments_of_each_mutation(self):
        self.ok(self.sh("create", "--title", 'The "new" ñ board'))
        lookup, create, link, view = self.apis()
        self.assertEqual(lookup.variables, {"login": "o", "repoOwner": "o", "repoName": "r"})
        self.assertEqual(create.variables, {"ownerId": "U_1", "title": 'The "new" ñ board'})
        self.assertEqual(link.variables, {"projectId": "PVT_new", "repositoryId": "R_1"})
        self.assertEqual(view.variables, {"projectId": "PVT_new", "name": "Kanban"})
        self.assertIn("BOARD_LAYOUT", view.query)

    def test_with_columns_they_replace_the_default_ones_in_that_order(self):
        self.will_write(opt("W_1", "Backlog"), opt("W_2", "Review"), opt("W_3", "Shipped"))
        self.ok(self.sh("create", "--title", "New board", "--column", "Backlog", "--column=Review",
                        "--column", "Shipped"))
        self.assertEqual(self.sequence(), ["owner+repo", "createProjectV2", "linkProjectV2ToRepository", "field",
                                           "updateProjectV2Field", "createProjectV2View"])
        # all of them new (no id, so none of the default ones is kept) and GRAY
        self.assertEqual(self.sent(), [sent_opt("Backlog"), sent_opt("Review"), sent_opt("Shipped")])
        self.assertEqual(self.apis({"query": "field(name: $field)"})[0].variables,
                         {"login": "o", "number": 11, "field": "Status"})

    def test_the_columns_always_go_in_the_status_field(self):
        self.ok(self.sh("create", "--title", "T", "--column", "A"))
        self.assertEqual(self.apis({"query": "field(name: $field)"})[0].variables["field"], "Status")
        self.err(self.sh("create", "--title", "T", "--field", "Estado"), 2, "unknown option: --field")

    def test_a_single_column(self):
        self.will_write(opt("W_1", "Only"))
        self.ok(self.sh("create", "--title", "T", "--column", "Only"))
        self.assertEqual(self.sent(), [sent_opt("Only")])

    def test_column_names_with_special_characters(self):
        name = 'Doing "now" \\ ñ'
        self.ok(self.sh("create", "--title", "T", "--column", name))
        self.assertEqual(self.sent(), [sent_opt(name)])

    def test_no_link(self):
        r = self.ok(self.sh("create", "--title", "New board", "--no-link"))
        self.assertEqual(r.stdout, "11\n")
        self.assertEqual(self.sequence(), ["owner", "createProjectV2", "createProjectV2View"])

    def test_no_link_with_columns(self):
        self.will_write(opt("W_1", "A"), opt("W_2", "B"))
        self.ok(self.sh("create", "--title", "T", "--no-link", "--column", "A", "--column", "B"))
        self.assertEqual(self.sequence(), ["owner", "createProjectV2", "field", "updateProjectV2Field",
                                           "createProjectV2View"])
        self.assertEqual(self.sent(), [sent_opt("A"), sent_opt("B")])

    def test_no_link_needs_no_repository_with_owner(self):
        r = self.ok(self.norepo("create", "--title", "T", "--no-link", "--owner", "o"))
        self.assertEqual(r.stdout, "11\n")
        self.assertEqual(self.sequence(), ["owner", "createProjectV2", "createProjectV2View"])

    def test_without_no_link_a_repository_is_needed(self):
        self.err(self.norepo("create", "--title", "T", "--owner", "o"), 2, "needs a repository")
        self.err(self.norepo("create", "--title", "T"), 2, "--repo")
        self.assertEqual(self.apis(), [])

    def test_the_owner_option_creates_the_project_for_another_owner(self):
        self.owner = "acme"
        self.owner_id = "ORG_1"
        self.ok(self.sh("create", "--title", "T", "--owner", "acme"))
        create = self.apis({"mutation": "createProjectV2"})[0]
        self.assertEqual(create.variables["ownerId"], "ORG_1")
        self.assertEqual(self.apis()[0].variables, {"login": "acme", "repoOwner": "o", "repoName": "r"})

    def test_json_output(self):
        r = self.ok(self.sh("create", "--title", "New board", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), PROJECT_FIELDS)
        self.assertEqual(data, {"number": 11, "title": "New board", "url": "https://github.com/users/o/projects/11",
                                "id": "PVT_new", "closed": False})

    def test_usage_errors_before_any_call(self):
        for args, text in (
            ([], "--title is required"),
            (["--title", ""], "--title is required"),
            (["--title", "T", "--column", ""], "a --column name is empty"),
            (["--title", "T", "--column", "A", "--column", "a"], "column given twice: a"),
            (["--title", "T", "--column", "A", "--column=B", "--column", "A"], "column given twice: A"),
            (["--title", "T", "extra"], "unexpected argument: extra"),
            (["--title", "T", "--bogus"], "unknown option: --bogus"),
            (["--title"], "requires a value"),
            (["--title", "T", "--column"], "requires a value"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("create", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_owner_or_repository_that_do_not_exist_is_3(self):
        self.gh.respond({"query": "repository(owner: $repoOwner"},
                        stdout={"data": {"repositoryOwner": {"__typename": "User", "id": "U_1"}, "repository": None}})
        self.err(self.sh("create", "--title", "T"), 3, "repository not found: o/r")
        self.assertEqual(self.mutations(), [])
        self.gh.clear_rules()
        self.gh.respond({"query": "repository(owner: $repoOwner"},
                        stdout={"data": {"repositoryOwner": None, "repository": {"id": "R_1"}}})
        self.err(self.sh("create", "--title", "T"), 3, "owner not found: o")
        self.assertEqual(self.mutations(), [])

    def test_failure_creating_the_project_is_the_error_of_gh(self):
        self.gh.respond_graphql_errors({"mutation": "createProjectV2"},
                                       "Your token has not been granted the required scopes: project")
        self.err(self.sh("create", "--title", "T"), 4, "required scopes")

    def test_a_failure_after_the_creation_says_the_project_exists(self):
        cases = (
            ("linkProjectV2ToRepository", "link to the repository"),
            ("updateProjectV2Field", "set the columns"),
            ("createProjectV2View", "create the Kanban view"),
        )
        for mutation, step in cases:
            with self.subTest(step=step):
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.gh.respond_http_error({"mutation": mutation}, 502, "Bad Gateway")
                self.installed = False
                r = self.err(self.sh("create", "--title", "T", "--column", "A"), 1, "project #11 ")
                self.assertIn("was created, but the step '%s' failed" % step, r.stderr)
                self.assertIn("https://github.com/users/o/projects/11", r.stderr)
                self.assertIn("Bad Gateway", r.stderr)
                self.assertNotIn("deleteProjectV2", self.mutations())  # the project is not deleted

    def test_a_failure_reading_the_field_after_the_creation(self):
        self.gh.respond({"query": "field(name: $field)"},
                        stdout={"data": {"repositoryOwner": {"projectV2": {"field": None}}}})
        r = self.err(self.sh("create", "--title", "T", "--column", "A"), 3, "project #11 ")
        self.assertIn("the step 'read the Status field' failed", r.stderr)
        self.assertEqual(self.writes(), [])
        self.assertNotIn("createProjectV2View", self.mutations())

    def test_the_failure_of_a_step_stops_the_next_ones(self):
        self.gh.respond_http_error({"mutation": "linkProjectV2ToRepository"}, 403, "Resource not accessible")
        self.err(self.sh("create", "--title", "T", "--column", "A"), 4, "project #11 ")
        self.assertEqual(self.mutations(), ["createProjectV2", "linkProjectV2ToRepository"])


class ListTest(KanbanBase):
    def test_text_output_hides_the_closed_projects(self):
        r = self.ok(self.sh("list"))
        self.assertEqual(r.stderr, "")
        self.assertEqual(r.stdout.splitlines(), [
            "5\tBoard\topen\thttps://github.com/users/o/projects/5",
            "7\tDup\topen\thttps://github.com/users/o/projects/7",
            "8\tDup\topen\thttps://github.com/users/o/projects/8",
            "9\t2024\topen\thttps://github.com/users/o/projects/9",
        ])
        call = self.apis()[0]
        self.assertEqual((self.sequence(), call.paginate, call.variables), (["projects"], True, {"login": "o"}))

    def test_closed_shows_all_of_them(self):
        r = self.ok(self.sh("list", "--closed"))
        lines = r.stdout.splitlines()
        self.assertEqual(len(lines), 5)
        self.assertEqual(lines[1], "6\tOld\tclosed\thttps://github.com/users/o/projects/6")

    def test_json_output(self):
        r = self.ok(self.sh("list", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual([p["number"] for p in data], [5, 7, 8, 9])
        self.assertEqual([list(p) for p in data], [PROJECT_FIELDS] * 4)
        self.assertEqual(data[0], {"number": 5, "title": "Board", "url": "https://github.com/users/o/projects/5",
                                   "id": "PVT_5", "closed": False})
        closed = self.ok(self.sh("list", "--closed", "--json")).json()
        self.assertEqual([p["number"] for p in closed], [5, 6, 7, 8, 9])
        self.assertTrue(closed[1]["closed"])

    def test_json_of_a_title_with_special_characters(self):
        title = 'a "quoted" \\ title ñ'
        self.projects = [project(5, title)]
        self.project = self.projects[0]
        self.assertEqual(self.ok(self.sh("list", "--json")).json()[0]["title"], title)

    def test_no_projects(self):
        self.projects = []
        self.project = project(5)
        r = self.ok(self.sh("list"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        r = self.ok(self.sh("list", "--json"))
        self.assertEqual(r.stdout, "[]\n")

    def test_only_closed_ones_are_hidden(self):
        self.projects = [project(6, "Old", closed=True)]
        self.project = self.projects[0]
        self.assertEqual(self.ok(self.sh("list")).stdout, "")
        self.assertEqual(self.ok(self.sh("list", "--closed")).stdout.count("\n"), 1)

    def test_owner_option(self):
        self.owner = "acme"
        self.ok(self.sh("list", "--owner=acme"))
        self.assertEqual(self.apis()[0].variables, {"login": "acme"})

    def test_usage_errors(self):
        self.err(self.sh("list", "extra"), 2, "unexpected argument: extra")
        self.err(self.sh("list", "--bogus"), 2, "unknown option: --bogus")
        self.assertEqual(self.gh.calls(), [])


class ViewTest(KanbanBase):
    def test_text_output(self):
        r = self.ok(self.on("view"))
        self.assertEqual(r.stdout, "#5 Board\nURL: https://github.com/users/o/projects/5\nState: open\n"
                                   "Columns (Status):\n  Todo (GRAY)\n  Doing (BLUE)\n  Done (GREEN)\n")
        self.assertEqual(r.stderr, "")
        self.assertEqual(self.sequence(), ["project", "field", "items"])

    def test_closed_project(self):
        self.project = self.projects[1]
        self.assertIn("State: closed\n", self.on("view").stdout)

    def test_json_output(self):
        r = self.ok(self.on("view", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), VIEW_FIELDS)
        self.assertEqual(data["columns"], [{"name": "Todo", "color": "GRAY", "items": []},
                                           {"name": "Doing", "color": "BLUE", "items": []},
                                           {"name": "Done", "color": "GREEN", "items": []}])
        self.assertEqual({k: data[k] for k in PROJECT_FIELDS},
                         {"number": 5, "title": "Board", "url": "https://github.com/users/o/projects/5",
                          "id": "PVT_5", "closed": False})

    def test_names_with_special_characters(self):
        self.options = [opt("O_1", 'A "b" \\ ñ', "RED"), opt("O_2", "Two words", "PINK")]
        data = self.ok(self.on("view", "--json")).json()
        self.assertEqual([c["name"] for c in data["columns"]], ['A "b" \\ ñ', "Two words"])

    def test_usage_errors(self):
        self.err(self.on("view", "extra"), 2, "unexpected argument: extra")
        self.err(self.on("view", "--bogus"), 2, "unknown option: --bogus")


class DeleteTest(KanbanBase):
    def test_without_yes_is_2_and_makes_no_call(self):
        r = self.err(self.on("delete"), 2, "pass --yes")
        self.assertEqual(r.stdout, "")
        self.assertEqual(self.gh.calls(), [])

    def test_the_project_is_checked_before_yes(self):
        self.err(self.sh("delete"), 2, "--project NUMBER|TITLE is required")
        self.assertEqual(self.gh.calls(), [])

    def test_with_yes_deletes_the_project_and_prints_nothing(self):
        r = self.ok(self.on("delete", "--yes"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.sequence(), ["project", "deleteProjectV2"])
        self.assertEqual(self.apis()[-1].variables, {"projectId": "PVT_5"})

    def test_yes_in_any_position(self):
        self.ok(self.sh("delete", "--yes", "--project", "Board"))
        self.assertEqual(self.sequence(), ["projects", "deleteProjectV2"])
        self.assertEqual(self.apis()[-1].variables, {"projectId": "PVT_5"})

    def test_project_that_does_not_exist_is_3_and_deletes_nothing(self):
        self.err(self.sh("delete", "--project", "99", "--yes"), 3, "project not found: 99")
        self.assertEqual(self.mutations(), [])

    def test_failure_of_gh(self):
        self.gh.respond_http_error({"mutation": "deleteProjectV2"}, 403, "Forbidden")
        self.err(self.on("delete", "--yes"), 4, "Forbidden")

    def test_usage_errors(self):
        self.err(self.on("delete", "--yes", "extra"), 2, "unexpected argument")
        self.err(self.on("delete", "--yes", "--bogus"), 2, "unknown option")


class LinkTest(KanbanBase):
    def test_link(self):
        r = self.ok(self.on("link"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.sequence(), ["project", "owner+repo", "linked", "linkProjectV2ToRepository"])
        self.assertEqual(self.apis()[-1].variables, {"projectId": "PVT_5", "repositoryId": "R_1"})
        self.assertEqual(self.apis()[1].variables, {"login": "o", "repoOwner": "o", "repoName": "r"})

    def test_link_is_idempotent(self):
        self.linked = ["R_other", "R_1"]
        r = self.ok(self.on("link"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.mutations(), [])

    def test_link_when_it_is_linked_to_other_repositories_only(self):
        self.linked = ["R_other"]
        self.ok(self.on("link"))
        self.assertEqual(self.mutations(), ["linkProjectV2ToRepository"])

    def test_unlink(self):
        self.linked = ["R_1"]
        r = self.ok(self.on("unlink"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.sequence(), ["project", "owner+repo", "linked", "unlinkProjectV2FromRepository"])
        self.assertEqual(self.apis()[-1].variables, {"projectId": "PVT_5", "repositoryId": "R_1"})

    def test_unlink_is_idempotent(self):
        self.linked = ["R_other"]
        self.ok(self.on("unlink"))
        self.assertEqual(self.mutations(), [])
        self.linked = []
        self.ok(self.on("unlink"))
        self.assertEqual(self.mutations(), [])

    def test_json_output_is_the_project_in_every_case(self):
        for action, linked in (("link", []), ("link", ["R_1"]), ("unlink", ["R_1"]), ("unlink", [])):
            with self.subTest(action=action, linked=linked):
                self.gh.clear_rules()
                self.installed = False
                self.linked = linked
                r = self.ok(self.on(action, "--json"))
                one_line(self, r)
                data = r.json()
                self.assertEqual(list(data), PROJECT_FIELDS)
                self.assertEqual(data["number"], 5)

    def test_by_title(self):
        self.ok(self.sh("link", "--project", "Board"))
        self.assertEqual(self.sequence()[:2], ["projects", "owner+repo"])

    def test_a_repository_is_needed_and_nothing_is_called_without_it(self):
        self.err(self.norepo("link", "--project", "5", "--owner", "o"), 2, "needs a repository")
        self.err(self.norepo("unlink", "--project", "5", "--owner", "o"), 2, "needs a repository")
        self.err(self.norepo("link", "--project", "5"), 2, "--repo")
        self.assertEqual(self.apis(), [])

    def test_repository_that_does_not_exist_is_3(self):
        self.gh.respond({"query": "repository(owner: $repoOwner"},
                        stdout={"data": {"repositoryOwner": {"__typename": "User", "id": "U_1"}, "repository": None}})
        self.err(self.on("link"), 3, "repository not found: o/r")
        self.assertEqual(self.mutations(), [])

    def test_failure_of_gh(self):
        self.gh.respond_http_error({"mutation": "linkProjectV2ToRepository"}, 403, "Forbidden")
        self.err(self.on("link"), 4, "Forbidden")

    def test_usage_errors(self):
        self.err(self.on("link", "extra"), 2, "unexpected argument")
        self.err(self.on("unlink", "--bogus"), 2, "unknown option")


# ---------------------------------------------------------------------------
# The columns
# ---------------------------------------------------------------------------

class ColumnsListTest(KanbanBase):
    def test_text_output_has_name_color_and_cards(self):
        r = self.ok(self.on("columns"))
        self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tBLUE\t1\nDone\tGREEN\t0\n")
        self.assertEqual(r.stderr, "")
        self.assertEqual(self.sequence(), ["project", "field", "items"])
        self.assertEqual(self.writes(), [])

    def test_json_output(self):
        r = self.ok(self.on("columns", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual([list(c) for c in data], [COLUMN_FIELDS] * 3)
        self.assertEqual(data[1], {"name": "Doing", "color": "BLUE", "description": "In progress", "count": 1,
                                   "id": "O_doing"})
        self.assertEqual([(c["name"], c["count"]) for c in data], [("Todo", 2), ("Doing", 1), ("Done", 0)])

    def test_cards_are_counted_across_pages(self):
        self.items = ["O_done"] * 5 + ["O_todo"] * 3 + [None] * 2
        r = self.ok(self.on("columns"))
        self.assertEqual(r.stdout, "Todo\tGRAY\t3\nDoing\tBLUE\t0\nDone\tGREEN\t5\n")
        call = self.apis({"query": "items(first: 100"})[0]
        self.assertTrue(call.paginate)
        self.assertEqual(call.variables, {"login": "o", "number": 5, "field": "Status"})

    def test_cards_of_an_option_that_does_not_exist_do_not_count(self):
        self.items = ["O_gone", "O_todo"]
        self.assertEqual(self.ok(self.on("columns")).stdout, "Todo\tGRAY\t1\nDoing\tBLUE\t0\nDone\tGREEN\t0\n")

    def test_no_cards(self):
        self.items = []
        self.assertEqual(self.ok(self.on("columns")).stdout, "Todo\tGRAY\t0\nDoing\tBLUE\t0\nDone\tGREEN\t0\n")

    def test_the_count_asks_for_the_field_by_its_name(self):
        self.ok(self.on("columns"))
        self.assertEqual(self.apis({"query": "items(first: 100"})[0].variables["field"], "Status")

    def test_description_with_line_breaks_and_tabs_becomes_spaces(self):
        self.options = [opt("O_1", "A", "RED", "line1\nline2\tand\ttabs"), opt("O_2", "B")]
        data = self.ok(self.on("columns", "--json")).json()
        self.assertEqual(data[0]["description"], "line1 line2 and tabs")

    def test_empty_description_and_names_with_spaces(self):
        self.options = [opt("O_1", "Two words", "PURPLE", ""), opt("O_2", "Café ñ", "ORANGE", "d")]
        data = self.ok(self.on("columns", "--json")).json()
        self.assertEqual([(c["name"], c["description"], c["color"]) for c in data],
                         [("Two words", "", "PURPLE"), ("Café ñ", "d", "ORANGE")])
        self.assertEqual(self.on("columns").stdout, "Two words\tPURPLE\t0\nCafé ñ\tORANGE\t0\n")

    def test_usage_errors(self):
        self.err(self.on("columns", "extra"), 2, "unexpected argument: extra")
        self.err(self.on("columns", "--yes"), 2, "--yes is only used by 'columns set'")
        self.err(self.on("columns", "--bogus"), 2, "unknown option: --bogus")
        self.assertEqual(self.gh.calls(), [])


class ColumnAddTest(KanbanBase):
    def test_adds_at_the_end_in_gray_and_keeps_the_others_with_their_id(self):
        self.will_write(*default_options(), opt("O_new", "Review"))
        r = self.ok(self.on("column", "add", "Review"))
        self.assertEqual(self.sequence(), ["project", "field", "items", "updateProjectV2Field"])
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Doing"), self.kept("Done"), sent_opt("Review")])
        self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tBLUE\t1\nDone\tGREEN\t0\nReview\tGRAY\t0\n")

    def test_the_new_option_has_no_id_and_the_old_ones_keep_color_and_description(self):
        self.ok(self.on("column", "add", "Review"))
        options = self.sent()
        self.assertNotIn("id", options[3])
        self.assertEqual([o.get("id") for o in options], ["O_todo", "O_doing", "O_done", None])
        self.assertEqual([o["color"] for o in options], ["GRAY", "BLUE", "GREEN", "GRAY"])
        self.assertEqual(options[1]["description"], "In progress")

    def test_color_description_and_position(self):
        self.will_write(self.kept("Todo"), opt("O_new", "Review", "RED", "Being reviewed"),
                        self.kept("Doing"), self.kept("Done"))
        r = self.ok(self.on("column", "add", "Review", "--color", "red", "--description", "Being reviewed",
                            "--position", "2"))
        self.assertEqual(self.sent(), [self.kept("Todo"), sent_opt("Review", "RED", "Being reviewed"),
                                       self.kept("Doing"), self.kept("Done")])
        self.assertEqual(r.stdout.splitlines()[1], "Review\tRED\t0")

    def test_position_1_is_the_first_one(self):
        self.ok(self.on("column", "add", "First", "--position=1"))
        self.assertEqual([o.get("id") for o in self.sent()], [None, "O_todo", "O_doing", "O_done"])

    def test_a_position_beyond_the_end_is_the_end(self):
        self.ok(self.on("column", "add", "Last", "--position", "99"))
        self.assertEqual([o["name"] for o in self.sent()], ["Todo", "Doing", "Done", "Last"])

    def test_position_right_after_the_last(self):
        self.ok(self.on("column", "add", "Last", "--position", "4"))
        self.assertEqual([o["name"] for o in self.sent()], ["Todo", "Doing", "Done", "Last"])

    def test_every_color_in_any_case(self):
        for color in ("gray", "Blue", "GREEN", "yellow", "orange", "red", "pink", "purple"):
            with self.subTest(color=color):
                self.gh.clear_calls()
                self.ok(self.on("column", "add", "Z", "--color", color))
                self.assertEqual(self.sent()[-1]["color"], color.upper())

    def test_an_existing_column_is_not_an_error_and_changes_nothing(self):
        for name in ("Doing", "doing", "DOING"):
            with self.subTest(name=name):
                self.gh.clear_calls()
                r = self.ok(self.on("column", "add", name, "--color", "red", "--description", "other",
                                    "--position", "1"))
                self.assertEqual(self.writes(), [])
                self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tBLUE\t1\nDone\tGREEN\t0\n")

    def test_special_characters_in_name_and_description(self):
        name, desc = 'Q "a" \\ ñ', 'line1\nline2 "x" \t\\'
        self.ok(self.on("column", "add", name, "--description", desc))
        self.assertEqual(self.sent()[-1], sent_opt(name, "GRAY", desc))

    def test_the_request_is_one_json_body(self):
        self.ok(self.on("column", "add", "Review"))
        call = self.writes()[0]
        self.assertEqual(call.stdin.strip().count("\n"), 0)
        self.assertEqual(list(call.body), ["query", "variables"])
        self.assertTrue(call.body["query"].startswith("mutation($input: UpdateProjectV2FieldInput!)"))

    def test_json_output(self):
        self.will_write(*default_options(), opt("O_new", "Review"))
        r = self.ok(self.on("column", "add", "Review", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual([list(c) for c in data], [COLUMN_FIELDS] * 4)
        self.assertEqual(data[3], {"name": "Review", "color": "GRAY", "description": "", "count": 0, "id": "O_new"})
        self.assertEqual(data[0]["count"], 2)

    def test_usage_errors_before_any_call(self):
        for args, text in (
            (["Z", "--color", "mauve"], "invalid color: mauve"),
            (["Z", "--color", ""], "color"),
            (["Z", "--position", "0"], "invalid position: 0"),
            (["Z", "--position", "-1"], "invalid position: -1"),
            (["Z", "--position", "abc"], "invalid position: abc"),
            (["Z", "--position", "1.5"], "invalid position: 1.5"),
            (["Z", "--position", "٣"], "invalid position"),
            ([], "missing argument"),
            (["A", "B"], "unexpected argument: B"),
            ([""], "the column name is empty"),
            (["Z", "--bogus"], "unknown option: --bogus"),
        ):
            with self.subTest(args=args):
                self.err(self.on("column", "add", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_an_option_without_its_value_is_a_usage_error(self):
        self.err(self.sh("column", "add", "Z", "--project", "5", "--color"), 2, "option --color requires a value")
        self.err(self.sh("column", "add", "Z", "--project", "5", "--position"), 2, "option --position requires a value")
        self.assertEqual(self.gh.calls(), [])

    def test_failure_of_the_write(self):
        self.gh.respond_graphql_errors({"mutation": "updateProjectV2Field"},
                                       "Your token has not been granted the required scopes: project")
        self.err(self.on("column", "add", "Z"), 4, "required scopes")

    def test_failure_of_the_write_with_a_gh_error(self):
        self.gh.respond_http_error({"mutation": "updateProjectV2Field"}, 502, "Bad Gateway")
        self.err(self.on("column", "add", "Z"), 1, "Bad Gateway")

    def test_the_colors_that_github_gave_are_kept_as_they_are(self):
        self.options = [opt("O_1", "A", "PINK", "x"), opt("O_2", "B", "ORANGE")]
        self.ok(self.on("column", "add", "C"))
        self.assertEqual(self.sent(), [sent_opt("A", "PINK", "x", "O_1"), sent_opt("B", "ORANGE", "", "O_2"),
                                       sent_opt("C")])


class ColumnRenameTest(KanbanBase):
    def test_renames_keeping_the_id_and_the_rest(self):
        self.will_write(self.kept("Todo"), self.kept("Doing", name="In review"), self.kept("Done"))
        r = self.ok(self.on("column", "rename", "Doing", "In review"))
        self.assertEqual(self.sequence(), ["project", "field", "items", "updateProjectV2Field"])
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Doing", name="In review"), self.kept("Done")])
        self.assertEqual(r.stdout, "Todo\tGRAY\t2\nIn review\tBLUE\t1\nDone\tGREEN\t0\n")

    def test_the_old_name_is_matched_ignoring_case(self):
        self.ok(self.on("column", "rename", "dOiNg", "Busy"))
        self.assertEqual([o["name"] for o in self.sent()], ["Todo", "Busy", "Done"])
        self.assertEqual(self.sent()[1]["id"], "O_doing")

    def test_only_the_case_can_change(self):
        self.ok(self.on("column", "rename", "todo", "TODO"))
        self.assertEqual(self.sent()[0], self.kept("Todo", name="TODO"))

    def test_the_same_name_changes_nothing(self):
        r = self.ok(self.on("column", "rename", "Doing", "Doing"))
        self.assertEqual(self.writes(), [])
        self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tBLUE\t1\nDone\tGREEN\t0\n")

    def test_a_name_that_another_column_has_is_2(self):
        self.err(self.on("column", "rename", "Doing", "done"), 2, "another column is already called 'Done'")
        self.assertEqual(self.writes(), [])

    def test_a_column_that_does_not_exist_is_3_and_lists_the_existing_ones(self):
        r = self.err(self.on("column", "rename", "Nope", "X"), 3, "column not found: Nope")
        self.assertIn("(columns of 'Status': Todo, Doing, Done)", r.stderr)
        self.assertEqual(self.writes(), [])

    def test_special_characters(self):
        name = 'New "name" \\ ñ'
        self.ok(self.on("column", "rename", "Done", name))
        self.assertEqual(self.sent()[2], self.kept("Done", name=name))

    def test_json_output(self):
        self.will_write(self.kept("Todo"), self.kept("Doing", name="X"), self.kept("Done"))
        r = self.ok(self.on("column", "rename", "Doing", "X", "--json"))
        one_line(self, r)
        self.assertEqual([c["name"] for c in r.json()], ["Todo", "X", "Done"])
        self.assertEqual(r.json()[1]["id"], "O_doing")
        self.assertEqual(r.json()[1]["count"], 1)  # the cards stay with the column

    def test_usage_errors(self):
        for args, text in (([], "missing argument"), (["A"], "missing argument"), (["A", "B", "C"], "unexpected argument"),
                           (["A", ""], "the new name is empty"), (["A", "B", "--bogus"], "unknown option")):
            with self.subTest(args=args):
                self.err(self.on("column", "rename", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class ColumnEditTest(KanbanBase):
    def test_color(self):
        self.will_write(self.kept("Todo"), self.kept("Doing", color="RED"), self.kept("Done"))
        r = self.ok(self.on("column", "edit", "doing", "--color", "red"))
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Doing", color="RED"), self.kept("Done")])
        self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tRED\t1\nDone\tGREEN\t0\n")

    def test_description_keeps_the_color(self):
        self.ok(self.on("column", "edit", "Todo", "--description", "To be done"))
        self.assertEqual(self.sent(), [self.kept("Todo", description="To be done"), self.kept("Doing"),
                                       self.kept("Done")])

    def test_both(self):
        self.ok(self.on("column", "edit", "Done", "--color=PURPLE", "--description=Finished"))
        self.assertEqual(self.sent()[2], self.kept("Done", color="PURPLE", description="Finished"))

    def test_an_empty_description_removes_it(self):
        self.ok(self.on("column", "edit", "Doing", "--description", ""))
        self.assertEqual(self.sent()[1], self.kept("Doing", description=""))

    def test_the_order_and_the_ids_do_not_change(self):
        self.ok(self.on("column", "edit", "Doing", "--color", "pink"))
        self.assertEqual([o["id"] for o in self.sent()], ["O_todo", "O_doing", "O_done"])

    def test_the_same_values_change_nothing(self):
        self.ok(self.on("column", "edit", "Doing", "--color", "blue", "--description", "In progress"))
        self.assertEqual(self.writes(), [])

    def test_a_column_that_does_not_exist_is_3_and_lists_the_existing_ones(self):
        r = self.err(self.on("column", "edit", "Nope", "--color", "red"), 3, "column not found: Nope")
        self.assertIn("Todo, Doing, Done", r.stderr)
        self.assertEqual(self.writes(), [])

    def test_special_characters_in_the_description(self):
        desc = 'He said "x"\n\\ ñ'
        self.ok(self.on("column", "edit", "Todo", "--description", desc))
        self.assertEqual(self.sent()[0]["description"], desc)

    def test_json_output(self):
        self.will_write(self.kept("Todo", color="RED"), self.kept("Doing"), self.kept("Done"))
        r = self.ok(self.on("column", "edit", "Todo", "--color", "red", "--json"))
        one_line(self, r)
        self.assertEqual((r.json()[0]["color"], r.json()[0]["count"]), ("RED", 2))

    def test_usage_errors_before_any_call(self):
        for args, text in (
            (["Todo"], "nothing to change"),
            (["Todo", "--color", "mauve"], "invalid color: mauve"),
            ([], "missing argument"),
            (["Todo", "x", "--color", "red"], "unexpected argument: x"),
            (["Todo", "--position", "1", "--color", "red"], "unknown option: --position"),
        ):
            with self.subTest(args=args):
                self.err(self.on("column", "edit", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class ColumnMoveTest(KanbanBase):
    def test_to_the_first_position(self):
        self.will_write(self.kept("Done"), self.kept("Todo"), self.kept("Doing"))
        r = self.ok(self.on("column", "move", "Done", "--position", "1"))
        self.assertEqual(self.sent(), [self.kept("Done"), self.kept("Todo"), self.kept("Doing")])
        self.assertEqual(r.stdout, "Done\tGREEN\t0\nTodo\tGRAY\t2\nDoing\tBLUE\t1\n")

    def test_to_the_middle(self):
        self.ok(self.on("column", "move", "todo", "--position", "2"))
        self.assertEqual(self.sent(), [self.kept("Doing"), self.kept("Todo"), self.kept("Done")])

    def test_to_the_end(self):
        self.ok(self.on("column", "move", "Todo", "--position=3"))
        self.assertEqual([o["id"] for o in self.sent()], ["O_doing", "O_done", "O_todo"])

    def test_a_position_beyond_the_end_is_the_last_one(self):
        self.ok(self.on("column", "move", "Todo", "--position", "50"))
        self.assertEqual([o["name"] for o in self.sent()], ["Doing", "Done", "Todo"])

    def test_every_column_keeps_its_id_color_and_description(self):
        self.ok(self.on("column", "move", "Doing", "--position", "3"))
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Done"), self.kept("Doing")])

    def test_moving_to_where_it_already_is_changes_nothing(self):
        for name, position in (("Todo", "1"), ("Doing", "2"), ("Done", "3"), ("Done", "9")):
            with self.subTest(name=name, position=position):
                self.gh.clear_calls()
                r = self.ok(self.on("column", "move", name, "--position", position))
                self.assertEqual(self.writes(), [])
                self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tBLUE\t1\nDone\tGREEN\t0\n")

    def test_a_column_that_does_not_exist_is_3_and_lists_the_existing_ones(self):
        r = self.err(self.on("column", "move", "Nope", "--position", "1"), 3, "column not found: Nope")
        self.assertIn("Todo, Doing, Done", r.stderr)

    def test_json_output(self):
        self.will_write(self.kept("Done"), self.kept("Todo"), self.kept("Doing"))
        r = self.ok(self.on("column", "move", "Done", "--position", "1", "--json"))
        one_line(self, r)
        self.assertEqual([c["name"] for c in r.json()], ["Done", "Todo", "Doing"])

    def test_usage_errors_before_any_call(self):
        for args, text in (
            (["Todo"], "--position N is required"),
            (["--position", "1"], "missing argument"),
            (["Todo", "--position", "0"], "invalid position: 0"),
            (["Todo", "--position", "x"], "invalid position: x"),
            (["Todo", "Doing", "--position", "1"], "unexpected argument: Doing"),
        ):
            with self.subTest(args=args):
                self.err(self.on("column", "move", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class ColumnDeleteTest(KanbanBase):
    def test_a_column_without_cards_is_deleted_without_yes(self):
        self.will_write(self.kept("Todo"), self.kept("Doing"))
        r = self.ok(self.on("column", "delete", "Done"))
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Doing")])  # the others, with their id
        self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tBLUE\t1\n")

    def test_a_column_with_cards_without_yes_is_2_and_deletes_nothing(self):
        r = self.err(self.on("column", "delete", "Todo"), 2, "column 'Todo' has 2 cards: pass --yes")
        self.assertEqual(self.writes(), [])
        self.assertEqual(self.sequence(), ["project", "field", "items"])
        self.assertEqual(r.stdout, "")

    def test_a_column_with_cards_with_yes(self):
        self.will_write(self.kept("Doing"), self.kept("Done"))
        r = self.ok(self.on("column", "delete", "todo", "--yes"))
        self.assertEqual(self.sent(), [self.kept("Doing"), self.kept("Done")])
        self.assertEqual(r.stdout, "Doing\tBLUE\t1\nDone\tGREEN\t0\n")

    def test_yes_in_any_position(self):
        self.ok(self.sh("column", "delete", "--yes", "Doing", "--project", "5"))
        self.assertEqual([o["id"] for o in self.sent()], ["O_todo", "O_done"])

    def test_the_cards_without_a_column_do_not_count(self):
        self.items = [None, None, None]
        self.ok(self.on("column", "delete", "Todo"))
        self.assertEqual([o["name"] for o in self.sent()], ["Doing", "Done"])

    def test_the_cards_of_other_columns_do_not_count(self):
        self.items = ["O_todo", "O_doing"]
        self.ok(self.on("column", "delete", "Done"))
        self.assertEqual([o["name"] for o in self.sent()], ["Todo", "Doing"])

    def test_a_column_that_does_not_exist_is_3_and_lists_the_existing_ones(self):
        r = self.err(self.on("column", "delete", "Nope", "--yes"), 3, "column not found: Nope")
        self.assertIn("(columns of 'Status': Todo, Doing, Done)", r.stderr)
        self.assertEqual(self.writes(), [])

    def test_the_only_column_cannot_be_deleted(self):
        self.options = [opt("O_one", "One")]
        self.items = []
        self.err(self.on("column", "delete", "One", "--yes"), 2, "a field needs at least one column")
        self.assertEqual(self.writes(), [])

    def test_json_output(self):
        self.will_write(self.kept("Todo"), self.kept("Doing"))
        r = self.ok(self.on("column", "delete", "Done", "--json"))
        one_line(self, r)
        self.assertEqual([c["name"] for c in r.json()], ["Todo", "Doing"])

    def test_usage_errors_before_any_call(self):
        for args, text in (([], "missing argument"), (["A", "B"], "unexpected argument: B"),
                           (["A", "--bogus"], "unknown option")):
            with self.subTest(args=args):
                self.err(self.on("column", "delete", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])


class ColumnsSetTest(KanbanBase):
    def test_keeps_creates_and_deletes(self):
        # Done is kept (and moved first), Review is new, Todo and Doing are deleted (they have cards)
        self.will_write(self.kept("Done"), opt("O_new", "Review"))
        r = self.ok(self.on("columns", "set", "Done", "Review", "--yes"))
        self.assertEqual(self.sent(), [self.kept("Done"), sent_opt("Review")])
        self.assertEqual(self.sequence(), ["project", "field", "items", "updateProjectV2Field"])
        self.assertEqual(r.stdout, "Done\tGREEN\t0\nReview\tGRAY\t0\n")

    def test_the_ones_that_stay_keep_their_id_color_and_description_in_the_new_order(self):
        self.will_write(self.kept("Done"), self.kept("Todo"), opt("O_x", "Extra"), self.kept("Doing"))
        self.ok(self.on("columns", "set", "Done", "Todo", "Extra", "Doing"))
        self.assertEqual(self.sent(), [self.kept("Done"), self.kept("Todo"), sent_opt("Extra"), self.kept("Doing")])

    def test_names_are_matched_ignoring_case_and_github_names_are_kept(self):
        self.ok(self.on("columns", "set", "DOING", "todo"))  # Done has no cards: nothing needs --yes
        self.assertEqual(self.sent(), [self.kept("Doing"), self.kept("Todo")])

    def test_creating_columns_only(self):
        self.will_write(*default_options(), opt("N_1", "A"), opt("N_2", "B"))
        r = self.ok(self.on("columns", "set", "Todo", "Doing", "Done", "A", "B"))
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Doing"), self.kept("Done"), sent_opt("A"),
                                       sent_opt("B")])
        self.assertTrue(r.stdout.endswith("A\tGRAY\t0\nB\tGRAY\t0\n"))

    def test_deleting_columns_without_cards_needs_no_yes(self):
        self.ok(self.on("columns", "set", "Todo", "Doing"))
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Doing")])

    def test_deleting_columns_with_cards_without_yes_is_2_and_lists_them(self):
        r = self.err(self.on("columns", "set", "Done", "New"), 2, "these columns have cards and would be deleted")
        self.assertIn("Todo (2 cards), Doing (1 cards)", r.stderr)
        self.assertIn("pass --yes", r.stderr)
        self.assertEqual(self.writes(), [])

    def test_only_the_columns_with_cards_are_listed(self):
        r = self.err(self.on("columns", "set", "Todo"), 2, "Doing (1 cards)")
        self.assertNotIn("Done", r.stderr.split("deleted:")[1])

    def test_with_yes_the_cards_are_not_touched(self):
        self.ok(self.on("columns", "set", "Done", "--yes"))
        self.assertEqual(self.sent(), [self.kept("Done")])
        self.assertEqual(self.mutations(), ["updateProjectV2Field"])  # no item is moved or deleted

    def test_the_same_columns_in_the_same_order_send_nothing(self):
        r = self.ok(self.on("columns", "set", "Todo", "Doing", "Done"))
        self.assertEqual(self.writes(), [])
        self.assertEqual(r.stdout, "Todo\tGRAY\t2\nDoing\tBLUE\t1\nDone\tGREEN\t0\n")
        r = self.ok(self.on("columns", "set", "todo", "DOING", "done"))
        self.assertEqual(self.writes(), [])

    def test_only_a_change_of_order_is_sent(self):
        self.ok(self.on("columns", "set", "Doing", "Todo", "Done"))
        self.assertEqual(self.sent(), [self.kept("Doing"), self.kept("Todo"), self.kept("Done")])

    def test_names_with_spaces_and_special_characters(self):
        self.ok(self.on("columns", "set", "Todo", 'In "review" \\ ñ', "Two words", "Doing", "Done"))
        self.assertEqual(self.sent()[1:3], [sent_opt('In "review" \\ ñ'), sent_opt("Two words")])

    def test_json_output(self):
        self.will_write(self.kept("Done"), opt("O_new", "Review"))
        r = self.ok(self.on("columns", "set", "Done", "Review", "--yes", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), [
            {"name": "Done", "color": "GREEN", "description": "", "count": 0, "id": "O_done"},
            {"name": "Review", "color": "GRAY", "description": "", "count": 0, "id": "O_new"}])

    def test_usage_errors_before_any_call(self):
        for args, text in (
            (["set"], "needs the names of the columns"),
            (["set", "A", "a"], "column given twice: a"),
            (["set", "A", "B", "A"], "column given twice: A"),
            (["set", ""], "a column name is empty"),
            (["set", "A", "--bogus"], "unknown option: --bogus"),
        ):
            with self.subTest(args=args):
                self.err(self.on("columns", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_failure_of_the_write(self):
        self.gh.respond_http_error({"mutation": "updateProjectV2Field"}, 403, "Resource not accessible")
        self.err(self.on("columns", "set", "Todo", "New", "--yes"), 4, "Resource not accessible")


# ---------------------------------------------------------------------------
# Usage, help, token and JSON of every command
# ---------------------------------------------------------------------------

class UsageTest(KanbanBase):
    def test_no_subcommand_prints_the_help_on_stderr_and_exits_2(self):
        r = self.bare()
        self.assertEqual((r.code, r.stdout), (2, ""))
        self.assertIn("Usage: github-kanban.sh SUBCOMMAND", r.stderr)
        self.assertIn("github-kanban.sh: error: missing subcommand", r.stderr)
        self.assertEqual(self.gh.calls(), [])
        r = self.bare("--repo", "o/r", "--token", TOK, "--json")
        self.assertEqual((r.code, r.stdout), (2, ""))

    def test_unknown_subcommand(self):
        self.err(self.sh("frobnicate"), 2, "unknown subcommand: frobnicate")
        self.assertEqual(self.gh.calls(), [])

    def test_column_without_or_with_an_unknown_verb(self):
        self.err(self.sh("column"), 2, "missing subcommand of column")
        self.err(self.sh("column", "frobnicate"), 2, "unknown subcommand: column frobnicate")
        self.assertEqual(self.gh.calls(), [])

    def test_missing_repository_is_2(self):
        self.err(self.bare("list", "--token", TOK), 2, "--repo")
        self.assertEqual(self.apis(), [])

    def test_missing_token_is_4(self):
        self.err(self.bare("list", "--repo", "o/r"), 4, "GH_TOKEN")
        self.assertEqual(self.apis(), [])

    def test_gh_that_is_too_old_is_5(self):
        self.gh.set_version("2.39.0")
        self.err(self.sh("list"), 5, "too old")

    def test_gh_that_is_missing_is_5(self):
        tools = tempfile.mkdtemp(prefix="kanban-path-")
        self.addCleanup(shutil.rmtree, tools, ignore_errors=True)
        for name in ("bash", "git", "head", "mktemp", "rm", "cat", "dirname", "readlink", "env"):
            os.symlink(shutil.which(name), os.path.join(tools, name))
        r = self.gh.run([shutil.which("bash"), KANBAN_SH, "list", "--repo", "o/r", "--token", TOK],
                        env={"PATH": tools})
        self.assertEqual(r.code, 5, r)
        self.assertIn("not installed", r.stderr)

    def test_the_global_options_are_valid_anywhere(self):
        for args in (["--json", "--repo", "o/r", "--token", TOK, "columns", "--project", "5"],
                     ["columns", "--json", "--project", "5", "--repo=o/r", "--token=" + TOK],
                     ["columns", "--project", "5", "--token", TOK, "--json", "--repo", "o/r"]):
            with self.subTest(args=args):
                self.assertEqual(len(self.ok(self.bare(*args)).json()), 3)

    def test_repo_and_token_from_the_environment(self):
        self.ok(self.bare("list", env={"GH_REPO": "o/r", "GH_TOKEN": "env-token"}))
        self.assertEqual(self.apis()[0].token, "env-token")
        self.ok(self.bare("list", env={"GH_REPO": "o/r", "GITHUB_TOKEN": "github-token"}))
        self.assertEqual(self.apis()[1].token, "github-token")

    def test_the_session_of_gh_is_used_without_token(self):
        self.gh.set_session_token("session-token")
        self.ok(self.bare("list", "--repo", "o/r"))
        self.assertEqual(len(self.gh.calls(kind="auth_token")), 1)

    def test_the_repository_comes_from_origin_of_the_current_folder(self):
        folder = os.path.join(self.gh.dir, "clone")
        os.mkdir(folder)
        subprocess.run(["git", "init", "-q", folder], check=True)
        subprocess.run(["git", "-C", folder, "remote", "add", "origin", "git@github.com:o/r.git"], check=True)
        self.ok(self.bare("list", "--token", TOK, cwd=folder))
        self.assertEqual(self.apis()[0].variables, {"login": "o"})


class HelpTest(KanbanBase):
    TOPICS = [[], ["create"], ["ensure"], ["list"], ["view"], ["delete"], ["link"], ["unlink"], ["columns"], ["column"],
              ["column", "add"], ["column", "rename"], ["column", "edit"], ["column", "move"],
              ["column", "delete"], ["add"], ["move"], ["remove"], ["items"]]

    def test_help_of_every_subcommand_exits_0_without_token_repository_or_gh(self):
        self.gh.set_version(None)  # not even gh is needed
        for topic in self.TOPICS:
            for form in (topic + ["--help"], topic + ["-h"], ["help"] + topic):
                with self.subTest(form=form):
                    r = self.bare(*form)
                    self.assertEqual(r.code, 0, r)
                    self.assertEqual(r.stderr, "")
                    self.assertTrue(r.stdout.startswith("Usage: github-kanban.sh"), r.stdout)
                    self.assertIn("Global options", r.stdout)
        self.assertEqual(self.gh.calls(), [])

    def test_help_of_columns_set(self):
        for form in (["columns", "set", "--help"], ["columns", "set", "A", "-h"]):
            r = self.bare(*form)
            self.assertEqual(r.code, 0, r)
            self.assertIn("columns set NAME...", r.stdout)

    def test_help_after_other_arguments(self):
        r = self.bare("create", "--title", "x", "--help")
        self.assertEqual(r.code, 0, r)
        self.assertTrue(r.stdout.startswith("Usage: github-kanban.sh create "), r.stdout)
        r = self.bare("--help", "column", "add")
        self.assertTrue(r.stdout.startswith("Usage: github-kanban.sh column add "), r.stdout)
        r = self.bare("column", "add", "X", "--project", "5", "--help")
        self.assertTrue(r.stdout.startswith("Usage: github-kanban.sh column add "), r.stdout)
        self.assertEqual(self.gh.calls(), [])

    def test_the_help_of_each_subcommand_is_its_own(self):
        seen = {tuple(topic): self.bare(*(topic + ["--help"])).stdout for topic in self.TOPICS}
        self.assertEqual(len(set(seen.values())), len(self.TOPICS))
        for sub in ("create", "ensure", "list", "view", "delete", "link", "unlink", "columns", "column add", "column rename",
                    "column edit", "column move", "column delete", "add", "move", "remove", "items"):
            self.assertIn(sub, seen[()])

    def test_help_is_in_english_and_mentions_the_options(self):
        self.assertIn("--column", self.bare("create", "--help").stdout)
        self.assertIn("--no-link", self.bare("create", "--help").stdout)
        self.assertIn("--closed", self.bare("list", "--help").stdout)
        self.assertIn("--yes", self.bare("delete", "--help").stdout)
        self.assertIn("--position", self.bare("column", "add", "--help").stdout)
        self.assertIn("--color", self.bare("column", "edit", "--help").stdout)
        self.assertIn("--field", self.bare("--help").stdout)
        self.assertIn("--owner", self.bare("--help").stdout)
        self.assertIn("--token", self.bare("--help").stdout)
        self.assertIn("ps", self.bare("--help").stdout)  # the warning about the token in the command line

    def test_help_for_an_unknown_topic_is_a_usage_error(self):
        self.err(self.bare("help", "bogus"), 2, "unknown subcommand: bogus")
        self.err(self.bare("help", "column", "bogus"), 2, "unknown subcommand: column bogus")
        self.err(self.bare("bogus", "--help"), 2, "unknown subcommand: bogus")

    def test_help_does_not_print_the_token(self):
        r = self.bare("view", "--token", SECRET, "--help")
        self.assertEqual(r.code, 0, r)
        self.assertNotIn(SECRET, r.stdout + r.stderr)


class TokenAndJsonTest(KanbanBase):
    """The token reaches gh as GH_TOKEN and is never printed; JSON is always one line."""

    COMMANDS = (
        ["create", "--title", "T", "--column", "A"],
        ["create", "--title", "T", "--no-link"],
        ["list"],
        ["list", "--closed"],
        ["view", "--project", "5"],
        ["delete", "--project", "5", "--yes"],
        ["link", "--project", "5"],
        ["unlink", "--project", "5"],
        ["columns", "--project", "5"],
        ["columns", "set", "Done", "New", "--yes", "--project", "5"],
        ["column", "add", "New", "--project", "5"],
        ["column", "rename", "Todo", "Pending", "--project", "5"],
        ["column", "edit", "Todo", "--color", "red", "--project", "5"],
        ["column", "move", "Done", "--position", "1", "--project", "5"],
        ["column", "delete", "Done", "--project", "5"],
    )
    # they print nothing as text
    SILENT = ("delete", "link", "unlink")

    def test_the_token_reaches_every_gh_call_as_gh_token(self):
        self.linked = ["R_1"]  # so that unlink has something to do
        self._ensure_installed()
        for args in self.COMMANDS:
            with self.subTest(args=args):
                self.gh.clear_calls()
                r = self.ok(self.gh.run([KANBAN_SH, *args, "--repo", "o/r", "--token", SECRET]))
                self.assertNotIn(SECRET, r.stdout + r.stderr)
                calls = self.apis()
                self.assertTrue(calls)
                for call in calls:
                    self.assertEqual((call.has_token, call.token), (True, SECRET), call)
                    self.assertNotIn(SECRET, " ".join(call.argv))
                    self.assertNotIn(SECRET, call.stdin or "")
                self.assertEqual(self.gh.calls(kind="auth_token"), [])  # no session was needed

    def test_the_token_option_wins_over_the_environment(self):
        self._ensure_installed()
        self.ok(self.gh.run([KANBAN_SH, "list", "--repo", "o/r", "--token", SECRET], env={"GH_TOKEN": "other"}))
        self.assertEqual(self.apis()[0].token, SECRET)

    def test_the_token_is_not_in_the_environment_of_the_test_process(self):
        self.ok(self.sh("list"))
        self.assertNotIn("GH_TOKEN", os.environ)

    def test_the_token_is_redacted_in_errors(self):
        leak = "Bad credentials %s" % SECRET
        for args in (["list"], ["view", "--project", "5"], ["create", "--title", "x"], ["columns", "--project", "5"],
                     ["column", "add", "X", "--project", "5"], ["delete", "--project", "5", "--yes"]):
            with self.subTest(args=args):
                self.gh.clear_rules()
                self.gh.respond_http_error({}, 401, leak)
                self.installed = True
                r = self.gh.run([KANBAN_SH, *args, "--repo", "o/r", "--token", SECRET])
                self.assertEqual(r.code, 4, r)
                self.assertNotIn(SECRET, r.stdout + r.stderr)
                self.assertIn("***", r.stderr)

    def test_the_token_is_not_in_usage_errors(self):
        for args in (["frobnicate"], ["create"], ["view", "--project", "5", "--bogus"], ["delete", "--project", "5"],
                     ["column", "add", "X", "--color", "nope", "--project", "5"], ["columns", "--project", "5", "x"]):
            with self.subTest(args=args):
                r = self.gh.run([KANBAN_SH, *args, "--repo", "o/r", "--token", SECRET])
                self.assertEqual(r.code, 2, r)
                self.assertNotIn(SECRET, r.stdout + r.stderr)

    def test_json_is_always_on_one_line(self):
        self.linked = ["R_1"]
        for args in self.COMMANDS:
            if args[0] == "delete":
                continue  # prints nothing
            with self.subTest(args=args):
                r = self.ok(self.sh(*args, "--json"))
                one_line(self, r)
                json.loads(r.stdout)

    def test_json_of_each_command_has_the_documented_shape(self):
        self.linked = ["R_1"]
        for args in (["create", "--title", "T"], ["link", "--project", "5"], ["unlink", "--project", "5"]):
            with self.subTest(args=args):
                self.assertEqual(list(self.ok(self.sh(*args, "--json")).json()), PROJECT_FIELDS)
        self.assertEqual([list(p) for p in self.ok(self.sh("list", "--json")).json()], [PROJECT_FIELDS] * 4)
        self.assertEqual(list(self.ok(self.sh("view", "--project", "5", "--json")).json()), VIEW_FIELDS)
        for args in (["columns"], ["columns", "set", "Todo", "New", "--yes"], ["column", "add", "New"],
                     ["column", "rename", "Todo", "X"], ["column", "edit", "Todo", "--color", "red"],
                     ["column", "move", "Done", "--position", "1"], ["column", "delete", "Done"]):
            with self.subTest(args=args):
                data = self.ok(self.sh(*args, "--project", "5", "--json")).json()
                self.assertTrue(data)
                self.assertEqual([list(c) for c in data], [COLUMN_FIELDS] * len(data))

    def test_text_output_has_no_json(self):
        self.linked = ["R_1"]
        for args in self.COMMANDS:
            with self.subTest(args=args):
                r = self.ok(self.sh(*args))
                self.assertNotIn(r.stdout[:1], ("[", "{"), r.stdout)
                if args[0] in self.SILENT:
                    self.assertEqual(r.stdout, "")

    def test_the_commands_that_print_nothing_print_nothing_in_json_either_if_they_delete(self):
        r = self.ok(self.on("delete", "--yes", "--json"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))

# ---------------------------------------------------------------------------
# The cards: add, move, remove, items and view with cards
# ---------------------------------------------------------------------------

OPTION_NAMES = {"O_todo": "Todo", "O_doing": "Doing", "O_done": "Done", "O_gone": "Gone"}


def card_node(id_, number, title, state="OPEN", option=None, repo="o/r", status=None):
    """An item of the project whose content is an issue, as the GraphQL API gives it."""
    return {"id": id_,
            "fieldValueByName": {"name": OPTION_NAMES[option], "optionId": option} if option else None,
            "content": {"number": number, "title": title, "state": state, "repository": {"nameWithOwner": repo},
                        "status": {"name": status} if status else None}}


def other_node(id_, option=None):
    """An item that is not an issue (a pull request or a draft): its content has no fields of an issue."""
    return {"id": id_,
            "fieldValueByName": {"name": OPTION_NAMES[option], "optionId": option} if option else None,
            "content": {}}


def default_nodes():
    """The items of the board, in the order of GitHub. Of the repository `o/r`: #1 #2 #3 #4 #6 #8."""
    return [
        card_node("X_1", 1, "Elsewhere one", "OPEN", "O_done", repo="other/repo"),   # same number as #1
        card_node("PVTI_1", 1, "First", "OPEN", "O_todo"),
        card_node("PVTI_2", 2, "Second", "CLOSED", "O_todo"),
        card_node("PVTI_3", 3, "Third", "OPEN", "O_doing"),
        card_node("PVTI_4", 4, "Fourth", "OPEN"),                                    # without a column
        other_node("PVTI_pr", "O_todo"),
        other_node("PVTI_draft"),
        card_node("X_7", 7, "Elsewhere seven", "CLOSED", "O_doing", repo="other/repo"),
        card_node("PVTI_6", 6, "Sixth", "CLOSED", "O_done"),
        card_node("PVTI_8", 8, "Upper", "OPEN", "O_doing", repo="O/R"),             # the repo name in other case
    ]


# The cards of o/r in default_nodes(): number, title, column, state (what `items` prints, in order).
DEFAULT_ITEMS = [(1, "First", "Todo", "open"), (2, "Second", "Todo", "closed"), (3, "Third", "Doing", "open"),
                 (4, "Fourth", "(none)", "open"), (6, "Sixth", "Done", "closed"), (8, "Upper", "Doing", "open")]
ITEM_IDS = {1: "PVTI_1", 2: "PVTI_2", 3: "PVTI_3", 4: "PVTI_4", 6: "PVTI_6", 8: "PVTI_8"}


def items_text(rows):
    return "".join("%d\t%s\t%s\t%s\n" % row for row in rows)


class CardsBase(KanbanBase):
    """KanbanBase with cards: `nodes` (the items of the project, with their content, in pages of
    `page_size`) and `issues` (what REST answers for each issue of o/r; any other one is a 404)."""

    def setUp(self):
        super().setUp()
        self.nodes = default_nodes()
        self.page_size = 3
        # 10 and 12 exist and are not on the board; 11 is a pull request; 7 exists (the one on the board is
        # of another repository); the cards of the board exist too.
        self.issues = {10: {"node_id": "I_10"}, 12: {"node_id": "I_12"}, 7: {"node_id": "I_7"},
                       11: {"node_id": "I_11", "pull_request": {"url": "https://api.github.com/x"}}}
        for number in ITEM_IDS:
            self.issues[number] = {"node_id": "I_%d" % number}

    def install(self):
        gh = self.gh
        gh.respond({"query": "items(first: 100", "variables": {"login": self.owner}},
                   pages=[{"data": {"repositoryOwner": {"projectV2": {"items": {
                       "pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": page}}}}}
                       for page in chunks(self.nodes, self.page_size)])
        for number, body in self.issues.items():
            gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/%d" % number}, stdout=body)
        gh.respond_http_error({"endpoint": "repos/o/r/issues/*"}, 404, "Not Found")
        gh.respond({"mutation": "addProjectV2ItemById"},
                   stdout={"data": {"addProjectV2ItemById": {"item": {"id": "PVTI_new"}}}})
        gh.respond({"mutation": "updateProjectV2ItemFieldValue"},
                   stdout={"data": {"updateProjectV2ItemFieldValue": {"projectV2Item": {"id": "PVTI_x"}}}})
        gh.respond({"mutation": "deleteProjectV2Item"},
                   stdout={"data": {"deleteProjectV2Item": {"deletedItemId": "PVTI_x"}}})
        super().install()

    def kind(self, call):
        if call.path and call.path.startswith("repos/"):
            return "issue"
        return super().kind(call)

    def issue_calls(self):
        return self.apis({"path": "repos/*"})

    def mutation_vars(self, name):
        calls = self.apis({"mutation": name})
        self.assertEqual(len(calls), 1, self.sequence())
        self.assertEqual((calls[0].effective_method, calls[0].path), ("POST", "graphql"))
        return calls[0].variables

    def nothing_written(self):
        self.assertEqual(self.mutations(), [])


class AddTest(CardsBase):
    def test_add_without_column_adds_the_card_and_does_not_put_it_in_a_column(self):
        r = self.ok(self.on("add", "10"))
        self.assertEqual((r.stdout, r.stderr), ("10\tPVTI_new\t(none)\n", ""))
        self.assertEqual(self.sequence(), ["project", "items", "issue", "addProjectV2ItemById"])
        self.assertEqual(self.mutation_vars("addProjectV2ItemById"), {"projectId": "PVT_5", "contentId": "I_10"})
        self.assertEqual(self.apis({"mutation": "updateProjectV2ItemFieldValue"}), [])
        self.assertEqual(self.apis({"query": "field(name: $field)"}), [])  # the field is not even read

    def test_the_issue_is_read_with_rest_in_the_repository(self):
        self.ok(self.on("add", "10"))
        issue = self.issue_calls()
        self.assertEqual(len(issue), 1)
        self.assertEqual((issue[0].effective_method, issue[0].endpoint), ("GET", "repos/o/r/issues/10"))
        self.assertIn("node_id", issue[0].jq)
        self.assertIn("pull_request", issue[0].jq)

    def test_the_items_are_read_with_pagination_and_the_typed_number(self):
        self.ok(self.on("add", "10"))
        items = self.apis({"query": "items(first: 100"})
        self.assertEqual(len(items), 1)
        self.assertTrue(items[0].paginate)
        self.assertIn("$endCursor", items[0].query)
        self.assertIn("fieldValueByName(name: $field)", items[0].query)
        self.assertIn("... on Issue { number title state status { name } repository { nameWithOwner } }", items[0].query)
        self.assertEqual(items[0].variables, {"login": "o", "number": 5, "field": "Status"})

    def test_add_with_column_puts_the_new_card_in_it(self):
        r = self.ok(self.on("add", "10", "--column", "Doing"))
        self.assertEqual(r.stdout, "10\tPVTI_new\tDoing\n")
        self.assertEqual(self.sequence(), ["project", "field", "items", "issue", "addProjectV2ItemById",
                                           "updateProjectV2ItemFieldValue"])
        self.assertEqual(self.mutation_vars("addProjectV2ItemById"), {"projectId": "PVT_5", "contentId": "I_10"})
        self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue"),
                         {"projectId": "PVT_5", "itemId": "PVTI_new", "fieldId": "F_status", "optionId": "O_doing"})

    def test_the_column_is_compared_ignoring_case_and_prints_its_name(self):
        for value in ("doing", "DOING", "dOiNg"):
            with self.subTest(column=value):
                self.gh.clear_calls()
                self.assertEqual(self.ok(self.on("add", "10", "--column", value)).stdout, "10\tPVTI_new\tDoing\n")
                self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue")["optionId"], "O_doing")

    def test_the_equals_forms(self):
        r = self.ok(self.sh("add", "10", "--column=Done", "--project=5", "--owner=o", "--field=Status"))
        self.assertEqual(r.stdout, "10\tPVTI_new\tDone\n")

    def test_the_options_can_go_before_the_number(self):
        self.assertEqual(self.ok(self.sh("add", "--project", "5", "--column", "Todo", "10")).stdout,
                         "10\tPVTI_new\tTodo\n")

    def test_a_card_that_is_on_the_board_is_not_added_again(self):
        r = self.ok(self.on("add", "3"))
        self.assertEqual(r.stdout, "3\tPVTI_3\tDoing\n")  # its own column, with its own item id
        self.assertEqual(self.sequence(), ["project", "items"])
        self.assertEqual(self.issue_calls(), [])
        self.nothing_written()

    def test_a_card_on_the_board_without_a_column(self):
        self.assertEqual(self.ok(self.on("add", "4")).stdout, "4\tPVTI_4\t(none)\n")
        self.nothing_written()

    def test_a_card_on_the_board_and_the_column_it_is_in_makes_no_call_but_the_reads(self):
        r = self.ok(self.on("add", "3", "--column", "doing"))
        self.assertEqual(r.stdout, "3\tPVTI_3\tDoing\n")
        self.assertEqual(self.sequence(), ["project", "field", "items"])
        self.nothing_written()

    def test_a_card_on_the_board_is_moved_to_the_column_without_adding_it(self):
        r = self.ok(self.on("add", "3", "--column", "Done"))
        self.assertEqual(r.stdout, "3\tPVTI_3\tDone\n")
        self.assertEqual(self.sequence(), ["project", "field", "items", "updateProjectV2ItemFieldValue"])
        self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue"),
                         {"projectId": "PVT_5", "itemId": "PVTI_3", "fieldId": "F_status", "optionId": "O_done"})
        self.assertEqual(self.issue_calls(), [])

    def test_a_card_without_a_column_goes_to_the_column(self):
        self.assertEqual(self.ok(self.on("add", "4", "--column", "Todo")).stdout, "4\tPVTI_4\tTodo\n")
        self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue")["itemId"], "PVTI_4")

    def test_the_card_of_another_repository_with_the_same_number_does_not_count(self):
        # X_1 (other/repo #1) comes first on the board: the card of o/r is the one that is used
        self.assertEqual(self.ok(self.on("add", "1")).stdout, "1\tPVTI_1\tTodo\n")
        # #7 is on the board, but of other/repo: the issue #7 of o/r is added
        r = self.ok(self.on("add", "7"))
        self.assertEqual(r.stdout, "7\tPVTI_new\t(none)\n")
        self.assertEqual(self.mutation_vars("addProjectV2ItemById")["contentId"], "I_7")

    def test_the_name_of_the_repository_is_compared_ignoring_case(self):
        self.assertEqual(self.ok(self.on("add", "8")).stdout, "8\tPVTI_8\tDoing\n")  # nameWithOwner O/R
        self.nothing_written()

    def test_a_pull_request_or_a_draft_on_the_board_is_not_the_issue(self):
        # the items without the fields of an issue are not cards, so nothing matches them
        self.nodes = [other_node("PVTI_pr", "O_todo"), {"id": "PVTI_nocontent", "fieldValueByName": None}]
        self.assertEqual(self.ok(self.on("add", "10")).stdout, "10\tPVTI_new\t(none)\n")

    def test_the_card_on_a_later_page_is_found(self):
        self.page_size = 1
        self.assertEqual(self.ok(self.on("add", "8")).stdout, "8\tPVTI_8\tDoing\n")
        self.assertEqual(self.sequence(), ["project", "items"])

    def test_an_empty_board(self):
        self.nodes = []
        self.assertEqual(self.ok(self.on("add", "10", "--column", "Done")).stdout, "10\tPVTI_new\tDone\n")

    def test_json_output(self):
        r = self.ok(self.on("add", "10", "--column", "Doing", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), {"number": 10, "item_id": "PVTI_new", "column": "Doing"})
        self.assertEqual(list(r.json()), ["number", "item_id", "column"])

    def test_json_output_without_a_column_is_null(self):
        r = self.ok(self.on("add", "10", "--json"))
        self.assertEqual(r.json(), {"number": 10, "item_id": "PVTI_new", "column": None})
        one_line(self, r)
        self.assertEqual(self.ok(self.on("add", "4", "--json")).json(),
                         {"number": 4, "item_id": "PVTI_4", "column": None})

    def test_an_issue_that_does_not_exist_is_3_and_writes_nothing(self):
        r = self.err(self.on("add", "99"), 3, "issue not found: #99 in o/r")
        self.assertEqual(r.stdout, "")
        self.nothing_written()
        self.err(self.on("add", "99", "--column", "Done"), 3, "issue not found: #99")
        self.nothing_written()

    def test_a_pull_request_is_3_and_writes_nothing(self):
        self.err(self.on("add", "11"), 3, "#11 in o/r is a pull request, not an issue")
        self.err(self.on("add", "11", "--column", "Done"), 3, "pull request")
        self.nothing_written()

    def test_a_column_that_does_not_exist_is_3_before_any_item_or_issue_call(self):
        r = self.err(self.on("add", "10", "--column", "Nope"), 3,
                     "column not found: Nope (columns of 'Status': Todo, Doing, Done)")
        self.assertEqual(r.stdout, "")
        self.assertEqual(self.sequence(), ["project", "field"])
        self.assertEqual(self.issue_calls(), [])

    def test_the_column_is_compared_whole(self):
        for value in ("Do", "Doing ", "Doingx"):
            with self.subTest(column=value):
                self.err(self.on("add", "10", "--column", value), 3, "column not found")
        self.nothing_written()

    def test_a_field_that_does_not_exist_is_3(self):
        self.err(self.on("add", "10", "--column", "Done", "--field", "Nope"), 3, "field not found in project #5: Nope")
        self.nothing_written()

    def test_the_project_that_does_not_exist_is_3_before_the_issue(self):
        self.err(self.sh("add", "10", "--project", "99"), 3, "project not found: 99")
        self.assertEqual(self.issue_calls(), [])

    def test_if_putting_it_in_the_column_fails_after_adding_it_the_error_says_so(self):
        self.gh.respond_graphql_errors({"mutation": "updateProjectV2ItemFieldValue"}, "Boom", type="INTERNAL")
        r = self.sh("add", "10", "--column", "Done", "--project", "5")
        self.assertNotEqual(r.code, 0, r)
        self.assertEqual(r.stdout, "")
        self.assertIn("issue #10 was added to project #5, but putting it in column 'Done' failed", r.stderr)
        self.assertEqual(self.mutations(), ["addProjectV2ItemById", "updateProjectV2ItemFieldValue"])

    def test_if_putting_a_card_that_was_on_the_board_in_the_column_fails_it_is_a_plain_error(self):
        self.gh.respond_graphql_errors({"mutation": "updateProjectV2ItemFieldValue"}, "Boom", type="INTERNAL")
        r = self.sh("add", "3", "--column", "Done", "--project", "5")
        self.assertNotEqual(r.code, 0, r)
        self.assertNotIn("was added", r.stderr)

    def test_the_add_that_fails_is_not_followed_by_anything(self):
        self.gh.respond_graphql_errors({"mutation": "addProjectV2ItemById"}, "Boom", type="INTERNAL")
        r = self.sh("add", "10", "--column", "Done", "--project", "5")
        self.assertNotEqual(r.code, 0, r)
        self.assertEqual(self.mutations(), ["addProjectV2ItemById"])

    def test_the_add_that_returns_no_item_is_an_error(self):
        self.gh.respond({"mutation": "addProjectV2ItemById"}, stdout={"data": {"addProjectV2ItemById": {"item": None}}})
        r = self.err(self.on("add", "10", "--column", "Done"), 1, "GitHub did not return the card of issue #10")
        self.assertEqual(self.mutations(), ["addProjectV2ItemById"])
        self.assertEqual(r.stdout, "")

    def test_the_issue_without_node_id_is_an_error(self):
        self.issues[10] = {"number": 10}
        self.err(self.on("add", "10"), 1, "did not return the node id of issue #10")
        self.nothing_written()

    def test_usage_errors_make_no_call(self):
        for args, text in ((["add"], "missing argument"), (["add", "abc"], "invalid issue number: abc"),
                           (["add", "0"], "invalid issue number"), (["add", "05"], "invalid issue number"),
                           (["add", "12345678901"], "invalid issue number"), (["add", "1.5"], "invalid issue number"),
                           (["add", "#3"], "invalid issue number"), (["add", "٣"], "invalid issue number"),
                           (["add", "1", "2"], "unexpected argument"),
                           (["add", "1", "--bogus"], "unknown option: --bogus"),
                           (["add", "1", "--column", ""], "option --column requires a non-empty value"),
                                                      (["add", "1", "--column="], "requires a non-empty value")):
            with self.subTest(args=args):
                self.err(self.on(*args), 2, text)
        self.err(self.bare("add", "1", "--column"), 2, "option --column requires a value")
        self.assertEqual(self.gh.calls(), [])

    def test_the_project_is_required(self):
        self.err(self.sh("add", "10"), 2, "--project NUMBER|TITLE is required")
        self.err(self.sh("add", "10", "--column", "Done"), 2, "--project NUMBER|TITLE is required")
        self.assertEqual(self.gh.calls(), [])

    def test_a_repository_is_required(self):
        self.err(self.norepo("add", "10", "--project", "5", "--owner", "o"), 2, "needs a repository")
        self.assertEqual(self.apis(), [])


class MoveTest(CardsBase):
    def test_a_card_that_is_not_on_the_board_is_added_and_then_put_in_the_column(self):
        r = self.ok(self.on("move", "10", "--column", "Doing"))
        self.assertEqual((r.stdout, r.stderr), ("10\tPVTI_new\tDoing\n", ""))
        self.assertEqual(self.sequence(), ["project", "field", "items", "issue", "addProjectV2ItemById",
                                           "updateProjectV2ItemFieldValue"])
        self.assertEqual(self.mutations(), ["addProjectV2ItemById", "updateProjectV2ItemFieldValue"])
        self.assertEqual(self.mutation_vars("addProjectV2ItemById"), {"projectId": "PVT_5", "contentId": "I_10"})
        self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue"),
                         {"projectId": "PVT_5", "itemId": "PVTI_new", "fieldId": "F_status", "optionId": "O_doing"})

    def test_a_card_on_the_board_changes_column_without_a_rest_call_or_an_add(self):
        r = self.ok(self.on("move", "1", "--column", "Done"))
        self.assertEqual(r.stdout, "1\tPVTI_1\tDone\n")
        self.assertEqual(self.sequence(), ["project", "field", "items", "updateProjectV2ItemFieldValue"])
        self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue"),
                         {"projectId": "PVT_5", "itemId": "PVTI_1", "fieldId": "F_status", "optionId": "O_done"})
        self.assertEqual(self.issue_calls(), [])

    def test_a_card_that_is_already_in_the_column_writes_nothing(self):
        r = self.ok(self.on("move", "1", "--column", "Todo"))
        self.assertEqual((r.code, r.stdout, r.stderr), (0, "1\tPVTI_1\tTodo\n", ""))
        self.assertEqual(self.sequence(), ["project", "field", "items"])
        self.assertEqual(self.issue_calls(), [])
        self.nothing_written()
        self.assertEqual(self.ok(self.on("move", "1", "--column", "TODO", "--json")).json(),
                         {"number": 1, "item_id": "PVTI_1", "column": "Todo"})

    def test_a_card_without_a_column_goes_to_it(self):
        self.assertEqual(self.ok(self.on("move", "4", "--column", "Doing")).stdout, "4\tPVTI_4\tDoing\n")
        self.assertEqual(self.mutations(), ["updateProjectV2ItemFieldValue"])

    def test_a_card_in_a_column_that_is_not_in_the_field_goes_to_it(self):
        self.nodes = [card_node("PVTI_9", 9, "Stale", "OPEN", "O_gone")]
        self.issues[9] = {"node_id": "I_9"}
        self.assertEqual(self.ok(self.on("move", "9", "--column", "Todo")).stdout, "9\tPVTI_9\tTodo\n")
        self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue")["itemId"], "PVTI_9")

    def test_the_card_of_another_repository_is_not_moved(self):
        r = self.ok(self.on("move", "7", "--column", "Doing"))  # X_7 is of other/repo, and in Doing
        self.assertEqual(r.stdout, "7\tPVTI_new\tDoing\n")
        self.assertEqual(self.mutations(), ["addProjectV2ItemById", "updateProjectV2ItemFieldValue"])

    def test_a_column_that_does_not_exist_is_3_and_nothing_is_read_or_written(self):
        r = self.err(self.on("move", "10", "--column", "Nope"), 3,
                     "column not found: Nope (columns of 'Status': Todo, Doing, Done)")
        self.assertEqual(r.stdout, "")
        self.assertEqual(self.sequence(), ["project", "field"])
        self.nothing_written()
        self.err(self.on("move", "1", "--column", "Nope"), 3, "column not found: Nope")
        self.nothing_written()

    def test_an_issue_that_does_not_exist_is_3(self):
        self.err(self.on("move", "99", "--column", "Done"), 3, "issue not found: #99 in o/r")
        self.assertEqual(self.sequence(), ["project", "field", "items", "issue"])
        self.nothing_written()

    def test_a_pull_request_is_3(self):
        self.err(self.on("move", "11", "--column", "Done"), 3, "is a pull request, not an issue")
        self.nothing_written()

    def test_json_output(self):
        r = self.ok(self.on("move", "10", "--column", "Done", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), {"number": 10, "item_id": "PVTI_new", "column": "Done"})
        self.assertEqual(list(r.json()), ["number", "item_id", "column"])

    def test_the_column_is_required_and_not_empty(self):
        self.err(self.on("move", "10"), 2, "--column NAME is required")
        self.err(self.on("move", "10", "--column", ""), 2, "option --column requires a non-empty value")
        self.err(self.on("move", "10", "--column="), 2, "requires a non-empty value")
        self.assertEqual(self.gh.calls(), [])

    def test_the_other_usage_errors_make_no_call(self):
        for args, text in ((["move"], "missing argument"), (["move", "x", "--column", "Done"], "invalid issue number: x"),
                           (["move", "0", "--column", "Done"], "invalid issue number"),
                           (["move", "1", "2", "--column", "Done"], "unexpected argument"),
                           (["move", "1", "--column", "Done", "--bogus"], "unknown option: --bogus")):
            with self.subTest(args=args):
                self.err(self.on(*args), 2, text)
        self.err(self.sh("move", "1", "--column", "Done"), 2, "--project NUMBER|TITLE is required")
        self.assertEqual(self.gh.calls(), [])

    def test_the_project_by_title(self):
        self.ok(self.sh("move", "10", "--column", "Done", "--project", "Board"))
        self.assertEqual(self.sequence()[:2], ["projects", "field"])
        self.assertEqual(self.mutation_vars("updateProjectV2ItemFieldValue")["projectId"], "PVT_5")


class RemoveTest(CardsBase):
    def test_the_card_on_the_board_is_deleted_from_it(self):
        r = self.ok(self.on("remove", "3"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.sequence(), ["project", "items", "deleteProjectV2Item"])
        self.assertEqual(self.mutation_vars("deleteProjectV2Item"), {"projectId": "PVT_5", "itemId": "PVTI_3"})
        self.assertEqual(self.issue_calls(), [])

    def test_a_card_without_a_column(self):
        self.ok(self.on("remove", "4"))
        self.assertEqual(self.mutation_vars("deleteProjectV2Item")["itemId"], "PVTI_4")

    def test_json_output_of_a_card_that_was_on_the_board(self):
        r = self.ok(self.on("remove", "3", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), {"number": 3, "item_id": "PVTI_3", "removed": True})
        self.assertEqual(list(r.json()), ["number", "item_id", "removed"])

    def test_an_issue_that_is_not_on_the_board_is_not_an_error_and_writes_nothing(self):
        r = self.ok(self.on("remove", "10"))
        self.assertEqual((r.stdout, r.stderr), ("", ""))
        self.assertEqual(self.sequence(), ["project", "items", "issue"])
        self.assertEqual(self.issue_calls()[0].endpoint, "repos/o/r/issues/10")
        self.nothing_written()

    def test_json_output_of_an_issue_that_was_not_on_the_board(self):
        r = self.ok(self.on("remove", "10", "--json"))
        one_line(self, r)
        self.assertEqual(r.json(), {"number": 10, "item_id": None, "removed": False})
        self.nothing_written()

    def test_the_card_of_another_repository_is_not_removed(self):
        self.ok(self.on("remove", "7"))  # X_7 is of other/repo
        self.nothing_written()
        self.assertEqual(self.ok(self.on("remove", "1", "--json")).json()["item_id"], "PVTI_1")  # not X_1
        self.assertEqual(self.mutation_vars("deleteProjectV2Item")["itemId"], "PVTI_1")

    def test_an_issue_that_does_not_exist_is_3(self):
        r = self.err(self.on("remove", "99"), 3, "issue not found: #99 in o/r")
        self.assertEqual(r.stdout, "")
        self.err(self.on("remove", "99", "--json"), 3, "issue not found")
        self.nothing_written()

    def test_a_pull_request_is_3(self):
        self.err(self.on("remove", "11"), 3, "is a pull request, not an issue")
        self.nothing_written()

    def test_a_card_that_fails_to_be_deleted_is_an_error(self):
        self.gh.respond_graphql_errors({"mutation": "deleteProjectV2Item"}, "Boom", type="INTERNAL")
        r = self.sh("remove", "3", "--project", "5")
        self.assertNotEqual(r.code, 0, r)
        self.assertEqual(r.stdout, "")

    def test_the_project_that_does_not_exist_is_3(self):
        self.err(self.sh("remove", "3", "--project", "99"), 3, "project not found: 99")

    def test_usage_errors_make_no_call(self):
        for args, text in ((["remove"], "missing argument"), (["remove", "x"], "invalid issue number: x"),
                           (["remove", "0"], "invalid issue number"), (["remove", "1", "2"], "unexpected argument"),
                           (["remove", "1", "--bogus"], "unknown option: --bogus"),
                           (["remove", "1", "--column", "Done"], "unknown option: --column")):
            with self.subTest(args=args):
                self.err(self.on(*args), 2, text)
        self.err(self.sh("remove", "1"), 2, "--project NUMBER|TITLE is required")
        self.assertEqual(self.gh.calls(), [])


class ItemsTest(CardsBase):
    def test_text_output_lists_the_issues_of_the_repository_in_order(self):
        r = self.ok(self.on("items"))
        self.assertEqual((r.stdout, r.stderr), (items_text(DEFAULT_ITEMS), ""))
        self.assertEqual(self.sequence(), ["project", "field", "items"])

    def test_pull_requests_drafts_and_other_repositories_are_left_out(self):
        text = self.ok(self.on("items")).stdout
        for left_out in ("Elsewhere", "PVTI_pr", "PVTI_draft"):
            self.assertNotIn(left_out, text)
        self.assertEqual(len(text.splitlines()), 6)

    def test_the_items_are_read_in_pages_and_the_last_page_is_there(self):
        self.page_size = 5   # two pages
        r = self.ok(self.on("items"))
        self.assertEqual(r.stdout, items_text(DEFAULT_ITEMS))
        calls = self.apis({"query": "items(first: 100"})
        self.assertEqual(len(calls), 1)
        self.assertTrue(calls[0].paginate)
        self.assertEqual(calls[0].variables, {"login": "o", "number": 5, "field": "Status"})
        self.assertIn("pageInfo { hasNextPage endCursor }", calls[0].query)

    def test_every_page_size_gives_the_same(self):
        for size in (1, 2, 3, 4, 5, 10, 11):
            with self.subTest(page_size=size):
                self.installed = False
                self.gh.clear_rules()
                self.page_size = size
                self.assertEqual(self.ok(self.on("items")).stdout, items_text(DEFAULT_ITEMS))

    def test_a_card_on_the_second_page_with_a_page_of_one_card(self):
        self.page_size = 9
        self.assertIn("8\tUpper\tDoing\topen\n", self.ok(self.on("items")).stdout)

    def test_the_column_filter(self):
        for column, numbers in (("Todo", [1, 2]), ("Doing", [3, 8]), ("Done", [6]), ("doing", [3, 8]), ("DONE", [6])):
            with self.subTest(column=column):
                r = self.ok(self.on("items", "--column", column))
                self.assertEqual(r.stdout, items_text([row for row in DEFAULT_ITEMS if row[0] in numbers]))

    def test_the_column_filter_with_equals(self):
        self.assertEqual(self.ok(self.on("items", "--column=Done")).stdout, "6\tSixth\tDone\tclosed\n")

    def test_the_state_filter(self):
        for state, numbers in (("open", [1, 3, 4, 8]), ("closed", [2, 6]), ("all", [1, 2, 3, 4, 6, 8])):
            with self.subTest(state=state):
                r = self.ok(self.on("items", "--state", state))
                self.assertEqual(r.stdout, items_text([row for row in DEFAULT_ITEMS if row[0] in numbers]))
        self.assertEqual(self.ok(self.on("items", "--state=closed")).stdout.count("\n"), 2)

    def test_the_default_state_is_all(self):
        self.assertEqual(self.ok(self.on("items")).stdout, self.ok(self.on("items", "--state", "all")).stdout)

    def test_the_two_filters_together(self):
        self.assertEqual(self.ok(self.on("items", "--column", "Todo", "--state", "closed")).stdout,
                         "2\tSecond\tTodo\tclosed\n")
        self.assertEqual(self.ok(self.on("items", "--column", "Doing", "--state", "open")).stdout,
                         "3\tThird\tDoing\topen\n8\tUpper\tDoing\topen\n")
        self.assertEqual(self.ok(self.on("items", "--column", "Done", "--state", "open")).stdout, "")

    def test_the_state_is_the_state_of_the_issue_in_lower_case(self):
        for row in self.ok(self.on("items", "--json")).json():
            self.assertIn(row["state"], ("open", "closed"))

    def test_the_cards_without_a_column_show_none_in_text_and_null_in_json(self):
        self.assertIn("4\tFourth\t(none)\topen\n", self.ok(self.on("items")).stdout)
        self.assertEqual([r["column"] for r in self.ok(self.on("items", "--json")).json() if r["number"] == 4], [None])

    def test_json_output(self):
        r = self.ok(self.on("items", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual([list(row) for row in data],
                         [["number", "title", "state", "column", "issue_status", "item_id"]] * 6)
        self.assertEqual(data[0], {"number": 1, "title": "First", "state": "open", "column": "Todo",
                                   "issue_status": None, "item_id": "PVTI_1"})
        self.assertEqual(data[3], {"number": 4, "title": "Fourth", "state": "open", "column": None,
                                   "issue_status": None, "item_id": "PVTI_4"})
        self.assertEqual([(row["number"], row["item_id"]) for row in data], sorted(ITEM_IDS.items()))

    def test_json_with_filters(self):
        data = self.ok(self.on("items", "--column", "todo", "--state", "open", "--json")).json()
        self.assertEqual([row["number"] for row in data], [1])

    def test_json_without_cards_is_an_empty_array_and_text_is_empty(self):
        self.nodes = []
        r = self.ok(self.on("items", "--json"))
        self.assertEqual(r.stdout, "[]\n")
        self.assertEqual(self.ok(self.on("items")).stdout, "")
        self.nodes = [other_node("PVTI_pr", "O_todo")]
        self.installed = False
        self.gh.clear_rules()
        self.assertEqual(self.ok(self.on("items", "--json")).stdout, "[]\n")

    def test_a_filter_without_matches_is_empty_and_not_an_error(self):
        self.assertEqual(self.ok(self.on("items", "--column", "Done", "--state", "open")).stdout, "")
        self.assertEqual(self.ok(self.on("items", "--column", "Done", "--state", "open", "--json")).stdout, "[]\n")

    def test_titles_with_special_characters(self):
        self.nodes = [card_node("PVTI_1", 1, 'He said "hi" \\ ñ\tand\nthen', "OPEN", "O_todo")]
        data = self.ok(self.on("items", "--json")).json()
        self.assertEqual(data[0]["title"], 'He said "hi" \\ ñ and then')  # tabs and line breaks become spaces
        text = self.ok(self.on("items")).stdout
        self.assertEqual(text, '1\tHe said "hi" \\ ñ and then\tTodo\topen\n')

    def test_a_title_with_an_unusual_but_valid_text(self):
        self.nodes = [card_node("PVTI_1", 1, "", "OPEN", "O_todo"), card_node("PVTI_2", 2, "  spaces  ", "OPEN")]
        data = self.ok(self.on("items", "--json")).json()
        self.assertEqual([row["title"] for row in data], ["", "  spaces  "])

    def test_a_column_that_does_not_exist_is_3(self):
        r = self.err(self.on("items", "--column", "Nope"), 3,
                     "column not found: Nope (columns of 'Status': Todo, Doing, Done)")
        self.assertEqual(r.stdout, "")
        self.assertEqual(self.sequence(), ["project", "field"])

    def test_the_field_option(self):
        self.field_name = "Estado"
        self.options = [opt("O_todo", "Pendiente"), opt("O_done", "Hecho")]
        r = self.ok(self.on("items", "--field", "Estado", "--column", "pendiente"))
        self.assertEqual(r.stdout.count("\n"), 2)
        self.assertEqual(self.apis({"query": "items(first: 100"})[0].variables["field"], "Estado")

    def test_usage_errors_make_no_call(self):
        for args, text in ((["items", "--state", "bogus"], "invalid state: bogus (use open, closed or all)"),
                           (["items", "--state", "OPEN"], "invalid state: OPEN"),
                           (["items", "--state", ""], "invalid state"),
                           (["items", "--column", ""], "option --column requires a non-empty value"),
                           (["items", "--bogus"], "unknown option: --bogus"),
                           (["items", "3"], "unexpected argument: 3")):
            with self.subTest(args=args):
                self.err(self.on(*args), 2, text)
        self.err(self.sh("items"), 2, "--project NUMBER|TITLE is required")
        self.assertEqual(self.gh.calls(), [])

    def test_a_repository_is_required(self):
        self.err(self.norepo("items", "--project", "5", "--owner", "o"), 2, "needs a repository")
        self.assertEqual(self.apis(), [])

    def test_the_project_that_does_not_exist_is_3(self):
        self.err(self.sh("items", "--project", "99"), 3, "project not found: 99")


class ItemsIssueStatusTest(CardsBase):
    """`issue_status` in `items`, and the second reading without it when the field fails."""

    NO_FIELD = "Field 'status' doesn't exist on type 'Issue'"

    def fail_with_status(self, message, errors=None, stderr=None, **kwargs):
        """The reading of the items that asks for the issue status fails like this."""
        body = {"errors": errors if errors is not None else [{"message": message}]}
        self.gh.respond({"query": "status { name }"}, stdout=body,
                        stderr=stderr if stderr is not None else "gh: " + message, exit=1, **kwargs)

    def readings(self):
        """For each reading of the items, whether it asked for the issue status."""
        return ["status { name }" in c.query for c in self.apis({"query": "items(first: 100"})]

    def test_the_query_asks_for_the_status_of_the_issues(self):
        self.ok(self.on("items"))
        query = self.apis({"query": "items(first: 100"})[0].query
        self.assertIn("content { ... on Issue { number title state status { name } "
                      "repository { nameWithOwner } } }", query)

    def test_json_gives_the_issue_status_of_each_card_or_null(self):
        self.nodes = [card_node("PVTI_1", 1, "First", "OPEN", "O_todo", status="In progress"),
                      card_node("PVTI_2", 2, "Second", "OPEN", status='Ready "now"'),   # without a column
                      card_node("PVTI_3", 3, "", "OPEN", "O_done"),                     # nor title nor status
                      card_node("PVTI_4", 4, "Fourth", "OPEN", status=None)]
        data = self.ok(self.on("items", "--json")).json()
        self.assertEqual([(r["number"], r["title"], r["column"], r["issue_status"]) for r in data],
                         [(1, "First", "Todo", "In progress"), (2, "Second", None, 'Ready "now"'),
                          (3, "", "Done", None), (4, "Fourth", None, None)])
        self.assertEqual(self.readings(), [True])

    def test_an_answer_without_the_field_gives_null(self):
        for node in self.nodes:
            node["content"].pop("status", None)
        data = self.ok(self.on("items", "--json")).json()
        self.assertEqual([r["issue_status"] for r in data], [None] * 6)

    def test_the_text_output_does_not_change(self):
        self.nodes = [card_node("PVTI_1", 1, "First", "OPEN", "O_todo", status="In progress")]
        self.assertEqual(self.ok(self.on("items")).stdout, "1\tFirst\tTodo\topen\n")

    def test_a_schema_without_the_field_reads_again_without_it(self):
        self.fail_with_status(self.NO_FIELD)
        r = self.ok(self.on("items", "--json"))
        self.assertEqual(r.stderr, "")
        self.assertEqual([(row["number"], row["issue_status"]) for row in r.json()],
                         [(row[0], None) for row in DEFAULT_ITEMS])
        self.assertEqual(self.readings(), [True, False])
        first, second = self.apis({"query": "items(first: 100"})
        self.assertEqual(second.query, first.query.replace("status { name } ", ""))
        self.assertEqual((second.paginate, second.variables), (True, first.variables))

    def test_an_error_whose_path_is_the_field_reads_again_without_it(self):
        for path in (["repositoryOwner", "projectV2", "items", "nodes", 0, "content", "status"],
                     ["query", "repositoryOwner", "projectV2", "items", "nodes", "content", "... on Issue", "status"],
                     ["repositoryOwner", "projectV2", "items", "nodes", 0, "content", "status", "name"]):
            with self.subTest(path=path):
                self.installed = False
                self.gh.clear_rules()
                self.gh.clear_calls()
                message = "Something went wrong while executing your query"
                self.fail_with_status(message, errors=[{"path": path, "message": message}])
                self.assertEqual(self.ok(self.on("items")).stdout, items_text(DEFAULT_ITEMS))
                self.assertEqual(self.readings(), [True, False])

    def test_the_other_card_commands_read_again_too(self):
        self.fail_with_status(self.NO_FIELD)
        for args in (["view"], ["move", "1", "--column", "Done"], ["add", "3"], ["remove", "3"]):
            with self.subTest(args=args):
                self.gh.clear_calls()
                self.ok(self.on(*args))
                self.assertEqual(self.readings(), [True, False])

    def test_other_errors_are_not_retried(self):
        rate = "API rate limit exceeded"
        items_path = ["repositoryOwner", "projectV2", "items"]
        cases = (("rate limit", rate, None, None, 6),
                 ("rate limit and the field", self.NO_FIELD, [{"message": self.NO_FIELD}, {"message": rate}],
                  "gh: %s\ngh: %s" % (self.NO_FIELD, rate), 6),
                 ("authentication", "Bad credentials", None, "gh: Bad credentials (HTTP 401)", 4),
                 ("scopes", "Your token has not been granted the required scopes: the 'status' field",
                  None, None, 4),
                 ("network", "", [], "error connecting to api.github.com", 1),
                 ("server", "Server Error", None, "gh: Server Error (HTTP 502)", 1),
                 ("another field", "Field 'title' doesn't exist on type 'Issue'", None, None, 1),
                 ("another type", "Field 'status' doesn't exist on type 'Repository'", None, None, 1),
                 ("another path", "Something went wrong",
                  [{"path": items_path, "message": "Something went wrong"}], None, 1))
        for name, message, errors, stderr, code in cases:
            with self.subTest(name):
                self.installed = False
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.fail_with_status(message, errors=errors, stderr=stderr)
                r = self.on("items")
                self.assertEqual((r.code, r.stdout), (code, ""), r)
                self.assertIn("github-kanban.sh: error: ", r.stderr)
                self.assertEqual(self.readings(), [True])

    def test_an_error_of_the_second_reading_is_reported(self):
        self.fail_with_status(self.NO_FIELD)
        self.gh.respond_http_error({"query": "items(first: 100"}, 502, "Server Error")
        self.err(self.on("items"), 1, "Server Error (HTTP 502)")
        self.assertEqual(self.readings(), [True, False])


class ViewCardsTest(CardsBase):
    HEADER = ("#5 Board\nURL: https://github.com/users/o/projects/5\nState: open\nColumns (Status):\n")

    def test_text_output_with_the_cards_of_each_column_and_the_ones_without(self):
        r = self.ok(self.on("view"))
        self.assertEqual(r.stdout, self.HEADER +
                         "  Todo (GRAY)\n    #1 (open) First\n    #2 (closed) Second\n"
                         "  Doing (BLUE)\n    #3 (open) Third\n    #8 (open) Upper\n"
                         "  Done (GREEN)\n    #6 (closed) Sixth\n"
                         "  (none)\n    #4 (open) Fourth\n")
        self.assertEqual(r.stderr, "")
        self.assertEqual(self.sequence(), ["project", "field", "items"])

    def test_no_none_group_if_every_card_has_a_column(self):
        self.nodes = [n for n in self.nodes if n["id"] != "PVTI_4"]
        text = self.ok(self.on("view")).stdout
        self.assertNotIn("(none)", text)
        self.assertTrue(text.endswith("  Done (GREEN)\n    #6 (closed) Sixth\n"), text)

    def test_json_with_cards_and_the_ones_without_a_column(self):
        r = self.ok(self.on("view", "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), VIEW_FIELDS)
        self.assertEqual(data["columns"], [
            {"name": "Todo", "color": "GRAY", "items": [{"number": 1, "title": "First", "state": "open"},
                                                        {"number": 2, "title": "Second", "state": "closed"}]},
            {"name": "Doing", "color": "BLUE", "items": [{"number": 3, "title": "Third", "state": "open"},
                                                         {"number": 8, "title": "Upper", "state": "open"}]},
            {"name": "Done", "color": "GREEN", "items": [{"number": 6, "title": "Sixth", "state": "closed"}]},
            {"name": None, "color": None, "items": [{"number": 4, "title": "Fourth", "state": "open"}]},
        ])
        self.assertEqual([list(c) for c in data["columns"]], [["name", "color", "items"]] * 4)
        self.assertEqual([list(i) for c in data["columns"] for i in c["items"]], [["number", "title", "state"]] * 6)

    def test_json_without_cards_without_a_column_has_no_null_entry(self):
        self.nodes = [n for n in self.nodes if n["id"] != "PVTI_4"]
        names = [c["name"] for c in self.ok(self.on("view", "--json")).json()["columns"]]
        self.assertEqual(names, ["Todo", "Doing", "Done"])

    def test_the_columns_without_cards_have_an_empty_list(self):
        self.nodes = [card_node("PVTI_1", 1, "First", "OPEN", "O_todo")]
        columns = self.ok(self.on("view", "--json")).json()["columns"]
        self.assertEqual([len(c["items"]) for c in columns], [1, 0, 0])
        text = self.ok(self.on("view")).stdout
        self.assertEqual(text, self.HEADER + "  Todo (GRAY)\n    #1 (open) First\n  Doing (BLUE)\n  Done (GREEN)\n")

    def test_a_card_in_a_column_that_is_not_in_the_field_goes_with_the_ones_without(self):
        self.nodes = [card_node("PVTI_9", 9, "Stale", "OPEN", "O_gone")]
        self.assertTrue(self.ok(self.on("view")).stdout.endswith("  Done (GREEN)\n  (none)\n    #9 (open) Stale\n"))
        data = self.ok(self.on("view", "--json")).json()
        self.assertEqual(data["columns"][-1], {"name": None, "color": None,
                                               "items": [{"number": 9, "title": "Stale", "state": "open"}]})

    def test_the_cards_are_the_ones_of_the_repository_only(self):
        text = self.ok(self.on("view")).stdout
        self.assertNotIn("Elsewhere", text)
        self.assertEqual(text.count("    #"), 6)

    def test_cards_on_every_page(self):
        for size in (1, 4, 20):
            with self.subTest(page_size=size):
                self.installed = False
                self.gh.clear_rules()
                self.page_size = size
                self.assertEqual(self.ok(self.on("view")).stdout.count("    #"), 6)

    def test_names_and_titles_with_special_characters(self):
        self.options = [opt("O_todo", 'A "b" \\ ñ', "RED")]
        self.nodes = [card_node("PVTI_1", 1, 'Title "x" \\ ñ', "OPEN", "O_todo")]
        data = self.ok(self.on("view", "--json")).json()
        self.assertEqual(data["columns"], [{"name": 'A "b" \\ ñ', "color": "RED",
                                            "items": [{"number": 1, "title": 'Title "x" \\ ñ', "state": "open"}]}])

    def test_the_token_reaches_the_reading_of_the_cards(self):
        self._ensure_installed()
        self.ok(self.gh.run([KANBAN_SH, "view", "--project", "5", "--repo", "o/r", "--token", SECRET]))
        for call in self.apis():
            self.assertEqual(call.token, SECRET)

    def test_view_without_a_repository_shows_the_issues_of_any_repository(self):
        # without a repository there is no filter by repository
        r = self.ok(self.norepo("view", "--project", "5", "--owner", "o"))
        self.assertEqual(r.stdout.count("    #"), 8)  # 6 of o/r + the 2 of other/repo


class CardsTokenAndJsonTest(CardsBase):
    """The token reaches gh as GH_TOKEN and is never printed; JSON is on one line; help makes no call."""

    COMMANDS = (
        ["add", "10"],
        ["add", "10", "--column", "Doing"],
        ["add", "3", "--column", "Done"],
        ["move", "10", "--column", "Doing"],
        ["move", "1", "--column", "Done"],
        ["remove", "3"],
        ["remove", "10"],
        ["items"],
        ["items", "--column", "Todo", "--state", "open"],
        ["view"],
    )

    def run_with(self, args, token, **kwargs):
        self._ensure_installed()
        return self.gh.run([KANBAN_SH, *args, "--project", "5", "--repo", "o/r", "--token", token], **kwargs)

    def test_the_token_reaches_every_gh_call_as_gh_token(self):
        for args in self.COMMANDS:
            with self.subTest(args=args):
                self.gh.clear_calls()
                r = self.ok(self.run_with(args, SECRET))
                self.assertNotIn(SECRET, r.stdout + r.stderr)
                calls = self.apis()
                self.assertTrue(calls)
                for call in calls:
                    self.assertEqual((call.has_token, call.token), (True, SECRET), call)
                    self.assertNotIn(SECRET, " ".join(call.argv))
                    self.assertNotIn(SECRET, call.stdin or "")
                self.assertEqual(self.gh.calls(kind="auth_token"), [])

    def test_the_token_is_redacted_in_errors(self):
        leak = "Bad credentials %s" % SECRET
        for args in self.COMMANDS:
            with self.subTest(args=args):
                self.gh.clear_rules()
                self.gh.respond_http_error({}, 401, leak)
                self.installed = True
                r = self.run_with(args, SECRET)
                self.assertEqual(r.code, 4, r)
                self.assertNotIn(SECRET, r.stdout + r.stderr)
                self.assertIn("***", r.stderr)

    def test_the_token_is_not_in_usage_errors_or_errors_of_not_found(self):
        for args in (["add", "x"], ["move", "1"], ["items", "--state", "bogus"], ["remove"], ["add", "99"],
                     ["move", "1", "--column", "Nope"], ["add", "11"]):
            with self.subTest(args=args):
                r = self.run_with(args, SECRET)
                self.assertIn(r.code, (2, 3), r)
                self.assertNotIn(SECRET, r.stdout + r.stderr)

    def test_json_is_always_on_one_line(self):
        for args in self.COMMANDS:
            with self.subTest(args=args):
                r = self.ok(self.sh(*args, "--project", "5", "--json"))
                one_line(self, r)
                json.loads(r.stdout)

    def test_text_output_has_no_json(self):
        for args in self.COMMANDS:
            with self.subTest(args=args):
                r = self.ok(self.sh(*args, "--project", "5"))
                self.assertNotIn(r.stdout[:1], ("[", "{"), r.stdout)
                if args[0] == "remove":
                    self.assertEqual(r.stdout, "")

    def test_json_of_each_command_has_the_documented_shape(self):
        keys = {"add": ["number", "item_id", "column"], "move": ["number", "item_id", "column"],
                "remove": ["number", "item_id", "removed"]}
        for args in self.COMMANDS:
            if args[0] in keys:
                with self.subTest(args=args):
                    self.assertEqual(list(self.ok(self.sh(*args, "--project", "5", "--json")).json()), keys[args[0]])
        self.assertEqual([list(r) for r in self.ok(self.on("items", "--json")).json()],
                         [["number", "title", "state", "column", "issue_status", "item_id"]] * 6)

    def test_the_text_output_of_add_and_move_has_three_tab_separated_fields(self):
        for args in (["add", "10"], ["add", "10", "--column", "Done"], ["move", "10", "--column", "Done"],
                     ["move", "1", "--column", "Done"], ["add", "4"]):
            with self.subTest(args=args):
                line = self.ok(self.on(*args)).stdout
                self.assertTrue(line.endswith("\n"))
                self.assertEqual(len(line.rstrip("\n").split("\t")), 3, line)

    def test_help_of_the_card_commands_exits_0_and_makes_no_call(self):
        self.gh.set_version(None)
        for topic in ("add", "move", "remove", "items"):
            for form in ([topic, "--help"], [topic, "-h"], ["help", topic], [topic, "1", "--column", "x", "--help"]):
                with self.subTest(form=form):
                    r = self.bare(*form)
                    self.assertEqual(r.code, 0, r)
                    self.assertEqual(r.stderr, "")
                    self.assertTrue(r.stdout.startswith("Usage: github-kanban.sh %s " % topic), r.stdout)
                    self.assertIn("Global options", r.stdout)
        self.assertEqual(self.gh.calls(), [])

    def test_the_help_of_the_card_commands_mentions_their_options(self):
        self.assertIn("--column", self.bare("add", "--help").stdout)
        self.assertIn("--column", self.bare("move", "--help").stdout)
        self.assertIn("--state", self.bare("items", "--help").stdout)
        self.assertIn("item_id", self.bare("remove", "--help").stdout)
        for sub in ("add", "move", "remove", "items"):
            self.assertIn(sub, self.bare("--help").stdout)

    def test_the_help_does_not_print_the_token(self):
        for topic in ("add", "move", "remove", "items"):
            r = self.bare(topic, "--token", SECRET, "--help")
            self.assertEqual(r.code, 0, r)
            self.assertNotIn(SECRET, r.stdout + r.stderr)


# ---------------------------------------------------------------------------
# ensure
# ---------------------------------------------------------------------------

# The query of the cards that `ensure` needs: the archived ones too.
USAGE_QUERY = ["items(first: 100", "archivedStates: [ARCHIVED, NOT_ARCHIVED]"]
# `--column` of the columns of the account as it is, without colors.
SAME = ["--column", "Todo", "--column", "Doing", "--column", "Done"]
BOARD_VIEW = {"name": "Kanban", "layout": "BOARD_LAYOUT"}
TABLE_VIEW = {"name": "View 1", "layout": "TABLE_LAYOUT"}


def card(option=None, type_="ISSUE", archived=False):
    """A card as `ensure` reads it."""
    return {"type": type_, "isArchived": archived,
            "fieldValueByName": {"optionId": option} if option else None}


class EnsureBase(KanbanBase):
    """The account of `KanbanBase` as `ensure` sees it: by default the project #5 `Board` is already
    as `ensure --title Board --column Todo --column Doing --column Done` leaves it (linked, with the
    board view). `cards` are the items of the project, archived ones included."""

    def setUp(self):
        super().setUp()
        self.linked = ["R_1"]
        self.views = [TABLE_VIEW, BOARD_VIEW]
        self.cards = [card("O_todo"), card("O_todo"), card("O_doing"), card()]
        self.total = None                    # the totalCount GitHub says (None: the real one)
        self.page_size = 2

    def install(self):
        total = len(self.cards) if self.total is None else self.total
        self.gh.respond({"query": USAGE_QUERY}, pages=[{"data": {"repositoryOwner": {"projectV2": {"items": {
            "totalCount": total, "pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": page}}}}}
            for page in chunks(self.cards, self.page_size)])
        self.gh.respond({"query": "views(first: 100", "variables": {"projectId": self.project["id"]}},
                        pages=[{"data": {"node": {"views": {
                            "pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": page}}}}
                            for page in chunks(self.views, 1)])
        super().install()

    def ensure(self, *args, title="Board", **kwargs):
        return self.sh("ensure", "--title", title, *args, **kwargs)


class EnsureSameTest(EnsureBase):
    def test_nothing_is_written(self):
        r = self.ok(self.ensure(*SAME))
        self.assertEqual((r.stdout, r.stderr), ("5\n", ""))
        self.assertEqual(self.sequence(), ["owner+repo", "projects", "field", "linked", "views"])
        self.assertEqual(self.mutations(), [])

    def test_the_colors_it_already_has_and_another_case_write_nothing(self):
        self.views = [{"name": "KANBAN", "layout": "BOARD_LAYOUT"}]
        self.ok(self.ensure("--column", "todo:gray", "--column", "DOING:Blue", "--column", "Done:GREEN"))
        self.assertEqual(self.mutations(), [])

    def test_json_output(self):
        r = self.ok(self.ensure(*SAME, "--json"))
        one_line(self, r)
        data = r.json()
        self.assertEqual(list(data), ["number", "id", "title", "url", "columns"])
        self.assertEqual(data, {
            "number": 5, "id": "PVT_5", "title": "Board", "url": "https://github.com/users/o/projects/5",
            "columns": [{"name": "Todo", "id": "O_todo", "color": "GRAY", "count": 2},
                        {"name": "Doing", "id": "O_doing", "color": "BLUE", "count": 1},
                        {"name": "Done", "id": "O_done", "color": "GREEN", "count": 0}]})
        self.assertEqual(self.mutations(), [])

    def test_the_counts_leave_out_the_archived_cards(self):
        self.cards = [card("O_todo"), card("O_todo", archived=True), card("O_done", "PULL_REQUEST"),
                      card("O_done", "DRAFT_ISSUE"), card("O_doing", archived=True)]
        data = self.ok(self.ensure(*SAME, "--json")).json()
        self.assertEqual([c["count"] for c in data["columns"]], [1, 0, 2])

    def test_the_title_ignores_case_and_keeps_the_one_of_github(self):
        r = self.ok(self.ensure(*SAME, "--json", title="bOARD"))
        self.assertEqual((r.json()["number"], r.json()["title"]), (5, "Board"))
        self.assertEqual(self.mutations(), [])

    def test_the_title_is_not_a_pattern_nor_a_part(self):
        self.projects = [project(5, "Board"), project(31, "*")]
        self.project = self.projects[1]
        self.assertEqual(self.ok(self.ensure(*SAME, title="*")).stdout, "31\n")
        self.assertEqual(self.mutations(), [])

    def test_field_option(self):
        self.field_name = "Estado"
        self.ok(self.ensure(*SAME, "--field", "Estado", "--json"))
        self.assertEqual({c.variables["field"] for c in self.apis() if "field" in c.variables}, {"Estado"})

    def test_the_token_reaches_gh_and_is_not_printed(self):
        r = self.ok(self.ensure(*SAME, "--json"))
        self.assertEqual({c.token for c in self.apis()}, {TOK})
        self.assertNotIn(TOK, r.stdout + r.stderr)

    def test_a_second_run_after_a_change_writes_nothing(self):
        wanted = ["--column", "Todo", "--column", "Review:RED", "--column", "Doing", "--column", "Done"]
        after = [opt("O_todo", "Todo"), opt("O_new", "Review", "RED"), opt("O_doing", "Doing", "BLUE", "In progress"),
                 opt("O_done", "Done", "GREEN")]
        self.will_write(*after)
        self.ok(self.ensure(*wanted))
        self.assertEqual(self.mutations(), ["updateProjectV2Field"])
        self.gh.clear_rules()
        self.gh.clear_calls()
        self.options, self.installed = after, False
        self.ok(self.ensure(*wanted))
        self.assertEqual(self.mutations(), [])


class EnsureCreateTest(EnsureBase):
    def setUp(self):
        super().setUp()
        self.project = project(11, "New board", id_="PVT_new")
        self.projects = [project(5, "Board")]
        # a new project comes with Todo, In Progress and Done
        self.options = [opt("N_1", "Todo", "GREEN", "Not started"), opt("N_2", "In Progress", "YELLOW"),
                        opt("N_3", "Done", "PURPLE")]
        self.cards = []

    def test_creates_links_sets_the_columns_and_the_view(self):
        self.will_write(opt("N_1", "Todo", "GREEN", "Not started"), opt("W_1", "Review", "RED"),
                        opt("N_3", "Done", "PURPLE"))
        r = self.ok(self.ensure("--column", "Todo", "--column", "Review:red", "--column", "Done", title="New board"))
        self.assertEqual((r.stdout, r.stderr), ("11\n", ""))
        self.assertEqual(self.sequence(), ["owner+repo", "projects", "createProjectV2", "field", "items",
                                           "linkProjectV2ToRepository", "updateProjectV2Field",
                                           "createProjectV2View"])
        self.assertEqual(self.apis({"mutation": "createProjectV2"})[0].variables,
                         {"ownerId": "U_1", "title": "New board"})
        self.assertEqual(self.apis({"mutation": "linkProjectV2ToRepository"})[0].variables,
                         {"projectId": "PVT_new", "repositoryId": "R_1"})
        # Todo and Done keep their id, color and description; In Progress had no cards
        self.assertEqual(self.sent(), [sent_opt("Todo", "GREEN", "Not started", "N_1"), sent_opt("Review", "RED"),
                                       sent_opt("Done", "PURPLE", "", "N_3")])
        view = self.apis({"mutation": "createProjectV2View"})[0]
        self.assertEqual(view.variables, {"projectId": "PVT_new", "name": "Kanban"})
        self.assertIn("BOARD_LAYOUT", view.query)

    def test_json_of_a_new_project_with_the_ids_of_the_new_columns(self):
        self.will_write(opt("W_1", "A"), opt("W_2", "B", "PINK"))
        r = self.ok(self.ensure("--column", "A", "--column", "B:PINK", "--view", "Board view", "--json",
                                title="New board"))
        self.assertEqual(r.json()["columns"], [{"name": "A", "id": "W_1", "color": "GRAY", "count": 0},
                                               {"name": "B", "id": "W_2", "color": "PINK", "count": 0}])
        self.assertEqual(self.apis({"mutation": "createProjectV2View"})[0].variables["name"], "Board view")

    def test_a_failure_after_the_creation_says_the_project_exists(self):
        cases = (
            ({"mutation": "linkProjectV2ToRepository"}, "link to the repository"),
            ({"query": USAGE_QUERY}, "read the cards"),
            ({"mutation": "updateProjectV2Field"}, "set the columns"),
            ({"mutation": "createProjectV2View"}, "create the Kanban view"),
        )
        for match, step in cases:
            with self.subTest(step=step):
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.gh.respond_http_error(match, 502, "Bad Gateway")
                self.installed = False
                r = self.err(self.ensure("--column", "A", title="New board"), 1, "project #11 ")
                self.assertIn("was created, but the step '%s' failed" % step, r.stderr)
                self.assertNotIn("deleteProjectV2", self.mutations())

    def test_a_missing_field_in_a_new_project_is_3(self):
        r = self.err(self.ensure("--column", "A", "--field", "Nope", title="New board"), 3, "project #11 ")
        self.assertIn("the step 'read the Nope field' failed", r.stderr)
        self.assertEqual(self.mutations(), ["createProjectV2"])


class EnsureColumnsTest(EnsureBase):
    def test_new_columns_with_their_colors(self):
        self.will_write(*default_options())
        self.ok(self.ensure("--column", "Backlog:yellow", "--column", "Todo", "--column", "Review",
                            "--column", "Doing", "--column", "Done", "--column", "Phase: two:RED"))
        self.assertEqual(self.sent(), [sent_opt("Backlog", "YELLOW"), self.kept("Todo"), sent_opt("Review"),
                                       self.kept("Doing"), self.kept("Done"), sent_opt("Phase: two", "RED")])
        self.assertEqual(self.mutations(), ["updateProjectV2Field"])

    def test_the_color_of_an_existing_column_changes_only_if_asked(self):
        self.ok(self.ensure("--column", "Todo:ORANGE", "--column", "doing", "--column", "Done"))
        self.assertEqual(self.sent(), [self.kept("Todo", color="ORANGE"), self.kept("Doing"), self.kept("Done")])

    def test_the_order_asked_for(self):
        self.ok(self.ensure("--column", "Done", "--column", "Todo", "--column", "Doing"))
        self.assertEqual(self.sent(), [self.kept("Done"), self.kept("Todo"), self.kept("Doing")])
        self.assertEqual(self.apis({"query": USAGE_QUERY}), [])  # nothing to delete: the cards are not read

    def test_a_surplus_column_without_cards_is_deleted(self):
        self.ok(self.ensure("--column", "Todo", "--column", "Doing"))
        self.assertEqual(self.sent(), [self.kept("Todo"), self.kept("Doing")])
        self.assertTrue(self.apis({"query": USAGE_QUERY})[0].paginate)

    def test_a_surplus_column_with_cards_goes_to_the_end(self):
        self.ok(self.ensure("--column", "Done", "--column", "New"))
        # Todo and Doing have cards: they stay, after the ones asked for, in the order they had
        self.assertEqual(self.sent(), [self.kept("Done"), sent_opt("New"), self.kept("Todo"), self.kept("Doing")])

    def test_a_surplus_column_with_cards_already_at_the_end_writes_nothing(self):
        self.cards = [card("O_done")]
        self.ok(self.ensure("--column", "Todo", "--column", "Doing"))
        self.assertEqual(self.mutations(), [])

    def test_any_card_keeps_its_column(self):
        for name, one in (("archived", card("O_done", archived=True)), ("pull request", card("O_done", "PULL_REQUEST")),
                          ("draft", card("O_done", "DRAFT_ISSUE"))):
            with self.subTest(card=name):
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.installed = False
                # in the last page
                self.cards = [card("O_todo"), card("O_doing"), card(), card(), one]
                self.ok(self.ensure("--column", "Todo", "--column", "Doing"))
                self.assertEqual(self.mutations(), [])

    def test_no_column_is_deleted_if_the_cards_cannot_all_be_seen(self):
        hidden = (
            ("redacted", [card(type_="REDACTED")], None),
            ("null item", [None], None),
            ("fewer items than the total", [card("O_todo")], 2),
            ("more items than the total", [card("O_todo")], 0),
        )
        for name, cards, total in hidden:
            with self.subTest(case=name):
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.installed = False
                self.cards, self.total = cards, total
                # Todo and Doing look empty, but they are kept
                self.ok(self.ensure("--column", "Done"))
                self.assertEqual(self.sent(), [self.kept("Done"), self.kept("Todo"), self.kept("Doing")])

    def test_no_column_is_deleted_if_the_cards_cannot_be_read(self):
        self.gh.respond_graphql_errors({"query": USAGE_QUERY}, "Something went wrong", type="INTERNAL")
        self.err(self.ensure("--column", "Todo"), 1, "Something went wrong")
        self.assertEqual(self.mutations(), [])

    def test_no_items_at_all_in_the_answer_deletes_nothing(self):
        self.gh.respond({"query": USAGE_QUERY}, stdout={"data": {"repositoryOwner": {"projectV2": None}}})
        self.ok(self.ensure("--column", "Todo"))
        self.assertEqual(self.mutations(), [])


class EnsureLinkAndViewTest(EnsureBase):
    def test_links_the_project_that_is_not_linked(self):
        self.linked = ["R_other"]
        self.ok(self.ensure(*SAME))
        self.assertEqual(self.mutations(), ["linkProjectV2ToRepository"])

    def test_creates_the_view_if_there_is_none(self):
        self.views = [TABLE_VIEW]
        self.ok(self.ensure(*SAME))
        self.assertEqual(self.mutations(), ["createProjectV2View"])
        self.assertEqual(self.apis({"mutation": "createProjectV2View"})[0].variables,
                         {"projectId": "PVT_5", "name": "Kanban"})

    def test_a_table_view_with_the_name_is_not_enough(self):
        self.views = [{"name": "Kanban", "layout": "TABLE_LAYOUT"}]
        self.ok(self.ensure(*SAME))
        self.assertEqual(self.mutations(), ["createProjectV2View"])

    def test_view_option(self):
        self.ok(self.ensure(*SAME, "--view", "Sprint"))
        self.assertEqual(self.apis({"mutation": "createProjectV2View"})[0].variables["name"], "Sprint")

    def test_a_missing_field_is_3_and_nothing_is_written(self):
        self.linked, self.views = [], []
        self.err(self.ensure(*SAME, "--field", "Nope"), 3, "field not found in project #5: Nope")
        self.assertEqual(self.mutations(), [])


class EnsureSeveralTest(EnsureBase):
    """Several projects with the title: #7 and #8 are called `Dup`."""

    def linked_to(self, number, *repos):
        self.gh.respond({"query": "repositories(first: 100", "variables": {"projectId": "PVT_%d" % number}},
                        stdout={"data": {"node": {"repositories": {
                            "pageInfo": {"hasNextPage": False, "endCursor": None},
                            "nodes": [{"id": r} for r in repos]}}}})

    def test_the_one_linked_to_the_repository_wins(self):
        self.project = self.projects[3]  # #8
        self.linked_to(7, "R_other")
        self.linked_to(8, "R_other", "R_1")
        r = self.ok(self.ensure(*SAME, title="dup"))
        self.assertEqual(r.stdout, "8\n")
        self.assertEqual(self.mutations(), [])

    def test_none_or_both_linked_is_2_with_the_list_and_nothing_is_written(self):
        for repos, count in (([], 0), (["R_1"], 2)):
            with self.subTest(count=count):
                self.gh.clear_rules()
                self.gh.clear_calls()
                self.installed = False
                self.linked_to(7, *repos)
                self.linked_to(8, *repos)
                r = self.err(self.ensure("--column", "A", title="Dup"), 2,
                             "several projects are called 'Dup' and %d of them are linked to o/r" % count)
                self.assertIn("#7 (https://github.com/users/o/projects/7), "
                              "#8 (https://github.com/users/o/projects/8)", r.stderr)
                self.assertEqual(self.mutations(), [])


class EnsureUsageTest(EnsureBase):
    def test_usage_errors_before_any_call(self):
        for args, text in (
            (["--column", "A"], "--title is required"),
            (["--title", "", "--column", "A"], "--title is required"),
            (["--title", "T"], "--column is required"),
            (["--title", "T", "--column", ""], "a --column name is empty"),
            (["--title", "T", "--column", ":RED"], "a --column name is empty"),
            (["--title", "T", "--column", "A:pink2"], "invalid color: pink2"),
            (["--title", "T", "--column", "A:"], "invalid color"),
            (["--title", "T", "--column", "A", "--column", "a:RED"], "column given twice: a"),
            (["--title", "T", "--column", "A", "--view", ""], "option --view requires a non-empty value"),
            (["--title", "T", "--column", "A", "--project", "5"], "unknown option: --project"),
            (["--title", "T", "--column", "A", "extra"], "unexpected argument: extra"),
            (["--title", "T", "--column"], "requires a value"),
        ):
            with self.subTest(args=args):
                self.err(self.sh("ensure", *args), 2, text)
        self.assertEqual(self.gh.calls(), [])

    def test_a_repository_is_needed(self):
        self.err(self.norepo("ensure", "--title", "T", "--column", "A", "--owner", "o"), 2, "needs a repository")
        self.assertEqual(self.apis(), [])


if __name__ == "__main__":
    unittest.main()
