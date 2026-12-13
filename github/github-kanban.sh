#!/usr/bin/env bash
# github-kanban.sh -- manage a kanban of GitHub (a Projects v2 project whose single select field,
# `Status` by default, holds the columns) with `gh api` GraphQL. Works with a token (--token /
# GH_TOKEN), without `gh auth login`. Run `github-kanban.sh --help` for the interface.
#
# The commands use no jq: JSON is read with `gh api --jq` (gh carries its own jq) and, for
# request bodies, built with ghc_json_str from lib/common.sh.
#
# Layout of this file (so that new subcommands can be added cleanly):
#   * jq filters and shared state
#   * help (one help_* function per subcommand; show_help lists them)
#   * shared helpers, all named kb_*  (owner, project, field/options, counting, writing options)
#   * subcommands, one cmd_* function each
#   * main (the dispatcher; a subcommand is listed in main and in the help only once it exists)
# shellcheck disable=SC2119,SC2016,SC2034
set -euo pipefail

root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
GHC_CMD="github-kanban.sh"
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib/common.sh
source "$root/lib/common.sh"

# ---------------------------------------------------------------------------
# jq filters (run by `gh api --jq`; the GraphQL body is wrapped by kb_gql_try)
# ---------------------------------------------------------------------------

# One project (an object with id number title url closed) as a tab separated line. The title is
# last: it is the only free text, and `read` leaves what remains of the line in the last variable.
JQ_PROJECT_LINE='[.id, (.number | tostring), (.closed | tostring), .url, .title] | join("\t")'
# One project as the JSON of this command.
JQ_PROJECT_JSON='{number: .number, title: .title, url: .url, id: .id, closed: .closed} | tojson'
# One project as a text line of `list`.
JQ_PROJECT_TEXT='[(.number | tostring), .title, (if .closed then "closed" else "open" end), .url] | join("\t")'
# A single select field (applied to the field object) as lines: id, name, then one line per
# option: id, color, name, description separated by the unit separator (US, 0x1f), which does not
# collapse empty fields. Tabs and line breaks of a description become spaces.
JQ_FIELD_LINES='(.id // ""), (.name // ""), ((.options // [])[] |
  [.id, .color, .name, ((.description // "") | gsub("[\r\n\t]"; " "))] | join("\u001f"))'

# One card whose content is an issue (applied to an item) as a line: item id, issue number, state
# (open or closed), option id and option name of the column (empty without one), issue status
# (empty without one), and the title, separated by the unit separator. The title is last and its
# tabs and line breaks become spaces.
JQ_CARD_LINE='[.id, (.content.number | tostring), ((.content.state // "") | ascii_downcase),
  (.fieldValueByName.optionId // ""), (.fieldValueByName.name // ""), (.content.status.name // ""),
  ((.content.title // "") | gsub("[\r\n\t]"; " "))] | join("\u001f")'

readonly KB_US=$'\x1f'
readonly KB_COLORS="GRAY BLUE GREEN YELLOW ORANGE RED PINK PURPLE"

# ---------------------------------------------------------------------------
# State
# ---------------------------------------------------------------------------

# Filled in by the argument parsers.
POS=()
SUBNAME=""
OWNER_OPT=""
PROJECT_OPT=""
FIELD_OPT=""
# Filled in by kb_init, kb_resolve_owner, kb_resolve_project, kb_load_field, kb_count_items.
OWNER=""              # login of the owner (--owner or the owner of the repository)
OWNER_ID=""           # node id of the owner
OWNER_TYPE=""         # User or Organization
REPO_ID=""            # node id of the repository (kb_resolve_owner --with-repo)
PROJECT_ID=""
PROJECT_NUMBER=""
PROJECT_TITLE=""
PROJECT_URL=""
PROJECT_CLOSED=""     # true or false
FIELD_ID=""           # node id of the single select field
FIELD_REAL_NAME=""    # its name as GitHub writes it
# The options (columns) of the field, in order, as parallel arrays. OPT_IDS[i] is empty for an
# option that does not exist yet (to be created by kb_write_options).
OPT_IDS=()
OPT_NAMES=()
OPT_COLORS=()
OPT_DESCS=()
# Cards per option id (kb_count_items); the cards without a column and the total.
declare -A OPT_COUNT=()
# For ensure (kb_read_usage_try): the options that have some item, archived ones included, and
# whether every item of the project could be read (1) or some could be missing or hidden (0).
declare -A OPT_USED=()
ITEMS_CERTAIN=0
ITEMS_NO_COLUMN=0
ITEMS_TOTAL=0
# The cards that are issues (kb_read_cards), in the order GitHub gives them, as parallel arrays.
CARD_IDS=()           # node id of the item
CARD_NUMBERS=()       # number of the issue
CARD_STATES=()        # open or closed
CARD_OPTIONS=()       # id of the option (column) of the card, empty if it has none
CARD_COLUMNS=()       # name of that option, empty if none
CARD_ISSUE_STATUSES=() # issue status of the issue, empty if none or not available
CARD_TITLES=()
CARD_INDEX=-1         # set by kb_find_card
ISSUE_NUMBER=""       # set by kb_parse_issue
ISSUE_NODE_ID=""      # set by kb_issue_node_id
ITEM_ID=""            # the item of the card that add and move work on
# Set by kb_find_option and kb_normalize_color.
OPT_INDEX=-1
COLOR=""

# ---------------------------------------------------------------------------
# Help
# ---------------------------------------------------------------------------

help_global_options() {
    cat <<'TXT'

Options of the kanban (valid in any position; --project is not used by create, ensure and list):
  --owner LOGIN       Owner of the project, a user or an organization (default: the owner of
                      the repository).
  --project NUMBER|TITLE
                      The project: its number, or its exact title among the projects of the
                      owner (exit 3 if there is none, exit 2 if several have it). Required,
                      except in create, ensure and list.
  --field NAME        The single select field whose options are the columns (default: Status).
                      Exit 3 if the project has no such field or it is not a single select.

Global options (valid in any position):
  --token TOKEN       GitHub token. Used only for gh, as GH_TOKEN. Note that it shows up in
                      `ps`; the GH_TOKEN environment variable is safer. Projects need the
                      `project` scope (a classic token; fine-grained ones do not work for the
                      projects of a user account).
  --repo OWNER/REPO   Repository (default: GH_REPO, then the origin remote of the current folder).
  --json              JSON output, on one line (an array for listings).
  -h, --help          Help of the command or of a subcommand.

Token, in order: --token, GH_TOKEN, GITHUB_TOKEN, the session of gh.
Exit codes: 0 ok, 1 GitHub or gh error, 2 usage, 3 not found, 4 authentication or
permissions, 5 missing requirement (gh), 6 rate limit (stderr says until when to wait).
TXT
}

help_main() {
    cat <<'TXT'
Usage: github-kanban.sh SUBCOMMAND [ARGUMENTS] [OPTIONS]

Manage a kanban of GitHub (a Projects v2 project; its columns are the options of a single select
field, Status by default) without `gh auth login`.

Subcommands:
  create          Create a project with its columns and a Kanban board view
  ensure          Leave a kanban as asked: project, link, columns and board view (repeatable)
  list            List the projects of the owner
  view            Show a project, its columns and their cards
  delete          Delete a project (needs --yes)
  link            Link the project to the repository
  unlink          Unlink the project from the repository
  columns         List the columns, with their card counts; `columns set` sets them all
  column add      Add a column
  column rename   Rename a column
  column edit     Change the color or the description of a column
  column move     Change the position of a column
  column delete   Delete a column
  add             Add an issue to the board, in a column if given
  move            Put an issue in a column (adds it to the board if it is not there)
  remove          Take an issue off the board
  items           List the cards (the issues of the board)
  help [SUBCOMMAND]   Same as SUBCOMMAND --help

Run `github-kanban.sh SUBCOMMAND --help` for the options of each one.
TXT
    help_global_options
}

help_create() {
    cat <<'TXT'
Usage: github-kanban.sh create --title TITLE [--column NAME]... [--no-link] [--owner LOGIN]

Create a project for the owner, link it to the repository (unless --no-link), set its columns
and create a board view called Kanban. Without --json it prints only the number of the project;
with --json, the project.

A new project comes with the columns Todo, In Progress and Done in the Status field. Each --column
replaces them: the project gets exactly the columns given, in that order, all GRAY (change the
colors afterwards). Without --column the default ones stay. The columns always go in the Status
field.

If a step fails after the project was created, the error says so and gives the project number
(the project is not deleted).

Options:
  --title TITLE       Title of the project (required).
  --column NAME       Column (repeatable, in order). Names are compared ignoring case; repeating
                      a name is an error.
  --no-link           Do not link the project to the repository (then no repository is needed
                      when --owner is given).

JSON: number, title, url, id, closed.
TXT
    help_global_options
}

help_ensure() {
    cat <<'TXT'
Usage: github-kanban.sh ensure --title TITLE --column NAME[:COLOR]... [--view NAME]
                               [--field NAME] [--owner LOGIN]

Leave the kanban of the repository as asked. It can be run again and again: only what is different
is written, and nothing at all if it already is as asked.

  1. It looks for the project of the owner called TITLE (ignoring case, closed ones included). If
     there are several, the only one linked to the repository; if there is not exactly one, exit 2
     with the list and nothing is written.
  2. Without one, it creates it.
  3. It links it to the repository if it is not.
  4. It leaves in the field of the columns the columns given, in that order. A column that already
     exists (names ignore case) keeps its id, name, description, cards and color, unless another
     color is given; a new one is GRAY if no color is given. A column that is not asked for is
     deleted if it has no cards; if it has any (of any kind, archived ones included), or if not
     every card of the project can be read, it is kept after the ones asked for.
  5. It creates a board view called NAME if there is no board view with that name.

Prints the number of the project. Exit 3 if the project has no field --field (Status). If a step
fails after the project was created, the error says so and gives the project number (the project
is not deleted); running it again goes on from there.

Options:
  --title TITLE       Title of the project (required).
  --column NAME[:COLOR]
                      Column (repeatable, in order; at least one). The color is what follows the
                      last colon: GRAY, BLUE, GREEN, YELLOW, ORANGE, RED, PINK or PURPLE (any
                      case). So a name with a colon needs its color: "Phase: one:GRAY". A name
                      given twice (ignoring case) is exit 2.
  --view NAME         Name of the board view (default: Kanban).

JSON: number, id, title, url and columns: an array of name, id, color and count (the cards, as in
`columns`: archived ones are not counted), in the resulting order.
TXT
    help_global_options
}

help_list() {
    cat <<'TXT'
Usage: github-kanban.sh list [--closed] [--owner LOGIN]

List the projects of the owner. Text output: one line per project, tab separated: number,
title, open or closed, url.

Options:
  --closed            Also the closed projects.

JSON: an array of number, title, url, id, closed.
TXT
    help_global_options
}

help_view() {
    cat <<'TXT'
Usage: github-kanban.sh view --project NUMBER|TITLE

Show the project and its columns, in order, each with its cards (the issues of the repository that
are in the project; pull requests, drafts and issues of other repositories are not shown). Text
output: a line per column and, under it, a line per card: the number, the state (open or closed) and
the title. The cards without a column go last, under `(none)`, only if there are any.

If no repository can be worked out (--owner without --repo), the issues of any repository are shown.

JSON: number, title, url, id, closed and columns: an array of name, color and items (an array of
number, title, state, with the state in lower case). The cards without a column are an extra entry
with name null and color null, only if there are any.
TXT
    help_global_options
}

help_delete() {
    cat <<'TXT'
Usage: github-kanban.sh delete --project NUMBER|TITLE --yes

Delete the project, with its cards (the issues are not touched). --yes is required: without it
nothing is done (exit 2). Prints nothing.
TXT
    help_global_options
}

help_link() {
    cat <<'TXT'
Usage: github-kanban.sh link --project NUMBER|TITLE

Link the project to the repository (it is not an error if it already is). Prints nothing, or
with --json, the project.

JSON: number, title, url, id, closed.
TXT
    help_global_options
}

help_unlink() {
    cat <<'TXT'
Usage: github-kanban.sh unlink --project NUMBER|TITLE

Unlink the project from the repository (it is not an error if it is not linked). Prints nothing,
or with --json, the project.

JSON: number, title, url, id, closed.
TXT
    help_global_options
}

help_columns() {
    cat <<'TXT'
Usage: github-kanban.sh columns --project NUMBER|TITLE
       github-kanban.sh columns set NAME... --project NUMBER|TITLE [--yes]

Without `set`: list the columns in order. Text output: one line per column, tab separated: name,
color, number of cards. Cards of any kind count (issues, pull requests, drafts).

`columns set NAME...`: leave exactly these columns, in this order. The ones that already exist
(names compared ignoring case) are kept as they are, with their id, color, description and cards;
the new ones are created (color GRAY) and the others are deleted. Their cards stay in the project
without a column; if a column to delete has cards, nothing is done (exit 2, with the list) unless
--yes is given. A name given twice is an error (exit 2) and so is an empty list.

Both print the resulting columns, as `columns` does. If nothing has to change, nothing is sent to
GitHub.

Options:
  --yes               Allow `set` to delete columns that have cards.

JSON: an array of name, color, description, count, id.
Colors: GRAY, BLUE, GREEN, YELLOW, ORANGE, RED, PINK, PURPLE.
TXT
    help_global_options
}

help_column() {
    cat <<'TXT'
Usage: github-kanban.sh column SUBCOMMAND ARGUMENTS [OPTIONS]

Change the columns of a project (the options of its single select field, Status by default).
Cards stay in their column: the columns that are kept are always sent to GitHub with their id.
Names are compared ignoring case. A column that does not exist is an error (exit 3) that lists the
ones that exist. Every subcommand prints the resulting columns, as `columns` does.

Subcommands:
  add NAME [--color C] [--description D] [--position N]
  rename OLD NEW
  edit NAME [--color C] [--description D]
  move NAME --position N
  delete NAME [--yes]

Run `github-kanban.sh column SUBCOMMAND --help` for each one. To set all the columns at once, see
`github-kanban.sh columns --help`.
TXT
    help_global_options
}

help_column_add() {
    cat <<'TXT'
Usage: github-kanban.sh column add NAME [--color COLOR] [--description TEXT] [--position N]
                                   --project NUMBER|TITLE

Add a column. If a column called NAME already exists it is not an error and nothing changes (even
if --color or --description differ). Prints the resulting columns, as `columns` does.

Options:
  --color COLOR       GRAY (default), BLUE, GREEN, YELLOW, ORANGE, RED, PINK or PURPLE (any case);
                      another value is an error (exit 2).
  --description TEXT  Description of the column (default: none).
  --position N        Position of the new column: 1 is the first one. Default: at the end; a number
                      larger than the count of columns also means at the end. Must be 1 or more.

Text output: name, color and number of cards per line, tab separated. JSON: an array of name,
color, description, count, id.
TXT
    help_global_options
}

help_column_rename() {
    cat <<'TXT'
Usage: github-kanban.sh column rename OLD NEW --project NUMBER|TITLE

Change the name of a column. Its cards stay in it. Exit 3 if OLD does not exist; exit 2 if another
column is already called NEW. The same name is not an error and changes nothing. Prints the
resulting columns, as `columns` does.
TXT
    help_global_options
}

help_column_edit() {
    cat <<'TXT'
Usage: github-kanban.sh column edit NAME [--color COLOR] [--description TEXT] --project NUMBER|TITLE

Change the color or the description of a column (--description "" removes it). At least one of the
two is required (exit 2). Prints the resulting columns, as `columns` does.

Options:
  --color COLOR       GRAY, BLUE, GREEN, YELLOW, ORANGE, RED, PINK or PURPLE (any case).
  --description TEXT  New description.
TXT
    help_global_options
}

help_column_move() {
    cat <<'TXT'
Usage: github-kanban.sh column move NAME --position N --project NUMBER|TITLE

Move a column to another position (1 is the first one; a number larger than the count of columns
means the last one). Moving a column to where it already is changes nothing. Prints the resulting
columns, as `columns` does.

Options:
  --position N        New position, 1 or more (required).
TXT
    help_global_options
}

help_column_delete() {
    cat <<'TXT'
Usage: github-kanban.sh column delete NAME [--yes] --project NUMBER|TITLE

Delete a column. Its cards stay in the project without a column. If the column has cards, --yes
is required (without it nothing is done, exit 2). Exit 3 if the column does not exist; exit 2 if
it is the only column (a field needs at least one). Prints the resulting columns, as `columns` does.

Options:
  --yes               Delete the column although it has cards.
TXT
    help_global_options
}

help_add() {
    cat <<'TXT'
Usage: github-kanban.sh add NUMBER [--column NAME] --project NUMBER|TITLE

Add the issue NUMBER of the repository to the board and, with --column, put it in that column.
It is not an error if the issue is already on the board (it stays where it is unless --column says
another column; the same column changes nothing). Exit 3 if the issue does not exist (a pull
request is not an issue here: exit 3 too) or the column does not exist (the error lists the
columns); nothing is written in either case.

Text output: number, item id and column (`(none)` if it has none), tab separated.

Options:
  --column NAME       Column to put the card in (compared ignoring case).

JSON: number, item_id, column (null if the card has no column).
TXT
    help_global_options
}

help_move() {
    cat <<'TXT'
Usage: github-kanban.sh move NUMBER --column NAME --project NUMBER|TITLE

Put the issue NUMBER of the repository in that column. If it is not on the board it is added first.
If it is already in that column it is not an error and nothing is written. Exit 3 if the issue
does not exist (a pull request is not an issue here: exit 3 too) or the column does not exist
(the error lists the columns); nothing is written in either case.

Text output: number, item id and column, tab separated.

Options:
  --column NAME       Column (required; compared ignoring case).

JSON: number, item_id, column.
TXT
    help_global_options
}

help_remove() {
    cat <<'TXT'
Usage: github-kanban.sh remove NUMBER --project NUMBER|TITLE

Take the card of the issue NUMBER off the board (the issue is not touched). It is not an error if the
issue is not on the board. Exit 3 if the issue does not exist. Without --json it prints nothing.

JSON: number, item_id (null if it was not on the board) and removed (true or false).
TXT
    help_global_options
}

help_items() {
    cat <<'TXT'
Usage: github-kanban.sh items [--column NAME] [--state open|closed|all] --project NUMBER|TITLE

List the cards: the issues of the repository that are in the project, in the order of GitHub
(pull requests, drafts and issues of other repositories are left out). Text output: one line per
card, tab separated: number, title, column (`(none)` if it has none) and state of the issue.

Options:
  --column NAME       Only the cards in that column (exit 3 if it does not exist).
  --state STATE       open, closed or all (default: all): the state of the issue.

JSON: an array of number, title, state (open or closed), column (null if none), issue_status
and item_id. issue_status is the issue status of the issue, or null if it has none or GitHub
does not give it (a repository without issue statuses).
TXT
    help_global_options
}

# show_help [TOPIC [SUBTOPIC]] -- prints the help of a subcommand (or the general one).
show_help() {
    case ${1:-} in
        "") help_main ;;
        create | ensure | list | view | delete | link | unlink | columns | add | move | remove | items) "help_$1" ;;
        column)
            case ${2:-} in
                "") help_column ;;
                add | rename | edit | move | delete) "help_column_$2" ;;
                *) ghc_usage_error "unknown subcommand: column $2" ;;
            esac
            ;;
        *) ghc_usage_error "unknown subcommand: $1" ;;
    esac
}

