#!/usr/bin/env bash
# github-issue.sh -- manage the issues, comments, labels and issue status of a GitHub
# repository with `gh api` (REST and GraphQL). Works with a token (--token / GH_TOKEN),
# without `gh auth login`. Run `github-issue.sh --help` for the interface.
#
# The commands use no jq: JSON is built with `gh api --jq` (gh carries its own jq) and, for
# request bodies, with ghc_json_str from lib/common.sh.
# shellcheck disable=SC2119,SC2016
set -euo pipefail

root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
GHC_CMD="github-issue.sh"
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib/common.sh
source "$root/lib/common.sh"

# ---------------------------------------------------------------------------
# jq filters (run by `gh api --jq`; applied to one API object)
# ---------------------------------------------------------------------------

# An issue of the REST API as the JSON of this command.
JQ_ISSUE='{number: .number, title: .title, body: (.body // ""), state: .state,
  state_reason: .state_reason, labels: [.labels[]? | if type == "string" then . else .name end],
  assignees: [.assignees[]? | .login], author: (.user.login // "ghost"), url: .html_url,
  node_id: .node_id, created_at: .created_at, closed_at: .closed_at,
  blocked_by: (.issue_dependencies_summary.blocked_by // 0)}'
# An issue as one text line: number, state, title, labels (tab separated).
JQ_LINE='[(.number | tostring), .state, .title,
  ([.labels[]? | if type == "string" then . else .name end] | join(","))] | join("\t")'
# An issue as text, for `view`.
JQ_VIEW='"#\(.number) \(.title)",
  "State: \(.state)\(if .state_reason then " (\(.state_reason))" else "" end)",
  "Author: \(.user.login // "ghost")",
  "Labels: \([.labels[]? | .name] | join(", "))",
  "Assignees: \([.assignees[]? | .login] | join(", "))",
  "URL: \(.html_url)",
  "Created: \(.created_at)",
  (if .closed_at then "Closed: \(.closed_at)" else empty end),
  (if (.issue_dependencies_summary.blocked_by // 0) > 0
    then "Blocked by: \(.issue_dependencies_summary.blocked_by) open issue(s)" else empty end),
  "", (.body // "")'
# Comments (applied to a page of comments).
JQ_COMMENTS_JSON='.[] | {id: .id, author: (.user.login // "ghost"), body: (.body // ""),
  created_at: .created_at, node_id: .node_id, url: .html_url} | tojson'
JQ_COMMENTS_TEXT='.[] | "", "--- Comment \(.id) by \(.user.login // "ghost") on \(.created_at) ---", (.body // "")'
# A label.
JQ_LABEL_JSON='{name: .name, color: .color, description: (.description // "")} | tojson'
JQ_LABEL_LINE='[.name, .color, (.description // "")] | join("\t")'

# Filled in by the argument parsers.
POS=()
SUBNAME=""
NUMBER=""
MILESTONE_NUM=""
LIMIT=30

# ---------------------------------------------------------------------------
# Help
# ---------------------------------------------------------------------------

help_global_options() {
    cat <<'TXT'

Global options (valid in any position):
  --token TOKEN       GitHub token. Used only for gh, as GH_TOKEN. Note that it shows up in
                      `ps`; the GH_TOKEN environment variable is safer.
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
Usage: github-issue.sh SUBCOMMAND [ARGUMENTS] [OPTIONS]

Manage the issues of a GitHub repository without `gh auth login`.

Subcommands:
  create          Create an issue (the labels that do not exist are created first)
  view            Show an issue (and its comments)
  list            List issues (no pull requests, oldest first)
  edit            Change the title, body, labels or assignees of an issue
  comment         Add a comment to an issue
  close           Close an issue (as completed or not planned)
  reopen          Reopen an issue
  status          Show or change the issue status of an issue
  permission      Show the permission of an account on the repository
  comment-editors Show who has edited a comment
  whoami          Show the account of the token and its scopes
  label list      List the labels of the repository
  label create    Create a label (or update it with --force)
  label delete    Delete a label
  help [SUBCOMMAND]   Same as SUBCOMMAND --help

Run `github-issue.sh SUBCOMMAND --help` for the options of each one.
TXT
    help_global_options
}

help_create() {
    cat <<'TXT'
Usage: github-issue.sh create --title TITLE [--body TEXT | --body-file FILE]
                              [--label L]... [--assignee USER]... [--milestone M]

Create an issue. The labels that do not exist in the repository are created first.
Without --json it prints only the number of the new issue; with --json, the issue.

Options:
  --title TITLE       Title (required).
  --body TEXT         Body.
  --body-file FILE    Body from a file (- = stdin). Not with --body.
  --label L           Label (repeatable).
  --assignee USER     Assignee (repeatable).
  --milestone M       Milestone, by number or by exact title.

JSON: number, title, body, state, state_reason, labels, assignees, author, url, node_id,
created_at, closed_at, blocked_by.
TXT
    help_global_options
}

help_view() {
    cat <<'TXT'
Usage: github-issue.sh view NUMBER [--comments]

Show an issue. Text output: a few lines of header and then the body.

Options:
  --comments          Also show the comments (JSON: a "comments" array of id, author, body,
                      created_at, node_id, url).

JSON: the fields of `create` (see `github-issue.sh create --help`).
TXT
    help_global_options
}

help_list() {
    cat <<'TXT'
Usage: github-issue.sh list [--state open|closed|all] [--label L]... [--assignee USER]
                            [--search QUERY] [--limit N]

List issues, without pull requests, from the oldest to the newest.
Text output: one line per issue, tab separated: number, state, title, labels.

Options:
  --state S           open (default), closed or all.
  --label L           Only issues with this label (repeatable: all of them).
  --assignee USER     Only issues assigned to USER.
  --search QUERY      GitHub search syntax added to the search (uses the search API).
  --limit N           Maximum number of issues (default 30, 0 = all).

JSON: an array of issues with the fields of `create`, without `body`.
TXT
    help_global_options
}

help_edit() {
    cat <<'TXT'
Usage: github-issue.sh edit NUMBER [--title T] [--body TEXT | --body-file FILE]
                           [--add-label L]... [--remove-label L]...
                           [--add-assignee USER]... [--remove-assignee USER]...

Change an issue and show it. Removing a label the issue does not have is not an error.

Options:
  --title T                 New title.
  --body TEXT               New body.
  --body-file FILE          New body from a file (- = stdin). Not with --body.
  --add-label L             Add a label (repeatable; created first if it does not exist).
  --remove-label L          Remove a label (repeatable).
  --add-assignee USER       Add an assignee (repeatable).
  --remove-assignee USER    Remove an assignee (repeatable).

JSON: the fields of `create`. Text output: number, state, title, labels.
TXT
    help_global_options
}

help_comment() {
    cat <<'TXT'
Usage: github-issue.sh comment NUMBER (--body TEXT | --body-file FILE)

Add a comment to an issue. Without --json it prints only the id of the comment.

Options:
  --body TEXT         Text of the comment.
  --body-file FILE    Text from a file (- = stdin). Not with --body.

JSON: id, url.
TXT
    help_global_options
}

help_close() {
    cat <<'TXT'
Usage: github-issue.sh close NUMBER [--reason completed|not_planned] [--comment TEXT]

Close an issue (closing a closed issue is not an error). With --comment, the comment is
added before closing.

Options:
  --reason R          completed (default) or not_planned.
  --comment TEXT      Comment to add before closing.

JSON: the fields of `create`. Text output: number, state, title, labels.
TXT
    help_global_options
}

help_reopen() {
    cat <<'TXT'
Usage: github-issue.sh reopen NUMBER

Reopen an issue (reopening an open issue is not an error).

JSON: the fields of `create`. Text output: number, state, title, labels.
TXT
    help_global_options
}

help_status() {
    cat <<'TXT'
Usage: github-issue.sh status NUMBER [STATUS] [--skip-closed]

Without STATUS, show the issue status of the issue and the ones the repository has
(planningStatuses). With STATUS, change it (the name is matched ignoring case). A STATUS that
the repository does not have is an error (exit 3) that lists the available ones. If the
repository has no issue statuses, or GitHub does not offer them, it is also exit 3.

Options:
  --skip-closed       If the issue is closed, change nothing and exit 0, with no output (but
                      see JSON below). Without it, giving an open status to a closed issue
                      reopens it.

Text output: "status: NAME" and "available: A, B, ...".
JSON: number, status (name or null), available (names). For an issue skipped by --skip-closed,
the fields of `create` and "skipped": true.
TXT
    help_global_options
}

help_permission() {
    cat <<'TXT'
Usage: github-issue.sh permission LOGIN

Show the permission of the account LOGIN on the repository: admin, write, read or none
(GitHub gives maintain as write and triage as read). An account that does not exist is none.
Every other failure is an error and prints no permission, also a repository that does not
exist or that the token cannot see (exit 3). In a public repository an account that has
nothing to do with it is read.

Text output: the permission.
JSON: login, permission.
TXT
    help_global_options
}

help_comment_editors() {
    cat <<'TXT'
Usage: github-issue.sh comment-editors ID

Show the accounts that have edited a comment. ID is the numeric id of the comment or its
node_id. Each login is given once, in the order in which GitHub gives the edits; an editor whose
account no longer exists is ghost. A comment that was never edited gives no login. A comment that
does not exist is exit 3. It never gives a partial list: any failure is an error.

Text output: one login per line.
JSON: id, node_id, editors.
TXT
    help_global_options
}

help_whoami() {
    cat <<'TXT'
Usage: github-issue.sh whoami

Show the account of the token and the scopes of the token. It needs no repository (--repo is
ignored). The scopes are those of the X-OAuth-Scopes header: GitHub does not send it for a token
that is not a classic one (fine-grained, for instance), and it is empty for a classic token
without scopes.

Text output: login and the scopes separated by commas, tab separated (no scopes in both cases
above).
JSON: login, id, name (or null), scopes (null without the header, [] if it is empty).
TXT
    help_global_options
}

help_label() {
    cat <<'TXT'
Usage: github-issue.sh label list
       github-issue.sh label create NAME [--color RRGGBB] [--description D] [--force]
       github-issue.sh label delete NAME

Manage the labels of the repository. Run `github-issue.sh label SUBCOMMAND --help` for each one.
TXT
    help_global_options
}

help_label_list() {
    cat <<'TXT'
Usage: github-issue.sh label list

List the labels of the repository. Text output: one line per label, tab separated: name,
color, description.

JSON: an array of name, color, description.
TXT
    help_global_options
}

help_label_create() {
    cat <<'TXT'
Usage: github-issue.sh label create NAME [--color RRGGBB] [--description D] [--force]

Create a label. If it already exists it is an error (exit 1), unless --force is given: then
the label is updated with the color and the description that were given.

Options:
  --color RRGGBB      Color, six hexadecimal digits (a leading # is accepted).
  --description D     Description.
  --force             Update the label if it exists.

JSON: name, color, description. Text output: name, color, description (tab separated).
TXT
    help_global_options
}

help_label_delete() {
    cat <<'TXT'
Usage: github-issue.sh label delete NAME

Delete a label from the repository (exit 3 if it does not exist). Prints nothing.
TXT
    help_global_options
}

# show_help [TOPIC [SUBTOPIC]] -- prints the help of a subcommand (or the general one).
show_help() {
    case ${1:-} in
        "") help_main ;;
        create | view | list | edit | comment | close | reopen | status | permission | whoami) "help_$1" ;;
        comment-editors) help_comment_editors ;;
        label)
            case ${2:-} in
                "") help_label ;;
                list | create | delete) "help_label_$2" ;;
                *) ghc_usage_error "unknown subcommand: label $2" ;;
            esac
            ;;
        *) ghc_usage_error "unknown subcommand: $1" ;;
    esac
}

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