# ---------------------------------------------------------------------------
# Helpers: arguments
# ---------------------------------------------------------------------------

unknown_option() {
    ghc_usage_error "unknown option: $1 (see '$GHC_CMD $SUBNAME --help')"
}

# expect_positionals MIN MAX -- checks the count of POS.
expect_positionals() {
    if ((${#POS[@]} < $1)); then
        ghc_usage_error "missing argument (see '$GHC_CMD $SUBNAME --help')"
    fi
    if ((${#POS[@]} > $2)); then
        ghc_usage_error "unexpected argument: ${POS[$2]}"
    fi
}

# kb_option ARGS... -- for the option parsers: $1 is --owner, --project or --field (also as
# --owner=value). Sets OWNER_OPT, PROJECT_OPT or FIELD_OPT and GHC_SHIFT. In a parser:
#   --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
kb_option() {
    local name=${1%%=*}
    ghc_opt_value "$@"
    if [[ -z $GHC_VAL ]]; then
        ghc_usage_error "option $name requires a non-empty value"
    fi
    case $name in
        --owner) OWNER_OPT=$GHC_VAL ;;
        --project) PROJECT_OPT=$GHC_VAL ;;
        --field) FIELD_OPT=$GHC_VAL ;;
    esac
}

# kb_normalize_color VALUE -- sets COLOR to the GitHub color in upper case, or exits 2.
kb_normalize_color() {
    local c=${1^^} x
    for x in $KB_COLORS; do
        if [[ $c == "$x" ]]; then
            COLOR=$c
            return 0
        fi
    done
    ghc_usage_error "invalid color: $1 (use ${KB_COLORS// /, })"
}

# ---------------------------------------------------------------------------
# Helpers: GraphQL
# ---------------------------------------------------------------------------

# kb_gql_try QUERY JQ_BODY [GH_API_ARGS...] -- runs the GraphQL QUERY (`-f query=`) and filters
# the answer with the jq expression JQ_BODY (`empty` for a mutation whose answer is not needed).
# If the answer has GraphQL errors, the filter gives the whole body back so that ghc_call
# classifies them. Extra arguments are variables (-f name=text, -F name=typed) or --paginate (the
# query then needs `$endCursor: String` and a pageInfo; the filter runs on each page). Sets
# GHC_OUT/GHC_RC/GHC_ERR as ghc_call and returns GHC_RC (it does not exit).
kb_gql_try() {
    local query=$1 body=$2
    shift 2
    ghc_call graphql -f query="$query" "$@" --jq "if .errors then tojson else ($body) end"
}

# kb_gql QUERY JQ_BODY [GH_API_ARGS...] -- like kb_gql_try, but a failure prints the error and
# exits with its code.
kb_gql() {
    kb_gql_try "$@" || ghc_die_last
}

# kb_gql_body_try JSON_BODY JQ_BODY -- like kb_gql_try, for a request body already built:
# {"query": ..., "variables": {...}} (needed for variables that are not scalars).
kb_gql_body_try() {
    local json=$1 body=$2
    ghc_call graphql -X POST --input - --jq "if .errors then tojson else ($body) end" <<<"$json"
}

# kb_fail_after_create STEP -- a step after the creation of the project failed (GHC_ERR/GHC_RC
# of the failed call): says that the project exists and exits with the code of the failure.
kb_fail_after_create() {
    ghc_die "$GHC_RC" "project #$PROJECT_NUMBER ($PROJECT_URL) was created, but the step '$1' failed: $GHC_ERR"
}

# ---------------------------------------------------------------------------
# Helpers: owner, repository and project
# ---------------------------------------------------------------------------

# kb_init -- gh requirements, token and repository, then OWNER. With --owner the repository is
# optional (kb_require_repo asks for it where it is needed).
kb_init() {
    if [[ -n $OWNER_OPT ]]; then
        ghc_init --repo-optional
        OWNER=$OWNER_OPT
    else
        ghc_init
        OWNER=$GHC_OWNER
    fi
}

# kb_require_repo -- exits 2 if there is no repository (only possible with --owner).
kb_require_repo() {
    if [[ -z $GHC_REPO ]]; then
        ghc_usage_error "this command needs a repository: use --repo OWNER/REPO, set GH_REPO, or run it in a clone whose origin remote is on github.com"
    fi
}

# kb_resolve_owner [--with-repo] -- sets OWNER_ID and OWNER_TYPE (User or Organization) of
# OWNER; exit 3 if there is no such account. With --with-repo also REPO_ID, the node id of the
# repository (exit 2 without repository, 3 if it does not exist).
kb_resolve_owner() {
    local lines=() query body
    if [[ ${1:-} == --with-repo ]]; then
        kb_require_repo
        query='query($login: String!, $repoOwner: String!, $repoName: String!) {
  repositoryOwner(login: $login) { __typename id }
  repository(owner: $repoOwner, name: $repoName) { id }
}'
        body='(.data.repositoryOwner.id // ""), (.data.repositoryOwner.__typename // ""), (.data.repository.id // "")'
        kb_gql "$query" "$body" -f login="$OWNER" -f repoOwner="$GHC_OWNER" -f repoName="$GHC_REPO_NAME"
    else
        query='query($login: String!) { repositoryOwner(login: $login) { __typename id } }'
        body='(.data.repositoryOwner.id // ""), (.data.repositoryOwner.__typename // "")'
        kb_gql "$query" "$body" -f login="$OWNER"
    fi
    mapfile -t lines <<<"$GHC_OUT"
    OWNER_ID=${lines[0]-}
    OWNER_TYPE=${lines[1]-}
    REPO_ID=${lines[2]-}
    if [[ -z $OWNER_ID ]]; then
        ghc_die "$GHC_E_NOTFOUND" "owner not found: $OWNER"
    fi
    if [[ ${1:-} == --with-repo && -z $REPO_ID ]]; then
        ghc_die "$GHC_E_NOTFOUND" "repository not found: $GHC_REPO"
    fi
}

# kb_parse_project_line LINE -- sets PROJECT_* from a line made with JQ_PROJECT_LINE.
kb_parse_project_line() {
    IFS=$'\t' read -r PROJECT_ID PROJECT_NUMBER PROJECT_CLOSED PROJECT_URL PROJECT_TITLE <<<"$1"
}

# kb_list_projects JQ_EXPR [PAGES_ARGS...] -- all the projects of OWNER (open and closed, all the
# pages); JQ_EXPR runs on each project object (use it to select and to format). Leaves the lines
# in GHC_OUT. Exit 3 if the owner does not exist.
kb_list_projects() {
    local expr=$1
    local query='query($login: String!, $endCursor: String) {
  repositoryOwner(login: $login) {
    ... on ProjectV2Owner {
      projectsV2(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes { id number title url closed }
      }
    }
  }
}'
    kb_gql "$query" "if .data.repositoryOwner == null then \"!noowner\" else (.data.repositoryOwner.projectsV2.nodes // [])[] | $expr end" \
        --paginate -f login="$OWNER"
    if [[ $GHC_OUT == *'!noowner'* ]]; then
        ghc_die "$GHC_E_NOTFOUND" "owner not found: $OWNER"
    fi
}

# kb_project_by_number N -- sets PROJECT_* and returns 0 if the owner has the project number N,
# returns 1 if there is none (any other failure exits).
kb_project_by_number() {
    local query='query($login: String!, $number: Int!) {
  repositoryOwner(login: $login) {
    ... on ProjectV2Owner { projectV2(number: $number) { id number title url closed } }
  }
}'
    if ! kb_gql_try "$query" \
        "if .data.repositoryOwner == null then \"!noowner\" else (.data.repositoryOwner.projectV2 // empty | $JQ_PROJECT_LINE) end" \
        -f login="$OWNER" -F number="$1"; then
        if ((GHC_RC == GHC_E_NOTFOUND)); then
            return 1
        fi
        ghc_die_last
    fi
    if [[ $GHC_OUT == '!noowner' ]]; then
        ghc_die "$GHC_E_NOTFOUND" "owner not found: $OWNER"
    fi
    if [[ -z $GHC_OUT ]]; then
        return 1
    fi
    kb_parse_project_line "$GHC_OUT"
}

# kb_resolve_project -- from --project (NUMBER or exact TITLE) and OWNER sets PROJECT_ID,
# PROJECT_NUMBER, PROJECT_TITLE, PROJECT_URL and PROJECT_CLOSED. A number that is not a
# project is tried as a title (a project can be called "2024"). None: exit 3; several with that
# title: exit 2 (use the number).
kb_resolve_project() {
    if [[ -z $PROJECT_OPT ]]; then
        ghc_usage_error "--project NUMBER|TITLE is required (see '$GHC_CMD $SUBNAME --help')"
    fi
    # (The digits are listed instead of written as [0-9]: in a UTF-8 locale a range also
    # matches digits of other scripts.)
    if [[ $PROJECT_OPT =~ ^[123456789][0123456789]{0,8}$ ]]; then
        if kb_project_by_number "$PROJECT_OPT"; then
            return 0
        fi
    fi
    local lines=() line numbers="" count=0
    kb_list_projects "select(.title == $(ghc_json_str "$PROJECT_OPT")) | $JQ_PROJECT_LINE"
    mapfile -t lines <<<"$GHC_OUT"
    for line in ${lines[@]+"${lines[@]}"}; do
        if [[ -n $line ]]; then
            count=$((count + 1))
            kb_parse_project_line "$line"
            numbers+="${numbers:+, }#$PROJECT_NUMBER"
        fi
    done
    if ((count == 0)); then
        ghc_die "$GHC_E_NOTFOUND" "project not found: $PROJECT_OPT (owner $OWNER)"
    fi
    if ((count > 1)); then
        ghc_usage_error "several projects are called '$PROJECT_OPT' ($numbers): use the number with --project"
    fi
}

# kb_create_project TITLE -- creates a project for OWNER_ID (kb_resolve_owner), without linking it
# (so that a failure of the link is told apart from the creation), and sets PROJECT_*. A failure
# exits.
kb_create_project() {
    kb_gql 'mutation($ownerId: ID!, $title: String!) {
  createProjectV2(input: {ownerId: $ownerId, title: $title}) {
    projectV2 { id number title url closed }
  }
}' ".data.createProjectV2.projectV2 | $JQ_PROJECT_LINE" -f ownerId="$OWNER_ID" -f title="$1"
    kb_parse_project_line "$GHC_OUT"
}

# kb_link_try -- links the current project to the repository REPO_ID. Returns as kb_gql_try.
kb_link_try() {
    kb_gql_try 'mutation($projectId: ID!, $repositoryId: ID!) {
  linkProjectV2ToRepository(input: {projectId: $projectId, repositoryId: $repositoryId}) { repository { id } }
}' empty -f projectId="$PROJECT_ID" -f repositoryId="$REPO_ID"
}

# kb_create_view_try NAME -- creates a board view in the current project. Returns as kb_gql_try.
kb_create_view_try() {
    kb_gql_try 'mutation($projectId: ID!, $name: String!) {
  createProjectV2View(input: {projectId: $projectId, name: $name, layout: BOARD_LAYOUT}) { projectV2View { id } }
}' empty -f projectId="$PROJECT_ID" -f name="$1"
}

# kb_has_board_view NAME -- returns 0 if the current project has a board view called NAME (ignoring
# case). A failure of the query exits.
kb_has_board_view() {
    local query name
    query='query($projectId: ID!, $endCursor: String) {
  node(id: $projectId) {
    ... on ProjectV2 {
      views(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes { name layout }
      }
    }
  }
}'
    kb_gql "$query" '(.data.node.views.nodes // [])[] | select(.layout == "BOARD_LAYOUT") | .name' \
        --paginate -f projectId="$PROJECT_ID"
    while IFS= read -r name; do
        if [[ ${name,,} == "${1,,}" ]]; then
            return 0
        fi
    done <<<"$GHC_OUT"
    return 1
}