unknown_option() {
    ghc_usage_error "unknown option: $1 (see '$GHC_CMD $SUBNAME --help')"
}

# parse_number VALUE -- sets NUMBER, or exits 2 if VALUE is not an issue number.
# (The digits are listed instead of written as [1-9] / [0-9]: in a UTF-8 locale a range also
# matches digits of other scripts, such as Arabic-Indic ones.)
parse_number() {
    if [[ ! $1 =~ ^[123456789][0123456789]*$ ]]; then
        ghc_usage_error "invalid issue number: $1"
    fi
    NUMBER=$1
}

# check_login VALUE -- exits 2 if VALUE cannot be the login of an account: it goes into the
# path of the API call. ("_" is in the logins of managed users, "[bot]" ends the ones of apps.)
check_login() {
    local LC_ALL=C re='^[A-Za-z0-9][A-Za-z0-9_-]*(\[bot\])?$'
    if [[ ! $1 =~ $re ]]; then
        ghc_usage_error "invalid login: $1"
    fi
}

# is_node_id VALUE -- true if VALUE can be a GraphQL node id (base64, either alphabet).
is_node_id() {
    local LC_ALL=C re='^[A-Za-z0-9_+/=-]+$'
    [[ $1 =~ $re && ! $1 =~ ^[0123456789]+$ ]]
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

# json_array ITEM... -- prints a JSON array of strings.
json_array() {
    local out="" x
    for x in "$@"; do
        out+="${out:+,}$(ghc_json_str "$x")"
    done
    printf '[%s]' "$out"
}

# call_or_die GH_API_ARGS... -- ghc_call; on failure prints the error and exits.
call_or_die() {
    ghc_call "$@" || ghc_die_last
}

# api_json METHOD ENDPOINT JSON [GH_API_ARGS...] -- calls the API with a JSON body.
api_json() {
    local method=$1 endpoint=$2 json=$3
    shift 3
    ghc_call -X "$method" "$endpoint" --input - "$@" <<<"$json" || ghc_die_last
}

# issue_filter -- the filter of one issue for the current output mode.
issue_filter() {
    if ((GHC_JSON)); then
        printf '%s | tojson' "$JQ_ISSUE"
    else
        printf '%s' "$JQ_LINE"
    fi
}

# label_filter -- the filter of one label for the current output mode.
label_filter() {
    if ((GHC_JSON)); then
        printf '%s' "$JQ_LABEL_JSON"
    else
        printf '%s' "$JQ_LABEL_LINE"
    fi
}

# ensure_label NAME -- creates the label if the repository does not have it.
ensure_label() {
    local name=$1
    if ghc_call "repos/$GHC_REPO/labels/$(ghc_urlencode "$name")" --silent; then
        return 0
    fi
    if ((GHC_RC != GHC_E_NOTFOUND)); then
        ghc_die_last
    fi
    api_json POST "repos/$GHC_REPO/labels" "{\"name\":$(ghc_json_str "$name")}" --silent
}

# resolve_milestone VALUE -- sets MILESTONE_NUM: VALUE if it is a number, else the number of
# the milestone with that exact title (exit 3 if there is none).
resolve_milestone() {
    local value=$1 first
    if [[ $value =~ ^[0123456789]+$ ]]; then
        MILESTONE_NUM=$value
        return 0
    fi
    call_or_die "repos/$GHC_REPO/milestones?state=all&per_page=100" --paginate \
        --jq ".[] | select(.title == $(ghc_json_str "$value")) | .number"
    first=${GHC_OUT%%$'\n'*}
    if [[ -z $first ]]; then
        ghc_die "$GHC_E_NOTFOUND" "milestone not found: $value"
    fi
    MILESTONE_NUM=$first
}

# print_out -- prints GHC_OUT if there is something.
print_out() {
    if [[ -n $GHC_OUT ]]; then
        printf '%s\n' "$GHC_OUT"
    fi
}

# ---------------------------------------------------------------------------
# Subcommands
# ---------------------------------------------------------------------------

cmd_create() {
    local title="" body="" body_set=0 body_file="" milestone="" l
    local labels=() assignees=()
    POS=()
    while (($# > 0)); do
        case $1 in
            --title | --title=*) ghc_opt_value "$@"; title=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --body | --body=*) ghc_opt_value "$@"; body=$GHC_VAL; body_set=1; shift "$GHC_SHIFT" ;;
            --body-file | --body-file=*) ghc_opt_value "$@"; body_file=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --label | --label=*) ghc_opt_value "$@"; labels+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --assignee | --assignee=*) ghc_opt_value "$@"; assignees+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --milestone | --milestone=*) ghc_opt_value "$@"; milestone=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    if [[ -z $title ]]; then
        ghc_usage_error "--title is required"
    fi
    if ((body_set)) && [[ -n $body_file ]]; then
        ghc_usage_error "use --body or --body-file, not both"
    fi
    if [[ -n $body_file ]]; then
        ghc_read_body_file "$body_file"
        body=$GHC_BODY
        body_set=1
    fi
    ghc_init

    if [[ -n $milestone ]]; then
        resolve_milestone "$milestone"
    fi
    for l in ${labels[@]+"${labels[@]}"}; do
        ensure_label "$l"
    done

    local json filter
    json="{\"title\":$(ghc_json_str "$title")"
    if ((body_set)); then
        json+=",\"body\":$(ghc_json_str "$body")"
    fi
    if ((${#labels[@]} > 0)); then
        json+=",\"labels\":$(json_array "${labels[@]}")"
    fi
    if ((${#assignees[@]} > 0)); then
        json+=",\"assignees\":$(json_array "${assignees[@]}")"
    fi
    if [[ -n $MILESTONE_NUM ]]; then
        json+=",\"milestone\":$MILESTONE_NUM"
    fi
    json+="}"
    if ((GHC_JSON)); then
        filter=$(issue_filter)
    else
        filter='.number'
    fi
    api_json POST "repos/$GHC_REPO/issues" "$json" --jq "$filter"
    print_out
}

cmd_view() {
    local comments=0 filter cfilter issue_json
    POS=()
    while (($# > 0)); do
        case $1 in
            --comments) comments=1; shift ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    parse_number "${POS[0]}"
    ghc_init

    if ((GHC_JSON)); then
        filter=$(issue_filter)
        cfilter=$JQ_COMMENTS_JSON
    else
        filter=$JQ_VIEW
        cfilter=$JQ_COMMENTS_TEXT
    fi
    call_or_die "repos/$GHC_REPO/issues/$NUMBER" --jq "$filter"
    issue_json=$GHC_OUT
    if ((comments)); then
        call_or_die "repos/$GHC_REPO/issues/$NUMBER/comments?per_page=100" --paginate --jq "$cfilter"
        if ((GHC_JSON)); then
            # The issue is one JSON object: add the comments before its closing brace.
            printf '%s,"comments":[%s]}\n' "${issue_json%\}}" "${GHC_OUT//$'\n'/,}"
            return 0
        fi
        printf '%s\n' "$issue_json"
        print_out
        return 0
    fi
    printf '%s\n' "$issue_json"
}

cmd_list() {
    local state=open assignee="" search="" label_names=() l
    POS=()
    LIMIT=30
    while (($# > 0)); do
        case $1 in
            --state | --state=*) ghc_opt_value "$@"; state=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --label | --label=*) ghc_opt_value "$@"; label_names+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --assignee | --assignee=*) ghc_opt_value "$@"; assignee=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --search | --search=*) ghc_opt_value "$@"; search=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --limit | --limit=*) ghc_opt_value "$@"; LIMIT=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    case $state in
        open | closed | all) ;;
        *) ghc_usage_error "invalid --state: $state (use open, closed or all)" ;;
    esac
    if [[ ! $LIMIT =~ ^[0123456789]+$ ]]; then
        ghc_usage_error "invalid --limit: $LIMIT (use a number, 0 = all)"
    fi
    ghc_init

    local url src item filter page=1 max_page=0 raw n=0 acc="" sep line
    if [[ -n $search ]]; then
        local q="repo:$GHC_REPO is:issue"
        if [[ $state != all ]]; then
            q+=" is:$state"
        fi
        for l in ${label_names[@]+"${label_names[@]}"}; do
            q+=" label:\"$l\""
        done
        if [[ -n $assignee ]]; then
            q+=" assignee:$assignee"
        fi
        q+=" $search"
        url="search/issues?q=$(ghc_urlencode "$q")&sort=created&order=asc&per_page=100"
        src='.items'
        max_page=10 # the search API only gives the first 1000 results
    else
        url="repos/$GHC_REPO/issues?state=$state&sort=created&direction=asc&per_page=100"
        if ((${#label_names[@]} > 0)); then
            local joined=""
            for l in "${label_names[@]}"; do
                joined+="${joined:+,}$(ghc_urlencode "$l")"
            done
            url+="&labels=$joined"
        fi
        if [[ -n $assignee ]]; then
            url+="&assignee=$(ghc_urlencode "$assignee")"
        fi
        src='.'
    fi
    if ((GHC_JSON)); then
        item="$JQ_ISSUE | del(.body) | tojson"
        sep=,
    else
        item=$JQ_LINE
        sep=$'\n'
    fi
    # The first line of each page is the number of items of the page (pull requests included).
    filter="$src | ((length | tostring), (.[] | select(.pull_request == null) | $item))"

    while :; do
        call_or_die "$url&page=$page" --jq "$filter"
        raw=""
        while IFS= read -r line; do
            if [[ -z $raw ]]; then
                raw=$line
                continue
            fi
            if ((LIMIT == 0 || n < LIMIT)); then
                acc+="${acc:+$sep}$line"
                n=$((n + 1))
            fi
        done <<<"$GHC_OUT"
        if ((LIMIT > 0 && n >= LIMIT)) || [[ ! $raw =~ ^[0-9]+$ ]] || ((raw < 100)); then
            break
        fi
        if ((max_page > 0 && page >= max_page)); then
            break
        fi
        page=$((page + 1))
    done
    if ((GHC_JSON)); then
        printf '[%s]\n' "$acc"
    elif [[ -n $acc ]]; then
        printf '%s\n' "$acc"
    fi
}

cmd_edit() {
    local title="" title_set=0 body="" body_set=0 body_file="" x
    local add_labels=() rm_labels=() add_assignees=() rm_assignees=()
    POS=()
    while (($# > 0)); do
        case $1 in
            --title | --title=*) ghc_opt_value "$@"; title=$GHC_VAL; title_set=1; shift "$GHC_SHIFT" ;;
            --body | --body=*) ghc_opt_value "$@"; body=$GHC_VAL; body_set=1; shift "$GHC_SHIFT" ;;
            --body-file | --body-file=*) ghc_opt_value "$@"; body_file=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --add-label | --add-label=*) ghc_opt_value "$@"; add_labels+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --remove-label | --remove-label=*) ghc_opt_value "$@"; rm_labels+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --add-assignee | --add-assignee=*) ghc_opt_value "$@"; add_assignees+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --remove-assignee | --remove-assignee=*) ghc_opt_value "$@"; rm_assignees+=("$GHC_VAL"); shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    parse_number "${POS[0]}"
    if ((body_set)) && [[ -n $body_file ]]; then
        ghc_usage_error "use --body or --body-file, not both"
    fi
    if [[ -n $body_file ]]; then
        ghc_read_body_file "$body_file"
        body=$GHC_BODY
        body_set=1
    fi
    if ((!title_set && !body_set && ${#add_labels[@]} + ${#rm_labels[@]} + ${#add_assignees[@]} + ${#rm_assignees[@]} == 0)); then
        ghc_usage_error "nothing to change (see '$GHC_CMD edit --help')"
    fi
    ghc_init

    local base="repos/$GHC_REPO/issues/$NUMBER" patch=""
    if ((title_set)); then
        patch+="\"title\":$(ghc_json_str "$title")"
    fi
    if ((body_set)); then
        patch+="${patch:+,}\"body\":$(ghc_json_str "$body")"
    fi
    if [[ -n $patch ]]; then
        api_json PATCH "$base" "{$patch}" --silent
    fi
    if ((${#add_labels[@]} > 0)); then
        for x in "${add_labels[@]}"; do
            ensure_label "$x"
        done
        api_json POST "$base/labels" "{\"labels\":$(json_array "${add_labels[@]}")}" --silent
    fi
    if ((${#rm_labels[@]} > 0)); then
        for x in "${rm_labels[@]}"; do
            # 404: the issue does not have the label (or the issue is gone, which the final
            # read reports).
            if ! ghc_call -X DELETE "$base/labels/$(ghc_urlencode "$x")" --silent; then
                if ((GHC_RC != GHC_E_NOTFOUND)); then
                    ghc_die_last
                fi
            fi
        done
    fi
    if ((${#add_assignees[@]} > 0)); then
        api_json POST "$base/assignees" "{\"assignees\":$(json_array "${add_assignees[@]}")}" --silent
    fi
    if ((${#rm_assignees[@]} > 0)); then
        api_json DELETE "$base/assignees" "{\"assignees\":$(json_array "${rm_assignees[@]}")}" --silent
    fi
    call_or_die "$base" --jq "$(issue_filter)"
    print_out
}

cmd_comment() {
    local body="" body_set=0 body_file=""
    POS=()
    while (($# > 0)); do
        case $1 in
            --body | --body=*) ghc_opt_value "$@"; body=$GHC_VAL; body_set=1; shift "$GHC_SHIFT" ;;
            --body-file | --body-file=*) ghc_opt_value "$@"; body_file=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    parse_number "${POS[0]}"
    if ((body_set)) && [[ -n $body_file ]]; then
        ghc_usage_error "use --body or --body-file, not both"
    fi
    if [[ -n $body_file ]]; then
        ghc_read_body_file "$body_file"
        body=$GHC_BODY
        body_set=1
    fi
    if ((!body_set)); then
        ghc_usage_error "--body or --body-file is required"
    fi
    ghc_init

    local filter='.id'
    if ((GHC_JSON)); then
        filter='{id: .id, url: .html_url} | tojson'
    fi
    api_json POST "repos/$GHC_REPO/issues/$NUMBER/comments" "{\"body\":$(ghc_json_str "$body")}" --jq "$filter"
    print_out
}

cmd_close() {
    local reason=completed comment="" comment_set=0
    POS=()
    while (($# > 0)); do
        case $1 in
            --reason | --reason=*) ghc_opt_value "$@"; reason=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --comment | --comment=*) ghc_opt_value "$@"; comment=$GHC_VAL; comment_set=1; shift "$GHC_SHIFT" ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    parse_number "${POS[0]}"
    case $reason in
        completed | not_planned) ;;
        *) ghc_usage_error "invalid --reason: $reason (use completed or not_planned)" ;;
    esac
    ghc_init

    if ((comment_set)); then
        api_json POST "repos/$GHC_REPO/issues/$NUMBER/comments" "{\"body\":$(ghc_json_str "$comment")}" --silent
    fi
    api_json PATCH "repos/$GHC_REPO/issues/$NUMBER" "{\"state\":\"closed\",\"state_reason\":\"$reason\"}" \
        --jq "$(issue_filter)"
    print_out
}

cmd_reopen() {
    POS=()
    while (($# > 0)); do
        case $1 in
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    parse_number "${POS[0]}"
    ghc_init

    api_json PATCH "repos/$GHC_REPO/issues/$NUMBER" '{"state":"open"}' --jq "$(issue_filter)"
    print_out
}

# status_fail -- the failed GraphQL call of `status`: a schema without issue statuses is exit 3.
status_fail() {
    local lc=${GHC_ERR,,}
    if [[ $lc == *"doesn't exist on type"* || $lc == *"planningstatus"* ]]; then
        ghc_die "$GHC_E_NOTFOUND" "issue statuses are not available in this GitHub (the GraphQL schema has no planningStatuses): $GHC_ERR"
    fi
    ghc_die_last
}

cmd_status() {
    local skip_closed=0
    POS=()
    while (($# > 0)); do
        case $1 in
            --skip-closed) skip_closed=1; shift ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 2
    parse_number "${POS[0]}"
    local wanted=""
    if ((${#POS[@]} == 2)); then
        wanted=${POS[1]}
        if [[ -z $wanted ]]; then
            ghc_usage_error "the STATUS is empty"
        fi
    fi
    ghc_init

    local query='query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) { id state status { name } }
    planningStatuses(first: 100) { nodes { id name } }
  }
}'
    # Lines: the id of the issue, its state, its current status ("" if none), then "id<TAB>name"
    # per status.
    # (If the answer has GraphQL errors, the filter gives the whole body back so that ghc_call sees them.)
    local jq='if .errors then tojson else .data.repository | ((.issue.id // ""), (.issue.state // ""),
      (.issue.status.name // ""), ((.planningStatuses.nodes // []) | .[] | "\(.id)\t\(.name)")) end'
    if ! ghc_call graphql -f query="$query" -f owner="$GHC_OWNER" -f name="$GHC_REPO_NAME" \
        -F number="$NUMBER" --jq "$jq"; then
        status_fail
    fi
    local lines=() issue_id state current line i
    local ids=() names=()
    mapfile -t lines <<<"$GHC_OUT"
    issue_id=${lines[0]-}
    state=${lines[1]-}
    current=${lines[2]-}
    if [[ -z $issue_id ]]; then
        ghc_die "$GHC_E_NOTFOUND" "issue #$NUMBER not found"
    fi
    if ((skip_closed)) && [[ $state == CLOSED ]]; then
        if ((GHC_JSON)); then
            call_or_die "repos/$GHC_REPO/issues/$NUMBER" --jq "$(issue_filter)"
            printf '%s,"skipped":true}\n' "${GHC_OUT%\}}"
        fi
        return 0
    fi
    for ((i = 3; i < ${#lines[@]}; i++)); do
        line=${lines[i]}
        if [[ -n $line ]]; then
            ids+=("${line%%$'\t'*}")
            names+=("${line#*$'\t'}")
        fi
    done
    if ((${#names[@]} == 0)); then
        ghc_die "$GHC_E_NOTFOUND" "this repository has no issue statuses (planningStatuses is empty)"
    fi

    if [[ -n $wanted ]]; then
        local found=-1 list="" n
        for ((i = 0; i < ${#names[@]}; i++)); do
            list+="${list:+, }${names[i]}"
            if [[ ${names[i]} == "$wanted" ]]; then
                found=$i
            fi
        done
        if ((found < 0)); then
            for ((i = 0; i < ${#names[@]}; i++)); do
                if [[ ${names[i],,} == "${wanted,,}" ]]; then
                    found=$i
                    break
                fi
            done
        fi
        if ((found < 0)); then
            ghc_die "$GHC_E_NOTFOUND" "unknown issue status: $wanted (available: $list)"
        fi
        n=${names[found]}
        if [[ $current != "$n" ]]; then
            call_or_die graphql \
                -f query='mutation($issueId: ID!, $statusId: ID!) { setIssueStatus(input: {issueId: $issueId, statusId: $statusId}) { clientMutationId } }' \
                -f issueId="$issue_id" -f statusId="${ids[found]}" --jq 'if .errors then tojson else empty end'
        fi
        current=$n
    fi

    if ((GHC_JSON)); then
        local status_json=null
        if [[ -n $current ]]; then
            status_json=$(ghc_json_str "$current")
        fi
        printf '{"number":%s,"status":%s,"available":%s}\n' "$NUMBER" "$status_json" "$(json_array "${names[@]}")"
    else
        local list_text="" nm
        for nm in "${names[@]}"; do
            list_text+="${list_text:+, }$nm"
        done
        printf 'status: %s\navailable: %s\n' "${current:-(none)}" "$list_text"
    fi
}

# cmd_permission -- callers decide whom to trust with it, so it fails closed: the only error that
# is "none" is the 404 that says the account does not exist. A repository that does not exist or
# cannot be seen is a 404 too ("Not Found").
cmd_permission() {
    POS=()
    while (($# > 0)); do
        case $1 in
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    local login=${POS[0]} permission
    check_login "$login"
    ghc_init

    if ghc_call "repos/$GHC_REPO/collaborators/$(ghc_urlencode "$login")/permission" --jq '.permission // ""'; then
        permission=$GHC_OUT
    elif [[ $GHC_HTTP == 404 && ${GHC_ERR,,} == *"is not a user"* ]]; then
        # (Not GHC_RC: the message carries the login, and one like "microscope" reads as a scope error.)
        permission=none
    else
        ghc_die_last
    fi
    case $permission in
        admin | write | read | none) ;;
        *) ghc_die "$GHC_E_ERROR" "unexpected answer from GitHub for the permission of $login" ;;
    esac

    if ((GHC_JSON)); then
        printf '{"login":%s,"permission":%s}\n' "$(ghc_json_str "$login")" "$(ghc_json_str "$permission")"
    else
        printf '%s\n' "$permission"
    fi
}

# cmd_comment_editors -- callers use it to distrust an edited comment, so it fails closed: no
# failure may end as an empty or partial list.
cmd_comment_editors() {
    POS=()
    while (($# > 0)); do
        case $1 in
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    local arg=${POS[0]} id="" node_id=""
    # All digits is the numeric id; anything else must look like a node_id (base64).
    if [[ $arg =~ ^[0123456789]+$ ]]; then
        if [[ ! $arg =~ ^[123456789] ]]; then
            ghc_usage_error "invalid comment id: $arg"
        fi
        id=$arg
    elif is_node_id "$arg"; then
        node_id=$arg
    else
        ghc_usage_error "invalid comment id: $arg"
    fi
    ghc_init

    if [[ -z $node_id ]]; then
        call_or_die "repos/$GHC_REPO/issues/comments/$id" --jq '.node_id // ""'
        node_id=$GHC_OUT
        if ! is_node_id "$node_id"; then
            ghc_die "$GHC_E_ERROR" "unexpected answer from GitHub for the comment $arg"
        fi
    fi

    local query='query($id: ID!, $endCursor: String) {
  node(id: $id) {
    ... on IssueComment {
      url
      userContentEdits(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes { editor { login } }
      }
    }
  }
}'
    # Per page: "page<TAB>hasNextPage<TAB>url" and then "editor<TAB>login" per edit. "missing" if
    # the node is not a comment, "bad" if its edits did not come.
    local jq='if .errors then tojson
  else .data.node as $node
    | if ($node | type) != "object" or ($node.url | type) != "string" then "missing"
      else $node.userContentEdits as $edits
        | if ($edits.nodes | type) != "array" or ($edits.pageInfo.hasNextPage | type) != "boolean" then "bad"
          else "page\t\($edits.pageInfo.hasNextPage)\t\($node.url)",
            ($edits.nodes[] | "editor\t\(.editor.login // "ghost")")
          end
      end
  end'
    call_or_die graphql --paginate -f query="$query" -f id="$node_id" --jq "$jq"

    local line login more="" url="" editors=()
    local -A seen=()
    while IFS= read -r line; do
        case $line in
            page$'\t'*)
                line=${line#*$'\t'}
                more=${line%%$'\t'*}
                url=${line#*$'\t'}
                ;;
            editor$'\t'?*)
                login=${line#*$'\t'}
                if [[ -z ${seen[$login]-} ]]; then
                    seen[$login]=1
                    editors+=("$login")
                fi
                ;;
            missing) ghc_die "$GHC_E_NOTFOUND" "comment not found: $arg" ;;
            *) ghc_die "$GHC_E_ERROR" "unexpected answer from GitHub for the editors of the comment $arg" ;;
        esac
    done <<<"$GHC_OUT"
    # The last page read must say that there are no more.
    if [[ $more != false ]]; then
        ghc_die "$GHC_E_ERROR" "incomplete answer from GitHub for the editors of the comment $arg"
    fi

    if ((GHC_JSON)); then
        if [[ -z $id ]]; then
            if [[ ! $url =~ \#issuecomment-([0123456789]+)$ ]]; then
                ghc_die "$GHC_E_ERROR" "unexpected answer from GitHub for the comment $arg"
            fi
            id=${BASH_REMATCH[1]}
        fi
        printf '{"id":%s,"node_id":%s,"editors":%s}\n' "$id" "$(ghc_json_str "$node_id")" \
            "$(json_array ${editors[@]+"${editors[@]}"})"
    elif ((${#editors[@]} > 0)); then
        printf '%s\n' "${editors[@]}"
    fi
}

# cmd_whoami -- `gh api -i` writes the status line, the headers (ended with CRLF), an empty line
# and the body (here, what --jq gives).
cmd_whoami() {
    POS=()
    while (($# > 0)); do
        case $1 in
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    # Not ghc_init: the repository plays no part, not even to check it.
    ghc_require_gh
    ghc_resolve_token

    # Body lines: the login, then the account as a JSON object.
    call_or_die -i user --jq '(.login // ""), ({login: .login, id: .id, name: .name} | tojson)'

    local line in_body=0 has_scopes=0 header="" body=()
    while IFS= read -r line; do
        line=${line%$'\r'}
        if ((in_body)); then
            body+=("$line")
        elif [[ -z $line ]]; then
            in_body=1
        elif [[ ${line,,} == x-oauth-scopes:* ]]; then
            has_scopes=1
            header+=",${line#*:}"
        fi
    done <<<"$GHC_OUT"
    local login=${body[0]-} account=${body[1]-}
    # Without the status line the headers cannot be told apart from the body.
    if [[ $GHC_OUT != HTTP/* || -z $login || $account != \{*\} ]]; then
        ghc_die "$GHC_E_ERROR" "unexpected answer from GitHub for the account of the token"
    fi

    local parts=() scopes=() s
    IFS=, read -ra parts <<<"$header"
    for s in ${parts[@]+"${parts[@]}"}; do
        s=${s//[[:space:]]/}
        if [[ -n $s ]]; then
            scopes+=("$s")
        fi
    done

    if ((GHC_JSON)); then
        local scopes_json=null
        if ((has_scopes)); then
            scopes_json=$(json_array ${scopes[@]+"${scopes[@]}"})
        fi
        printf '%s,"scopes":%s}\n' "${account%\}}" "$scopes_json"
    else
        local IFS=,
        printf '%s\t%s\n' "$login" "${scopes[*]-}"
    fi
}

cmd_label() {
    local sub=${1:-}
    if [[ -z $sub ]]; then
        SUBNAME=label
        ghc_usage_error "missing subcommand: list, create or delete (see '$GHC_CMD label --help')"
    fi
    shift
    SUBNAME="label $sub"
    case $sub in
        list) cmd_label_list "$@" ;;
        create) cmd_label_create "$@" ;;
        delete) cmd_label_delete "$@" ;;
        *) ghc_usage_error "unknown subcommand: label $sub" ;;
    esac
}

cmd_label_list() {
    POS=()
    while (($# > 0)); do
        case $1 in
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 0 0
    ghc_init

    call_or_die "repos/$GHC_REPO/labels?per_page=100" --paginate --jq ".[] | $(label_filter)"
    if ((GHC_JSON)); then
        printf '[%s]\n' "${GHC_OUT//$'\n'/,}"
    else
        print_out
    fi
}

cmd_label_create() {
    local color="" description="" description_set=0 force=0
    POS=()
    while (($# > 0)); do
        case $1 in
            --color | --color=*) ghc_opt_value "$@"; color=$GHC_VAL; shift "$GHC_SHIFT" ;;
            --description | --description=*) ghc_opt_value "$@"; description=$GHC_VAL; description_set=1; shift "$GHC_SHIFT" ;;
            --force) force=1; shift ;;
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    if [[ -z ${POS[0]} ]]; then
        ghc_usage_error "the label NAME is empty"
    fi
    color=${color#\#}
    if [[ -n $color && ! $color =~ ^[0-9A-Fa-f]{6}$ ]]; then
        ghc_usage_error "invalid --color: $color (use six hexadecimal digits, RRGGBB)"
    fi
    ghc_init

    local name=${POS[0]} endpoint fields=""
    endpoint="repos/$GHC_REPO/labels/$(ghc_urlencode "$name")"
    if [[ -n $color ]]; then
        fields+="\"color\":$(ghc_json_str "$color")"
    fi
    if ((description_set)); then
        fields+="${fields:+,}\"description\":$(ghc_json_str "$description")"
    fi

    if ghc_call "$endpoint" --jq "$(label_filter)"; then
        # The label exists.
        if ((!force)); then
            ghc_die "$GHC_E_ERROR" "the label already exists: $name (use --force to update it)"
        fi
        if [[ -n $fields ]]; then
            api_json PATCH "$endpoint" "{$fields}" --jq "$(label_filter)"
        fi
        print_out
        return 0
    fi
    if ((GHC_RC != GHC_E_NOTFOUND)); then
        ghc_die_last
    fi
    api_json POST "repos/$GHC_REPO/labels" "{\"name\":$(ghc_json_str "$name")${fields:+,$fields}}" \
        --jq "$(label_filter)"
    print_out
}

cmd_label_delete() {
    POS=()
    while (($# > 0)); do
        case $1 in
            --) shift; POS+=("$@"); break ;;
            -?*) unknown_option "$1" ;;
            *) POS+=("$1"); shift ;;
        esac
    done
    expect_positionals 1 1
    if [[ -z ${POS[0]} ]]; then
        ghc_usage_error "the label NAME is empty"
    fi
    ghc_init

    call_or_die -X DELETE "repos/$GHC_REPO/labels/$(ghc_urlencode "${POS[0]}")" --silent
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
        view) cmd_view "$@" ;;
        list) cmd_list "$@" ;;
        edit) cmd_edit "$@" ;;
        comment) cmd_comment "$@" ;;
        close) cmd_close "$@" ;;
        reopen) cmd_reopen "$@" ;;
        status) cmd_status "$@" ;;
        permission) cmd_permission "$@" ;;
        comment-editors) cmd_comment_editors "$@" ;;
        whoami) cmd_whoami "$@" ;;
        label) cmd_label "$@" ;;
        *) ghc_usage_error "unknown subcommand: $sub (see '$GHC_CMD --help')" ;;
    esac
}

main "$@"