# kb_project_json_fields -- the fields of the current project as JSON members (no braces).
kb_project_json_fields() {
    printf '"number":%s,"title":%s,"url":%s,"id":%s,"closed":%s' "$PROJECT_NUMBER" \
        "$(ghc_json_str "$PROJECT_TITLE")" "$(ghc_json_str "$PROJECT_URL")" "$(ghc_json_str "$PROJECT_ID")" \
        "$PROJECT_CLOSED"
}

# kb_project_json -- the current project as the JSON object of this command.
kb_project_json() {
    printf '{%s}' "$(kb_project_json_fields)"
}

# ---------------------------------------------------------------------------
# Helpers: the field and its options (the columns)
# ---------------------------------------------------------------------------

# kb_field_name -- the name of the wanted field: --field or Status.
kb_field_name() {
    printf '%s' "${FIELD_OPT:-Status}"
}

# kb_parse_field_lines TEXT -- sets FIELD_ID, FIELD_REAL_NAME and the OPT_* arrays from lines
# made with JQ_FIELD_LINES. Returns 1 if there is no field id (not a single select field).
kb_parse_field_lines() {
    local lines=() i line id color name desc
    mapfile -t lines <<<"$1"
    FIELD_ID=${lines[0]-}
    FIELD_REAL_NAME=${lines[1]-}
    OPT_IDS=()
    OPT_NAMES=()
    OPT_COLORS=()
    OPT_DESCS=()
    if [[ -z $FIELD_ID ]]; then
        return 1
    fi
    for ((i = 2; i < ${#lines[@]}; i++)); do
        line=${lines[i]}
        if [[ -n $line ]]; then
            IFS=$KB_US read -r id color name desc <<<"$line"
            OPT_IDS+=("$id")
            OPT_COLORS+=("$color")
            OPT_NAMES+=("$name")
            OPT_DESCS+=("$desc")
        fi
    done
    return 0
}

# kb_load_field -- reads the field --field (Status) of the current project (kb_resolve_project
# first): sets FIELD_ID, FIELD_REAL_NAME and OPT_IDS/OPT_NAMES/OPT_COLORS/OPT_DESCS, in the order
# of the columns. Exit 3 if the field does not exist or is not a single select field.
kb_load_field() {
    kb_load_field_try || ghc_die_last
}

# kb_load_field_try -- as kb_load_field, but it returns the code and sets GHC_ERR on failure
# instead of exiting.
kb_load_field_try() {
    local wanted query
    wanted=$(kb_field_name)
    query='query($login: String!, $number: Int!, $field: String!) {
  repositoryOwner(login: $login) {
    ... on ProjectV2Owner {
      projectV2(number: $number) {
        field(name: $field) {
          ... on ProjectV2SingleSelectField { id name options { id name color description } }
        }
      }
    }
  }
}'
    if ! kb_gql_try "$query" ".data.repositoryOwner.projectV2.field | (if . == null then \"null\" else \"field\" end), $JQ_FIELD_LINES" \
        -f login="$OWNER" -F number="$PROJECT_NUMBER" -f field="$wanted"; then
        if ((GHC_RC == GHC_E_NOTFOUND)); then
            GHC_ERR="field not found in project #$PROJECT_NUMBER: $wanted ($GHC_ERR)"
        fi
        return "$GHC_RC"
    fi
    # the first line says whether GitHub answered field: null (there is no such field)
    if [[ ${GHC_OUT%%$'\n'*} == null ]]; then
        GHC_RC=$GHC_E_NOTFOUND
        GHC_ERR="field not found in project #$PROJECT_NUMBER: $wanted"
        return "$GHC_RC"
    fi
    local rest=""
    if [[ $GHC_OUT == *$'\n'* ]]; then
        rest=${GHC_OUT#*$'\n'}
    fi
    if ! kb_parse_field_lines "$rest"; then
        GHC_RC=$GHC_E_NOTFOUND
        GHC_ERR="the field '$wanted' of project #$PROJECT_NUMBER is not a single select field"
        return "$GHC_RC"
    fi
}

# kb_find_option NAME -- sets OPT_INDEX to the index in OPT_* of the option called NAME (ignoring
# case), or -1. Returns 0 if found, 1 if not.
kb_find_option() {
    local i
    OPT_INDEX=-1
    for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
        if [[ ${OPT_NAMES[i],,} == "${1,,}" ]]; then
            OPT_INDEX=$i
            return 0
        fi
    done
    return 1
}

# kb_option_names -- prints the names of the options, ", " separated (for error messages).
kb_option_names() {
    local out="" n
    for n in ${OPT_NAMES[@]+"${OPT_NAMES[@]}"}; do
        out+="${out:+, }$n"
    done
    printf '%s' "$out"
}

# kb_count_items -- counts the cards of the current project per option of the field (read with
# kb_load_field first): OPT_COUNT[<option id>], ITEMS_NO_COLUMN (cards without a column) and
# ITEMS_TOTAL. Cards of any kind (issues, pull requests, drafts) count.
kb_count_items() {
    local query id
    query='query($login: String!, $number: Int!, $field: String!, $endCursor: String) {
  repositoryOwner(login: $login) {
    ... on ProjectV2Owner {
      projectV2(number: $number) {
        items(first: 100, after: $endCursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            fieldValueByName(name: $field) { ... on ProjectV2ItemFieldSingleSelectValue { optionId } }
          }
        }
      }
    }
  }
}'
    # One line per card: the id of its option, or - if it has none.
    kb_gql "$query" '(.data.repositoryOwner.projectV2.items.nodes // [])[] | (.fieldValueByName.optionId // "-")' \
        --paginate -f login="$OWNER" -F number="$PROJECT_NUMBER" -f field="$FIELD_REAL_NAME"
    OPT_COUNT=()
    ITEMS_NO_COLUMN=0
    ITEMS_TOTAL=0
    while IFS= read -r id; do
        if [[ -z $id ]]; then
            continue
        fi
        ITEMS_TOTAL=$((ITEMS_TOTAL + 1))
        if [[ $id == - ]]; then
            ITEMS_NO_COLUMN=$((ITEMS_NO_COLUMN + 1))
        else
            OPT_COUNT[$id]=$((${OPT_COUNT[$id]:-0} + 1))
        fi
    done <<<"$GHC_OUT"
}

# kb_read_usage_try -- what ensure needs to know before it deletes a column. It reads all the items
# of the current project, the archived ones too (GitHub leaves them out unless they are asked
# for), and sets OPT_COUNT (as kb_count_items: without the archived ones), OPT_USED[<option id>]
# (any item) and ITEMS_CERTAIN: 0 if the items read are not as many as GitHub says there are, or
# some is hidden from the token (REDACTED, or null), so that no column can be said to be empty.
# Returns the code and sets GHC_ERR on failure.
kb_read_usage_try() {
    local query body tag optid type archived read_count=0 totals=() total
    query='query($login: String!, $number: Int!, $field: String!, $endCursor: String) {
  repositoryOwner(login: $login) {
    ... on ProjectV2Owner {
      projectV2(number: $number) {
        items(first: 100, after: $endCursor, archivedStates: [ARCHIVED, NOT_ARCHIVED]) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes {
            type
            isArchived
            fieldValueByName(name: $field) { ... on ProjectV2ItemFieldSingleSelectValue { optionId } }
          }
        }
      }
    }
  }
}'
    # A line with the total of each page and one per item: option id (or -), type and archived.
    body='.data.repositoryOwner.projectV2.items | "total \(.totalCount)",
        ((.nodes // [])[] | "item \(.fieldValueByName.optionId // "-") \(.type // "-") \(.isArchived)")'
    kb_gql_try "$query" "$body" --paginate -f login="$OWNER" -F number="$PROJECT_NUMBER" \
        -f field="$FIELD_REAL_NAME" || return "$GHC_RC"
    OPT_COUNT=()
    OPT_USED=()
    ITEMS_CERTAIN=1
    while read -r tag optid type archived; do
        if [[ $tag == total ]]; then
            totals+=("$optid")
        elif [[ $tag == item ]]; then
            read_count=$((read_count + 1))
            case $type in
                ISSUE | PULL_REQUEST | DRAFT_ISSUE) ;;
                *) ITEMS_CERTAIN=0 ;;
            esac
            if [[ $optid != - ]]; then
                OPT_USED[$optid]=1
                if [[ $archived != true ]]; then
                    OPT_COUNT[$optid]=$((${OPT_COUNT[$optid]:-0} + 1))
                fi
            fi
        fi
    done <<<"$GHC_OUT"
    if ((${#totals[@]} == 0)); then
        ITEMS_CERTAIN=0
    fi
    for total in ${totals[@]+"${totals[@]}"}; do
        if [[ $total != "$read_count" ]]; then
            ITEMS_CERTAIN=0
        fi
    done
}

# kb_write_options -- sends the whole list OPT_* to updateProjectV2Field (FIELD_ID): GitHub keeps
# (with their cards) the options that go with their id, creates the ones with an empty OPT_IDS[i]
# and deletes the ones that are not in the list. So build the new list from the current one,
# keeping the ids of the options that stay. Colors must be GitHub colors (kb_normalize_color), the
# list must not be empty. Afterwards the arrays hold what GitHub answered (with the new ids), in
# its order. A failure exits; use kb_write_options_try to handle it.
kb_write_options() {
    kb_write_options_try || ghc_die_last
}

# kb_write_options_try -- as kb_write_options, but it returns GHC_RC and sets GHC_ERR on failure
# (and leaves the arrays untouched).
kb_write_options_try() {
    local options="" i item mutation json
    mutation='mutation($input: UpdateProjectV2FieldInput!) {
  updateProjectV2Field(input: $input) {
    projectV2Field {
      ... on ProjectV2SingleSelectField { id name options { id name color description } }
    }
  }
}'
    for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
        item="{"
        if [[ -n ${OPT_IDS[i]} ]]; then
            item+="\"id\":$(ghc_json_str "${OPT_IDS[i]}"),"
        fi
        item+="\"name\":$(ghc_json_str "${OPT_NAMES[i]}"),\"color\":$(ghc_json_str "${OPT_COLORS[i]}"),\"description\":$(ghc_json_str "${OPT_DESCS[i]}")}"
        options+="${options:+,}$item"
    done
    json="{\"query\":$(ghc_json_str "$mutation"),\"variables\":{\"input\":{\"fieldId\":$(ghc_json_str "$FIELD_ID"),\"singleSelectOptions\":[$options]}}}"
    kb_gql_body_try "$json" ".data.updateProjectV2Field.projectV2Field | $JQ_FIELD_LINES" || return "$GHC_RC"
    kb_parse_field_lines "$GHC_OUT" || {
        GHC_ERR="GitHub did not return the field after changing its options"
        GHC_RC=$GHC_E_ERROR
        return "$GHC_RC"
    }
}

# ---------------------------------------------------------------------------
# Helpers: cards
# ---------------------------------------------------------------------------

# kb_parse_issue VALUE -- sets ISSUE_NUMBER (a positive integer) or exits 2.
kb_parse_issue() {
    if [[ ! $1 =~ ^[123456789][0123456789]{0,9}$ ]]; then
        ghc_usage_error "invalid issue number: $1 (use the number of an issue, such as 12)"
    fi
    ISSUE_NUMBER=$1
}

# kb_issue_status_failed -- true if the last failed ghc_call is because of the field `status` of
# the issues: the schema does not have it, or its error path ends in it. Rate limit and
# authentication errors have other codes, and they are never taken for this.
kb_issue_status_failed() {
    local re_path='"content",("\.\.\. on Issue",)?"status"[],]'
    ((GHC_RC == GHC_E_ERROR)) || return 1
    [[ ${GHC_ERR,,} == *"field 'status' doesn't exist on type 'issue'"* || $GHC_OUT =~ $re_path ]]
}

# kb_read_cards -- reads all the items of the current project (all the pages) and keeps in CARD_*
# the ones whose content is an issue of the repository (content.repository; without a repository,
# an issue of any repository). Pull requests and drafts have no number in the answer, so they are
# left out. Reads the field named FIELD_REAL_NAME (kb_load_field) or, without it, --field/Status.
# If GitHub fails because of the issue status of the issues, they are read again without it.
kb_read_cards() {
    local query field cond body args lines=() line id num state optid col status title
    local status_query='status { name } '
    field=${FIELD_REAL_NAME:-$(kb_field_name)}
    query='query($login: String!, $number: Int!, $field: String!, $endCursor: String) {
  repositoryOwner(login: $login) {
    ... on ProjectV2Owner {
      projectV2(number: $number) {
        items(first: 100, after: $endCursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id
            fieldValueByName(name: $field) { ... on ProjectV2ItemFieldSingleSelectValue { name optionId } }
            content { ... on Issue { number title state '"$status_query"'repository { nameWithOwner } } }
          }
        }
      }
    }
  }
}'
    cond='.content.number != null'
    if [[ -n $GHC_REPO ]]; then
        cond+=" and ((.content.repository.nameWithOwner // \"\") | ascii_downcase) == $(ghc_json_str "${GHC_REPO,,}")"
    fi
    body="(.data.repositoryOwner.projectV2.items.nodes // [])[] | select($cond) | $JQ_CARD_LINE"
    args=(--paginate -f login="$OWNER" -F number="$PROJECT_NUMBER" -f field="$field")
    if ! kb_gql_try "$query" "$body" "${args[@]}"; then
        if ! kb_issue_status_failed; then
            ghc_die_last
        fi
        kb_gql "${query/"$status_query"/}" "$body" "${args[@]}"
    fi
    CARD_IDS=()
    CARD_NUMBERS=()
    CARD_STATES=()
    CARD_OPTIONS=()
    CARD_COLUMNS=()
    CARD_ISSUE_STATUSES=()
    CARD_TITLES=()
    mapfile -t lines <<<"$GHC_OUT"
    for line in ${lines[@]+"${lines[@]}"}; do
        if [[ -z $line ]]; then
            continue
        fi
        IFS=$KB_US read -r id num state optid col status title <<<"$line"
        CARD_IDS+=("$id")
        CARD_NUMBERS+=("$num")
        CARD_STATES+=("$state")
        CARD_OPTIONS+=("$optid")
        CARD_COLUMNS+=("$col")
        CARD_ISSUE_STATUSES+=("$status")
        CARD_TITLES+=("$title")
    done
}

# kb_find_card NUMBER -- sets CARD_INDEX to the card of the issue NUMBER, or -1. Returns 0 if found.
kb_find_card() {
    local i
    CARD_INDEX=-1
    for ((i = 0; i < ${#CARD_NUMBERS[@]}; i++)); do
        if [[ ${CARD_NUMBERS[i]} == "$1" ]]; then
            CARD_INDEX=$i
            return 0
        fi
    done
    return 1
}

# kb_issue_node_id NUMBER -- sets ISSUE_NODE_ID from the issue NUMBER of the repository. Exit 3 if
# there is no such issue or it is a pull request.
kb_issue_node_id() {
    local lines=()
    if ! ghc_call "repos/$GHC_REPO/issues/$1" --jq '(.node_id // ""), (if .pull_request then "pull_request" else "issue" end)'; then
        if ((GHC_RC == GHC_E_NOTFOUND)); then
            ghc_die "$GHC_E_NOTFOUND" "issue not found: #$1 in $GHC_REPO"
        fi
        ghc_die_last
    fi
    mapfile -t lines <<<"$GHC_OUT"
    ISSUE_NODE_ID=${lines[0]-}
    if [[ ${lines[1]-} == pull_request ]]; then
        ghc_die "$GHC_E_NOTFOUND" "#$1 in $GHC_REPO is a pull request, not an issue"
    fi
    if [[ -z $ISSUE_NODE_ID ]]; then
        ghc_die "$GHC_E_ERROR" "GitHub did not return the node id of issue #$1"
    fi
}

# kb_card_view_json INDEX -- a card as the JSON object of the items of `view`.
kb_card_view_json() {
    printf '{"number":%s,"title":%s,"state":"%s"}' "${CARD_NUMBERS[$1]}" "$(ghc_json_str "${CARD_TITLES[$1]}")" \
        "${CARD_STATES[$1]}"
}

# kb_column_json NAME -- the JSON of a column (or issue status) name: a string, or null if it is
# empty.
kb_column_json() {
    if [[ -z $1 ]]; then
        printf 'null'
    else
        ghc_json_str "$1"
    fi
}

# kb_cards_open -- the common checks of the card commands, in order: the project, the
# repository (cards are the issues of the repository) and the project itself.
kb_cards_open() {
    kb_require_project_opt
    kb_init
    kb_require_repo
    kb_resolve_project
}

# ---------------------------------------------------------------------------
# Helpers: editing the columns
# ---------------------------------------------------------------------------

KB_SIG0=""   # kb_options_signature as it was read (kb_columns_open), to know if anything changed

# kb_options_signature -- prints one line with the ids, names, colors and descriptions of OPT_*.
kb_options_signature() {
    local i out=""
    for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
        out+="${OPT_IDS[i]}$KB_US${OPT_NAMES[i]}$KB_US${OPT_COLORS[i]}$KB_US${OPT_DESCS[i]}"$'\n'
    done
    printf '%s' "$out"
}

# kb_require_project_opt -- exit 2 without --project (checked before any network call).
kb_require_project_opt() {
    if [[ -z $PROJECT_OPT ]]; then
        ghc_usage_error "--project NUMBER|TITLE is required (see '$GHC_CMD $SUBNAME --help')"
    fi
}

# kb_parse_position VALUE -- sets POSITION (a number, 1 or more) or exits 2.
kb_parse_position() {
    if [[ ! $1 =~ ^[123456789][0123456789]{0,8}$ ]]; then
        ghc_usage_error "invalid position: $1 (use a number, 1 or more; 1 is the first column)"
    fi
    POSITION=$1
}

# kb_columns_open -- the project, its field and its options, and the cards per option (the cards
# are counted now, before any change: the options that stay keep their id, so the counts are still
# valid when the new list is printed).
kb_columns_open() {
    kb_init
    kb_resolve_project
    kb_load_field
    kb_count_items
    KB_SIG0=$(kb_options_signature)
}

# kb_column_must_exist NAME -- sets OPT_INDEX or exits 3 with the list of columns.
kb_column_must_exist() {
    if ! kb_find_option "$1"; then
        ghc_die "$GHC_E_NOTFOUND" "column not found: $1 (columns of '$FIELD_REAL_NAME': $(kb_option_names))"
    fi
}

# kb_remove_option INDEX -- takes the option out of OPT_* (the others keep their order).
kb_remove_option() {
    local i ids=() names=() colors=() descs=()
    for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
        if ((i != $1)); then
            ids+=("${OPT_IDS[i]}")
            names+=("${OPT_NAMES[i]}")
            colors+=("${OPT_COLORS[i]}")
            descs+=("${OPT_DESCS[i]}")
        fi
    done
    OPT_IDS=("${ids[@]+"${ids[@]}"}")
    OPT_NAMES=("${names[@]+"${names[@]}"}")
    OPT_COLORS=("${colors[@]+"${colors[@]}"}")
    OPT_DESCS=("${descs[@]+"${descs[@]}"}")
}

# kb_insert_option POSITION ID NAME COLOR DESC -- puts an option in OPT_* so that it ends up in
# position POSITION (1 = first; beyond the end = last). An empty ID is a new option.
kb_insert_option() {
    local at=$(($1 - 1)) i ids=() names=() colors=() descs=()
    if ((at > ${#OPT_NAMES[@]})); then
        at=${#OPT_NAMES[@]}
    fi
    for ((i = 0; i <= ${#OPT_NAMES[@]}; i++)); do
        if ((i == at)); then
            ids+=("$2")
            names+=("$3")
            colors+=("$4")
            descs+=("$5")
        fi
        if ((i < ${#OPT_NAMES[@]})); then
            ids+=("${OPT_IDS[i]}")
            names+=("${OPT_NAMES[i]}")
            colors+=("${OPT_COLORS[i]}")
            descs+=("${OPT_DESCS[i]}")
        fi
    done
    OPT_IDS=("${ids[@]}")
    OPT_NAMES=("${names[@]}")
    OPT_COLORS=("${colors[@]}")
    OPT_DESCS=("${descs[@]}")
}

# kb_columns_commit -- if OPT_* is not what kb_columns_open read, sends it to GitHub (kb_write_options:
# the options that stay go with their id). Then prints the resulting columns.
kb_columns_commit() {
    if ((${#OPT_NAMES[@]} == 0)); then
        ghc_usage_error "a field needs at least one column: this would leave none"
    fi
    if [[ $(kb_options_signature) != "$KB_SIG0" ]]; then
        kb_write_options
    fi
    kb_print_columns
}

# kb_print_columns -- the columns as `columns` shows them. The count of an option that has no
# count (a new one) is 0.
kb_print_columns() {
    local i out="" n
    for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
        n=${OPT_COUNT[${OPT_IDS[i]}]:-0}
        if ((GHC_JSON)); then
            out+="${out:+,}{\"name\":$(ghc_json_str "${OPT_NAMES[i]}"),\"color\":$(ghc_json_str "${OPT_COLORS[i]}"),\"description\":$(ghc_json_str "${OPT_DESCS[i]}"),\"count\":$n,\"id\":$(ghc_json_str "${OPT_IDS[i]}")}"
        else
            printf '%s\t%s\t%s\n' "${OPT_NAMES[i]}" "${OPT_COLORS[i]}" "$n"
        fi
    done
    if ((GHC_JSON)); then
        printf '[%s]\n' "$out"
    fi
}

# ---------------------------------------------------------------------------
# Subcommands
# ---------------------------------------------------------------------------

cmd_create() {
    local title="" no_link=0 n i
    local columns=()
    POS=()
    while (($# > 0)); do
        case $1 in
            --title | --title=*) ghc_opt_value "$@"; title=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --column | --column=*) ghc_opt_value "$@"; columns+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --no-link) no_link=1; shift ;;
            --owner | --owner=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    if [[ -z $title ]]; then
        ghc_usage_error "--title is required"
    fi
    for ((i = 0; i < ${#columns[@]}; i++)); do
        if [[ -z ${columns[i]} ]]; then
            ghc_usage_error "a --column name is empty"
        fi
        for ((n = 0; n < i; n++)); do
            if [[ ${columns[n],,} == "${columns[i],,}" ]]; then
                ghc_usage_error "column given twice: ${columns[i]}"
            fi
        done
    done
    kb_init
    if ((!no_link)); then
        kb_require_repo
    fi

    # 1. The owner (and the repository, to link it).
    if ((no_link)); then
        kb_resolve_owner
    else
        kb_resolve_owner --with-repo
    fi

    # 2. The project, without the repository (it is linked in the next step).
    kb_create_project "$title"

    # From here on the project exists: a failure says so.
    # 3. Link it.
    if ((!no_link)); then
        kb_link_try || kb_fail_after_create "link to the repository"
    fi

    # 4. The columns: exactly the ones given, new and GRAY, instead of Todo, In Progress and Done.
    if ((${#columns[@]} > 0)); then
        kb_load_field_try || kb_fail_after_create "read the Status field"
        OPT_IDS=()
        OPT_NAMES=()
        OPT_COLORS=()
        OPT_DESCS=()
        for ((i = 0; i < ${#columns[@]}; i++)); do
            OPT_IDS+=("")
            OPT_NAMES+=("${columns[i]}")
            OPT_COLORS+=(GRAY)
            OPT_DESCS+=("")
        done
        kb_write_options_try || kb_fail_after_create "set the columns"
    fi

    # 5. The board view.
    kb_create_view_try Kanban || kb_fail_after_create "create the Kanban view"

    if ((GHC_JSON)); then
        kb_project_json
        printf '\n'
    else
        printf '%s\n' "$PROJECT_NUMBER"
    fi
}

# kb_ensure_project TITLE -- sets PROJECT_* to the project of OWNER called TITLE (ignoring case):
# the only one or, with several, the only one linked to the repository REPO_ID. Returns 1 if there
# is none; exits 2 if it cannot tell which one.
kb_ensure_project() {
    local lines=() line found=() linked_lines=() list=""
    kb_list_projects "$JQ_PROJECT_LINE"
    mapfile -t lines <<<"$GHC_OUT"
    for line in ${lines[@]+"${lines[@]}"}; do
        kb_parse_project_line "$line"
        if [[ -n $line && ${PROJECT_TITLE,,} == "${1,,}" ]]; then
            found+=("$line")
        fi
    done
    if ((${#found[@]} == 0)); then
        return 1
    fi
    if ((${#found[@]} == 1)); then
        kb_parse_project_line "${found[0]}"
        return 0
    fi
    for line in "${found[@]}"; do
        kb_parse_project_line "$line"
        list+="${list:+, }#$PROJECT_NUMBER ($PROJECT_URL)"
        if kb_is_linked; then
            linked_lines+=("$line")
        fi
    done
    if ((${#linked_lines[@]} != 1)); then
        ghc_usage_error "several projects are called '$1' and ${#linked_lines[@]} of them are linked to $GHC_REPO, so it cannot tell which one to use: $list"
    fi
    kb_parse_project_line "${linked_lines[0]}"
}

# kb_ensure_failed CREATED STEP -- a call of ensure failed (GHC_ERR/GHC_RC): if the project was
# created by this run (CREATED is 1) the error says so.
kb_ensure_failed() {
    if (($1)); then
        kb_fail_after_create "$2"
    fi
    ghc_die_last
}

cmd_ensure() {
    local title="" view=Kanban i n spec color created=0 linked=0 has_view=0 surplus=0
    local specs=() names=() colors=() matched=()
    local new_ids=() new_names=() new_colors=() new_descs=()
    POS=()
    while (($# > 0)); do
        case $1 in
            --title | --title=*) ghc_opt_value "$@"; title=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --column | --column=*) ghc_opt_value "$@"; specs+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --view | --view=*) ghc_opt_value "$@"; view=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --owner | --owner=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    if [[ -z $title ]]; then
        ghc_usage_error "--title is required"
    fi
    if [[ -z $view ]]; then
        ghc_usage_error "option --view requires a non-empty value"
    fi
    if ((${#specs[@]} == 0)); then
        ghc_usage_error "--column is required (a field needs at least one column)"
    fi
    for spec in "${specs[@]}"; do
        color=""
        if [[ $spec == *:* ]]; then
            kb_normalize_color "${spec##*:}"
            color=$COLOR
            spec=${spec%:*}
        fi
        if [[ -z $spec ]]; then
            ghc_usage_error "a --column name is empty"
        fi
        for ((n = 0; n < ${#names[@]}; n++)); do
            if [[ ${names[n],,} == "${spec,,}" ]]; then
                ghc_usage_error "column given twice: $spec"
            fi
        done
        names+=("$spec")
        colors+=("$color")
    done
    kb_init
    kb_require_repo
    kb_resolve_owner --with-repo

    # Everything is read before the first write, so that an error leaves an existing project as
    # it was. A new project is not linked and has no board view.
    if ! kb_ensure_project "$title"; then
        kb_create_project "$title"
        created=1
    fi
    kb_load_field_try || kb_ensure_failed "$created" "read the $(kb_field_name) field"
    if ((!created)); then
        if kb_is_linked; then
            linked=1
        fi
        if kb_has_board_view "$view"; then
            has_view=1
        fi
    fi

    # The columns asked for, in order: an existing one keeps everything (but the color, if
    # another one is given).
    KB_SIG0=$(kb_options_signature)
    for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
        matched+=(0)
    done
    for ((i = 0; i < ${#names[@]}; i++)); do
        if kb_find_option "${names[i]}"; then
            matched[OPT_INDEX]=1
            new_ids+=("${OPT_IDS[OPT_INDEX]}")
            new_names+=("${OPT_NAMES[OPT_INDEX]}")
            new_colors+=("${colors[i]:-${OPT_COLORS[OPT_INDEX]}}")
            new_descs+=("${OPT_DESCS[OPT_INDEX]}")
        else
            new_ids+=("")
            new_names+=("${names[i]}")
            new_colors+=("${colors[i]:-GRAY}")
            new_descs+=("")
        fi
    done
    for ((i = 0; i < ${#matched[@]}; i++)); do
        if ((!matched[i])); then
            surplus=1
        fi
    done

    # The cards are only needed to delete columns and for the counts of the JSON.
    if ((surplus || GHC_JSON)); then
        kb_read_usage_try || kb_ensure_failed "$created" "read the cards"
    fi
    # The columns that are not asked for stay at the end unless they are certainly empty.
    for ((i = 0; i < ${#matched[@]}; i++)); do
        if ((!matched[i])) && { ((!ITEMS_CERTAIN)) || [[ -n ${OPT_USED[${OPT_IDS[i]}]:-} ]]; }; then
            new_ids+=("${OPT_IDS[i]}")
            new_names+=("${OPT_NAMES[i]}")
            new_colors+=("${OPT_COLORS[i]}")
            new_descs+=("${OPT_DESCS[i]}")
        fi
    done

    if ((!linked)); then
        kb_link_try || kb_ensure_failed "$created" "link to the repository"
    fi
    OPT_IDS=("${new_ids[@]}")
    OPT_NAMES=("${new_names[@]}")
    OPT_COLORS=("${new_colors[@]}")
    OPT_DESCS=("${new_descs[@]}")
    if [[ $(kb_options_signature) != "$KB_SIG0" ]]; then
        kb_write_options_try || kb_ensure_failed "$created" "set the columns"
    fi
    if ((!has_view)); then
        kb_create_view_try "$view" || kb_ensure_failed "$created" "create the $view view"
    fi

    if ((GHC_JSON)); then
        local out=""
        for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
            out+="${out:+,}{\"name\":$(ghc_json_str "${OPT_NAMES[i]}"),\"id\":$(ghc_json_str "${OPT_IDS[i]}"),\"color\":$(ghc_json_str "${OPT_COLORS[i]}"),\"count\":${OPT_COUNT[${OPT_IDS[i]}]:-0}}"
        done
        printf '{"number":%s,"id":%s,"title":%s,"url":%s,"columns":[%s]}\n' "$PROJECT_NUMBER" \
            "$(ghc_json_str "$PROJECT_ID")" "$(ghc_json_str "$PROJECT_TITLE")" "$(ghc_json_str "$PROJECT_URL")" "$out"
    else
        printf '%s\n' "$PROJECT_NUMBER"
    fi
}

cmd_list() {
    local closed=0 expr
    POS=()
    while (($# > 0)); do
        case $1 in
            --closed) closed=1; shift ;;
            --owner | --owner=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    kb_init

    if ((GHC_JSON)); then
        expr=$JQ_PROJECT_JSON
    else
        expr=$JQ_PROJECT_TEXT
    fi
    if ((!closed)); then
        expr="select(.closed | not) | $expr"
    fi
    kb_list_projects "$expr"
    if ((GHC_JSON)); then
        printf '[%s]\n' "${GHC_OUT//$'\n'/,}"
    elif [[ -n $GHC_OUT ]]; then
        printf '%s\n' "$GHC_OUT"
    fi
}

cmd_view() {
    local i n cols="" state items known none_items="" none_text=""
    POS=()
    while (($# > 0)); do
        case $1 in
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    if [[ -z $PROJECT_OPT ]]; then
        ghc_usage_error "--project NUMBER|TITLE is required (see '$GHC_CMD view --help')"
    fi
    kb_init
    kb_resolve_project
    kb_load_field
    kb_read_cards

    # The cards without a column (or in an option that is not in the field) are listed apart.
    for ((n = 0; n < ${#CARD_NUMBERS[@]}; n++)); do
        known=0
        for ((i = 0; i < ${#OPT_IDS[@]}; i++)); do
            if [[ -n ${CARD_OPTIONS[n]} && ${CARD_OPTIONS[n]} == "${OPT_IDS[i]}" ]]; then
                known=1
            fi
        done
        if ((!known)); then
            none_items+="${none_items:+,}$(kb_card_view_json "$n")"
            none_text+="    #${CARD_NUMBERS[n]} (${CARD_STATES[n]}) ${CARD_TITLES[n]}"$'\n'
        fi
    done

    if ((GHC_JSON)); then
        for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
            items=""
            for ((n = 0; n < ${#CARD_NUMBERS[@]}; n++)); do
                if [[ ${CARD_OPTIONS[n]} == "${OPT_IDS[i]}" ]]; then
                    items+="${items:+,}$(kb_card_view_json "$n")"
                fi
            done
            cols+="${cols:+,}{\"name\":$(ghc_json_str "${OPT_NAMES[i]}"),\"color\":$(ghc_json_str "${OPT_COLORS[i]}"),\"items\":[$items]}"
        done
        if [[ -n $none_items ]]; then
            cols+="${cols:+,}{\"name\":null,\"color\":null,\"items\":[$none_items]}"
        fi
        printf '{%s,"columns":[%s]}\n' "$(kb_project_json_fields)" "$cols"
    else
        state=open
        if [[ $PROJECT_CLOSED == true ]]; then
            state=closed
        fi
        printf '#%s %s\nURL: %s\nState: %s\nColumns (%s):\n' "$PROJECT_NUMBER" "$PROJECT_TITLE" "$PROJECT_URL" \
            "$state" "$FIELD_REAL_NAME"
        for ((i = 0; i < ${#OPT_NAMES[@]}; i++)); do
            printf '  %s (%s)\n' "${OPT_NAMES[i]}" "${OPT_COLORS[i]}"
            for ((n = 0; n < ${#CARD_NUMBERS[@]}; n++)); do
                if [[ ${CARD_OPTIONS[n]} == "${OPT_IDS[i]}" ]]; then
                    printf '    #%s (%s) %s\n' "${CARD_NUMBERS[n]}" "${CARD_STATES[n]}" "${CARD_TITLES[n]}"
                fi
            done
        done
        if [[ -n $none_text ]]; then
            printf '  (none)\n%s' "$none_text"
        fi
    fi
}

cmd_delete() {
    local yes=0
    POS=()
    while (($# > 0)); do
        case $1 in
            --yes) yes=1; shift ;;
            --owner | --owner=* | --project | --project=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    if [[ -z $PROJECT_OPT ]]; then
        ghc_usage_error "--project NUMBER|TITLE is required (see '$GHC_CMD delete --help')"
    fi
    if ((!yes)); then
        ghc_usage_error "deleting a project cannot be undone: pass --yes to confirm"
    fi
    kb_init
    kb_resolve_project

    kb_gql 'mutation($projectId: ID!) {
  deleteProjectV2(input: {projectId: $projectId}) { projectV2 { id } }
}' empty -f projectId="$PROJECT_ID"
}

# kb_is_linked -- returns 0 if the current project is linked to the repository REPO_ID.
kb_is_linked() {
    local query
    query='query($projectId: ID!, $endCursor: String) {
  node(id: $projectId) {
    ... on ProjectV2 {
      repositories(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes { id }
      }
    }
  }
}'
    kb_gql "$query" '(.data.node.repositories.nodes // [])[] | .id' --paginate -f projectId="$PROJECT_ID"
    [[ $'\n'$GHC_OUT$'\n' == *$'\n'"$REPO_ID"$'\n'* ]]
}

# cmd_link_unlink link|unlink ARGS...
cmd_link_unlink() {
    local action=$1 mutation linked=0
    shift
    POS=()
    while (($# > 0)); do
        case $1 in
            --owner | --owner=* | --project | --project=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    if [[ -z $PROJECT_OPT ]]; then
        ghc_usage_error "--project NUMBER|TITLE is required (see '$GHC_CMD $action --help')"
    fi
    kb_init
    kb_require_repo
    kb_resolve_project
    kb_resolve_owner --with-repo

    if kb_is_linked; then
        linked=1
    fi
    if [[ $action == link ]]; then
        mutation=linkProjectV2ToRepository
        if ((linked)); then
            mutation=""
        fi
    else
        mutation=unlinkProjectV2FromRepository
        if ((!linked)); then
            mutation=""
        fi
    fi
    if [[ -n $mutation ]]; then
        kb_gql "mutation(\$projectId: ID!, \$repositoryId: ID!) {
  $mutation(input: {projectId: \$projectId, repositoryId: \$repositoryId}) { repository { id } }
}" empty -f projectId="$PROJECT_ID" -f repositoryId="$REPO_ID"
    fi
    if ((GHC_JSON)); then
        kb_project_json
        printf '\n'
    fi
}

cmd_link() {
    cmd_link_unlink link "$@"
}

cmd_unlink() {
    cmd_link_unlink unlink "$@"
}

# columns [set NAME...]
cmd_columns() {
    local yes=0 i n set_mode=0 deleted="" ndeleted=0 cnt
    local names=() old_ids=() old_names=() new_ids=() new_names=() new_colors=() new_descs=()
    POS=()
    while (($# > 0)); do
        case $1 in
            --yes) yes=1; shift ;;
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    if [[ ${POS[0]-} == set ]]; then
        set_mode=1
        SUBNAME="columns set"
        names=("${POS[@]:1}")
    else
        expect_positionals 0 0
        if ((yes)); then
            ghc_usage_error "--yes is only used by 'columns set'"
        fi
    fi
    kb_require_project_opt
    if ((set_mode)); then
        if ((${#names[@]} == 0)); then
            ghc_usage_error "columns set needs the names of the columns (a field needs at least one)"
        fi
        for ((i = 0; i < ${#names[@]}; i++)); do
            if [[ -z ${names[i]} ]]; then
                ghc_usage_error "a column name is empty"
            fi
            for ((n = 0; n < i; n++)); do
                if [[ ${names[n],,} == "${names[i],,}" ]]; then
                    ghc_usage_error "column given twice: ${names[i]}"
                fi
            done
        done
    fi
    kb_columns_open

    if ((!set_mode)); then
        kb_print_columns
        return 0
    fi

    # Build the new list: the existing ones keep everything, the new ones are GRAY and have no id.
    old_ids=("${OPT_IDS[@]+"${OPT_IDS[@]}"}")
    old_names=("${OPT_NAMES[@]+"${OPT_NAMES[@]}"}")
    local keep_flags=()
    for ((i = 0; i < ${#old_names[@]}; i++)); do
        keep_flags+=(0)
    done
    for ((i = 0; i < ${#names[@]}; i++)); do
        if kb_find_option "${names[i]}"; then
            new_ids+=("${OPT_IDS[OPT_INDEX]}")
            new_names+=("${OPT_NAMES[OPT_INDEX]}")
            new_colors+=("${OPT_COLORS[OPT_INDEX]}")
            new_descs+=("${OPT_DESCS[OPT_INDEX]}")
            keep_flags[OPT_INDEX]=1
        else
            new_ids+=("")
            new_names+=("${names[i]}")
            new_colors+=(GRAY)
            new_descs+=("")
        fi
    done
    for ((i = 0; i < ${#old_names[@]}; i++)); do
        if ((keep_flags[i] == 0)); then
            cnt=${OPT_COUNT[${old_ids[i]}]:-0}
            if ((cnt > 0)); then
                deleted+="${deleted:+, }${old_names[i]} ($cnt cards)"
                ndeleted=$((ndeleted + 1))
            fi
        fi
    done
    if ((ndeleted > 0 && !yes)); then
        ghc_usage_error "these columns have cards and would be deleted: $deleted; pass --yes to delete them (the cards stay in the project without a column)"
    fi
    OPT_IDS=("${new_ids[@]}")
    OPT_NAMES=("${new_names[@]}")
    OPT_COLORS=("${new_colors[@]}")
    OPT_DESCS=("${new_descs[@]}")
    kb_columns_commit
}

# column add|rename|edit|move|delete ARGS...
cmd_column() {
    local verb=${1:-}
    if (($# == 0)); then
        ghc_usage_error "missing subcommand of column (add, rename, edit, move, delete; see '$GHC_CMD column --help')"
    fi
    shift
    SUBNAME="column $verb"
    case $verb in
        add | rename | edit | move | delete) "cmd_column_$verb" "$@" ;;
        *) ghc_usage_error "unknown subcommand: column $verb (see '$GHC_CMD column --help')" ;;
    esac
}

cmd_column_add() {
    local color="" desc="" position=""
    POS=()
    while (($# > 0)); do
        case $1 in
            --color | --color=*) ghc_opt_value "$@"; kb_normalize_color "$GHC_VAL"; color=$COLOR; shift "$GHC_SHIFT" ;;
            --description | --description=*) ghc_opt_value "$@"; desc=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --position | --position=*) ghc_opt_value "$@"; kb_parse_position "$GHC_VAL"; position=$POSITION; shift "$GHC_SHIFT" ;;
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    if [[ -z ${POS[0]} ]]; then
        ghc_usage_error "the column name is empty"
    fi
    kb_require_project_opt
    kb_columns_open

    # An existing column is left alone (idempotent).
    if ! kb_find_option "${POS[0]}"; then
        kb_insert_option "${position:-999999999}" "" "${POS[0]}" "${color:-GRAY}" "$desc"
    fi
    kb_columns_commit
}

cmd_column_rename() {
    local i
    POS=()
    while (($# > 0)); do
        case $1 in
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 2 2
    if [[ -z ${POS[1]} ]]; then
        ghc_usage_error "the new name is empty"
    fi
    kb_require_project_opt
    kb_columns_open

    kb_column_must_exist "${POS[0]}"
    i=$OPT_INDEX
    if kb_find_option "${POS[1]}" && ((OPT_INDEX != i)); then
        ghc_usage_error "another column is already called '${OPT_NAMES[OPT_INDEX]}'"
    fi
    OPT_NAMES[i]=${POS[1]}
    kb_columns_commit
}

cmd_column_edit() {
    local color="" desc="" desc_given=0 i
    POS=()
    while (($# > 0)); do
        case $1 in
            --color | --color=*) ghc_opt_value "$@"; kb_normalize_color "$GHC_VAL"; color=$COLOR; shift "$GHC_SHIFT" ;;
            --description | --description=*) ghc_opt_value "$@"; desc=$GHC_VAL; desc_given=1; shift "$GHC_SHIFT" ;;
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    if [[ -z $color ]] && ((!desc_given)); then
        ghc_usage_error "nothing to change: give --color and/or --description"
    fi
    kb_require_project_opt
    kb_columns_open

    kb_column_must_exist "${POS[0]}"
    i=$OPT_INDEX
    if [[ -n $color ]]; then
        OPT_COLORS[i]=$color
    fi
    if ((desc_given)); then
        OPT_DESCS[i]=$desc
    fi
    kb_columns_commit
}

cmd_column_move() {
    local position="" i
    POS=()
    while (($# > 0)); do
        case $1 in
            --position | --position=*) ghc_opt_value "$@"; kb_parse_position "$GHC_VAL"; position=$POSITION; shift "$GHC_SHIFT" ;;
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    if [[ -z $position ]]; then
        ghc_usage_error "--position N is required (see '$GHC_CMD column move --help')"
    fi
    kb_require_project_opt
    kb_columns_open

    kb_column_must_exist "${POS[0]}"
    i=$OPT_INDEX
    local id=${OPT_IDS[i]} name=${OPT_NAMES[i]} color=${OPT_COLORS[i]} desc=${OPT_DESCS[i]}
    kb_remove_option "$i"
    kb_insert_option "$position" "$id" "$name" "$color" "$desc"
    kb_columns_commit
}

cmd_column_delete() {
    local yes=0 i n
    POS=()
    while (($# > 0)); do
        case $1 in
            --yes) yes=1; shift ;;
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    kb_require_project_opt
    kb_columns_open

    kb_column_must_exist "${POS[0]}"
    i=$OPT_INDEX
    n=${OPT_COUNT[${OPT_IDS[i]}]:-0}
    if ((n > 0 && !yes)); then
        ghc_usage_error "column '${OPT_NAMES[i]}' has $n cards: pass --yes to delete it (the cards stay in the project without a column)"
    fi
    kb_remove_option "$i"
    kb_columns_commit
}

# kb_card_put add|move ARGS... -- the work of add and move: the card of the issue ends up on the
# board and, if --column is given (always for move), in that column.
cmd_card_put() {
    local verb=$1 column="" target="" cur_option="" cur_name="" mutation query
    shift
    POS=()
    while (($# > 0)); do
        case $1 in
            --column | --column=*) ghc_opt_value "$@"; column=$GHC_VAL; shift "$GHC_SHIFT"
                if [[ -z $column ]]; then
                    ghc_usage_error "option --column requires a non-empty value"
                fi ;;
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    kb_parse_issue "${POS[0]}"
    if [[ $verb == move && -z $column ]]; then
        ghc_usage_error "--column NAME is required (see '$GHC_CMD move --help')"
    fi
    kb_cards_open

    # The column must exist before anything is written.
    if [[ -n $column ]]; then
        kb_load_field
        kb_column_must_exist "$column"
        target=$OPT_INDEX
    fi

    kb_read_cards
    if kb_find_card "$ISSUE_NUMBER"; then
        ITEM_ID=${CARD_IDS[CARD_INDEX]}
        cur_option=${CARD_OPTIONS[CARD_INDEX]}
        cur_name=${CARD_COLUMNS[CARD_INDEX]}
    else
        # Not on the board: its node id first (exit 3 if there is no such issue), then the card.
        kb_issue_node_id "$ISSUE_NUMBER"
        mutation='mutation($projectId: ID!, $contentId: ID!) {
  addProjectV2ItemById(input: {projectId: $projectId, contentId: $contentId}) { item { id } }
}'
        kb_gql "$mutation" '.data.addProjectV2ItemById.item.id // ""' -f projectId="$PROJECT_ID" -f contentId="$ISSUE_NODE_ID"
        ITEM_ID=$GHC_OUT
        if [[ -z $ITEM_ID ]]; then
            ghc_die "$GHC_E_ERROR" "GitHub did not return the card of issue #$ISSUE_NUMBER"
        fi
    fi

    if [[ -n $column && $cur_option != "${OPT_IDS[target]}" ]]; then
        query='mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
  updateProjectV2ItemFieldValue(input: {projectId: $projectId, itemId: $itemId, fieldId: $fieldId, value: {singleSelectOptionId: $optionId}}) { projectV2Item { id } }
}'
        if ! kb_gql_try "$query" empty -f projectId="$PROJECT_ID" -f itemId="$ITEM_ID" -f fieldId="$FIELD_ID" \
            -f optionId="${OPT_IDS[target]}"; then
            if ((CARD_INDEX < 0)); then
                ghc_die "$GHC_RC" "issue #$ISSUE_NUMBER was added to project #$PROJECT_NUMBER, but putting it in column '${OPT_NAMES[target]}' failed: $GHC_ERR"
            fi
            ghc_die_last
        fi
        cur_name=${OPT_NAMES[target]}
    fi

    if ((GHC_JSON)); then
        printf '{"number":%s,"item_id":%s,"column":%s}\n' "$ISSUE_NUMBER" "$(ghc_json_str "$ITEM_ID")" "$(kb_column_json "$cur_name")"
    else
        printf '%s\t%s\t%s\n' "$ISSUE_NUMBER" "$ITEM_ID" "${cur_name:-(none)}"
    fi
}

cmd_add() {
    cmd_card_put add "$@"
}

cmd_move() {
    cmd_card_put move "$@"
}

cmd_remove() {
    local mutation removed=false item=""
    POS=()
    while (($# > 0)); do
        case $1 in
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    kb_parse_issue "${POS[0]}"
    kb_cards_open

    kb_read_cards
    if kb_find_card "$ISSUE_NUMBER"; then
        item=${CARD_IDS[CARD_INDEX]}
        mutation='mutation($projectId: ID!, $itemId: ID!) {
  deleteProjectV2Item(input: {projectId: $projectId, itemId: $itemId}) { deletedItemId }
}'
        kb_gql "$mutation" empty -f projectId="$PROJECT_ID" -f itemId="$item"
        removed=true
    else
        # Not on the board is not an error, but an issue that does not exist is (exit 3).
        kb_issue_node_id "$ISSUE_NUMBER"
    fi
    if ((GHC_JSON)); then
        printf '{"number":%s,"item_id":%s,"removed":%s}\n' "$ISSUE_NUMBER" "$(kb_column_json "$item")" "$removed"
    fi
}

cmd_items() {
    local column="" state=all want="" i out="" st col
    POS=()
    while (($# > 0)); do
        case $1 in
            --column | --column=*) ghc_opt_value "$@"; column=$GHC_VAL; shift "$GHC_SHIFT"
                if [[ -z $column ]]; then
                    ghc_usage_error "option --column requires a non-empty value"
                fi ;;
            --state | --state=*) ghc_opt_value "$@"; state=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --owner | --owner=* | --project | --project=* | --field | --field=*) kb_option "$@"; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    case $state in
        open | closed | all) ;;
        *) ghc_usage_error "invalid state: $state (use open, closed or all)" ;;
    esac
    kb_cards_open
    kb_load_field
    if [[ -n $column ]]; then
        kb_column_must_exist "$column"
        want=${OPT_IDS[OPT_INDEX]}
    fi
    kb_read_cards

    for ((i = 0; i < ${#CARD_NUMBERS[@]}; i++)); do
        st=${CARD_STATES[i]}
        if [[ $state != all && $st != "$state" ]]; then
            continue
        fi
        if [[ -n $want && ${CARD_OPTIONS[i]} != "$want" ]]; then
            continue
        fi
        col=${CARD_COLUMNS[i]}
        if ((GHC_JSON)); then
            out+="${out:+,}{\"number\":${CARD_NUMBERS[i]},\"title\":$(ghc_json_str "${CARD_TITLES[i]}"),\"state\":\"$st\",\"column\":$(kb_column_json "$col"),\"issue_status\":$(kb_column_json "${CARD_ISSUE_STATUSES[i]}"),\"item_id\":$(ghc_json_str "${CARD_IDS[i]}")}"
        else
            printf '%s\t%s\t%s\t%s\n' "${CARD_NUMBERS[i]}" "${CARD_TITLES[i]}" "${col:-(none)}" "$st"
        fi
    done
    if ((GHC_JSON)); then
        printf '[%s]\n' "$out"
    fi
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

main() {
    ghc_parse_global "$@"
    set -- ${GHC_ARGS[@]+"${GHC_ARGS[@]}"}

    if (($# == 0)); then
        if ((GHC_HELP)); then
            help_main
            exit 0
        fi
        help_main >&2
        ghc_usage_error "missing subcommand"
    fi

    local sub=$1
    shift
    if [[ $sub == help ]]; then
        show_help "$@"
        exit 0
    fi
    if ((GHC_HELP)); then
        show_help "$sub" "$@"
        exit 0
    fi

    SUBNAME=$sub
    case $sub in
        create) cmd_create "$@" ;;
        ensure) cmd_ensure "$@" ;;
        list) cmd_list "$@" ;;
        view) cmd_view "$@" ;;
        delete) cmd_delete "$@" ;;
        link) cmd_link "$@" ;;
        unlink) cmd_unlink "$@" ;;
        columns) cmd_columns "$@" ;;
        column) cmd_column "$@" ;;
        add) cmd_add "$@" ;;
        move) cmd_move "$@" ;;
        remove) cmd_remove "$@" ;;
        items) cmd_items "$@" ;;
        *) ghc_usage_error "unknown subcommand: $sub (see '$GHC_CMD --help')" ;;
    esac
}

main "$@"
