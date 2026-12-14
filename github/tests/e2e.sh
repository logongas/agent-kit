#!/usr/bin/env bash
# e2e.sh -- end-to-end test of github-issue.sh and github-kanban.sh against the REAL GitHub.
#
# It is NOT run when the plan is applied nor by `python3 -m unittest discover` (it is not
# a Python test). Run it by hand.
#
# Needs:
#   * a test repository you can write to (GITHUB_E2E_REPO=owner/repo), and
#   * a classic personal access token with the `repo` and `project` scopes (GH_TOKEN, or
#     --token TOKEN). Fine-grained tokens do not work for the projects of a user account.
#
# It CREATES things in that account (two labels, an issue with two comments, two projects
# with columns) and DELETES them at the end, also when a step fails (trap on EXIT): the
# projects are deleted, the issue is closed as not_planned (GitHub does not delete issues)
# and the labels are deleted. Every name starts with [e2e] and is unique (timestamp and
# pid). It touches nothing that it did not create.
#
# GitHub takes some seconds to show what was just written, so the reads that follow a write
# are retried. "It writes nothing" is checked with a `gh` in front of the real one that
# notes the calls that write.
#
# Without GITHUB_E2E_REPO or without a token it prints how to run it and exits 0.
#
# Usage:
#   GITHUB_E2E_REPO=me/test GH_TOKEN=ghp_xxx github/tests/e2e.sh
#   GITHUB_E2E_REPO=me/test github/tests/e2e.sh --token ghp_xxx
set -euo pipefail

# ---------------------------------------------------------------------------
# Guard: nothing else runs (and gh is never called) without a repository and a token.
# ---------------------------------------------------------------------------

usage() {
    cat <<'TXT'
e2e.sh: end-to-end test against the real GitHub (skipped).

It needs a test repository and a classic token with the repo and project scopes. It creates
two labels, an issue and two projects (all named [e2e] ...), and deletes them when it ends
(the issue stays, closed).

  GITHUB_E2E_REPO=me/test GH_TOKEN=ghp_xxx github/tests/e2e.sh
  GITHUB_E2E_REPO=me/test github/tests/e2e.sh --token ghp_xxx
TXT
}

token_arg=""
while (($#)); do
    case $1 in
        --token)
            if (($# < 2)); then
                echo "e2e.sh: --token needs a value" >&2
                exit 2
            fi
            token_arg=$2
            shift 2
            ;;
        -h | --help)
            usage
            exit 0
            ;;
        *)
            echo "e2e.sh: unknown argument: $1" >&2
            exit 2
            ;;
    esac
done

[[ -n $token_arg ]] && GH_TOKEN=$token_arg
if [[ -z ${GITHUB_E2E_REPO:-} || -z ${GH_TOKEN:-} ]]; then
    echo "e2e.sh: skipped, GITHUB_E2E_REPO and a token (GH_TOKEN or --token) are required."
    usage
    exit 0
fi
if [[ $GITHUB_E2E_REPO != */* ]]; then
    echo "e2e.sh: GITHUB_E2E_REPO must be OWNER/REPO, got: $GITHUB_E2E_REPO" >&2
    exit 2
fi
export GH_TOKEN
# Never let another repository sneak in through the environment.
unset GH_REPO GITHUB_TOKEN

here="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
issue_sh="$here/../github-issue.sh"
kanban_sh="$here/../github-kanban.sh"
repo=$GITHUB_E2E_REPO

stamp="$(date +%Y%m%d%H%M%S)-$$"
label="[e2e] label $stamp"
extra_label="[e2e] extra $stamp"
title="[e2e] issue $stamp"
project_title="[e2e] project $stamp"
ensure_title="[e2e] ensure $stamp"
# A login that no account has (39 characters at most).
nobody="e2e-nobody-$(date +%s)-$$"
# Not a token of anybody.
bad_token="ghp_000000000000000000000000000000000000"

issue_no=""
project_no=""
ensure_no=""

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

issue() { "$issue_sh" "$@" --repo "$repo"; }
kanban() { "$kanban_sh" "$@" --repo "$repo"; }

current_step=""
fail() {
    echo "FAIL: $current_step${1:+ -- $1}" >&2
    exit 1
}
ok() { echo "ok: $current_step"; }
step() { current_step=$1; }

# expect_has TEXT PATTERN: PATTERN (an extended regex) has to match TEXT.
expect_has() {
    grep -Eq -- "$2" <<<"$1" || fail "expected /$2/ in: $1"
}

# expect_text TEXT LITERAL: LITERAL (not a regex) has to be in TEXT.
expect_text() {
    grep -Fq -- "$2" <<<"$1" || fail "expected '$2' in: $1"
}

# re LITERAL: LITERAL as an extended regex (the names have [e2e]).
re() { sed 's/[][\\.*^$(){}?+|]/\\&/g' <<<"$1"; }

# wait_for PATTERN CMD...: runs CMD until PATTERN (an extended regex) matches its output,
# which is left in OUT. GitHub takes a few seconds to show what was just written.
OUT=""
wait_for() {
    local pattern=$1 try
    shift
    for ((try = 0; try < 15; try++)); do
        if OUT=$("$@") && grep -Eq -- "$pattern" <<<"$OUT"; then
            return 0
        fi
        sleep 2
    done
    fail "expected /$pattern/ from '$*', got: $OUT"
}

# expect_code CODE CMD...: CMD has to exit with CODE.
expect_code() {
    local want=$1 got=0 err
    shift
    err=$("$@" 2>&1 >/dev/null) || got=$?
    ((got == want)) || fail "expected exit $want from '$*', got $got: $err"
}

# with_bad_token CMD...: runs CMD with a token that is not valid (in the environment).
with_bad_token() (
    export GH_TOKEN=$bad_token
    "$@"
)

writes_reset() { : >"$E2E_WRITES"; }
expect_no_writes() {
    [[ ! -s $E2E_WRITES ]] || fail "expected no write, got $(wc -l <"$E2E_WRITES")"
}

# Cleanup: tolerates failures, and goes from the newest thing to the oldest. What a failed
# command created without saying its number is found by the stamp of this run.
cleanup() {
    local code=$? p n l got
    trap - EXIT
    set +e
    echo "cleanup: removing what was created"
    for p in $({
        printf '%s\n' "$ensure_no" "$project_no"
        kanban list --closed 2>/dev/null |
            awk -F'\t' -v s="$stamp" 'index(tolower($2), "[e2e] ") == 1 && index($2, s) { print $1 }'
    } | grep . | sort -u); do
        kanban delete --project "$p" --yes >/dev/null 2>&1 ||
            echo "cleanup: could not delete project $p" >&2
    done
    n=$issue_no
    if [[ -z $n ]]; then
        n=$(issue list --state open --limit 0 2>/dev/null |
            awk -F'\t' -v s="$stamp" 'index($3, "[e2e] ") == 1 && index($3, s) { print $1 }')
    fi
    for p in $n; do
        issue close "$p" --reason not_planned >/dev/null 2>&1 ||
            echo "cleanup: could not close issue $p" >&2
    done
    for l in "$extra_label" "$label"; do
        got=0
        issue label delete "$l" >/dev/null 2>&1 || got=$?
        # 3: it was never created.
        ((got == 0 || got == 3)) || echo "cleanup: could not delete label $l" >&2
    done
    rm -rf "$tmp"
    if ((code == 0)); then
        echo "all steps passed"
    else
        echo "e2e.sh failed (exit $code)" >&2
    fi
    exit "$code"
}

# A gh in front of the real one that notes each call that writes (a GraphQL mutation, a
# request body or an explicit method). The token is never in the arguments.
E2E_REAL_GH=$(command -v gh) || {
    echo "e2e.sh: gh is not installed" >&2
    exit 5
}
tmp=$(mktemp -d)
trap cleanup EXIT
E2E_WRITES="$tmp/writes"
: >"$E2E_WRITES"
cat >"$tmp/gh" <<'SH'
#!/usr/bin/env bash
for a in "$@"; do
    case $a in
        query=mutation* | --input | -X)
            echo write >>"$E2E_WRITES"
            break
            ;;
    esac
done
exec "$E2E_REAL_GH" "$@"
SH
chmod +x "$tmp/gh"
export E2E_REAL_GH E2E_WRITES
PATH="$tmp:$PATH"

echo "e2e.sh: repository $repo, run $stamp"

# ---------------------------------------------------------------------------
# Accounts (nothing is created yet)
# ---------------------------------------------------------------------------

step "whoami: the account of the token and its scopes"
out=$(issue whoami) || fail "whoami failed"
login=${out%%$'\t'*}
scopes=",${out#*$'\t'},"
[[ -n $login ]] || fail "no login in: $out"
expect_text "$scopes" ",repo,"
expect_text "$scopes" ",project,"
out=$(issue whoami --json) || fail "whoami --json failed"
expect_text "$out" "\"login\":\"$login\""
expect_has "$out" '"scopes":\[[^]]*"repo"'
ok

step "permission of the account of the token, and of one that does not exist"
out=$(issue permission "$login") || fail "permission failed"
expect_has "$out" '^(admin|write)$'
out=$(issue permission "$nobody") || fail "permission of $nobody failed"
[[ $out == none ]] || fail "expected none for $nobody, got: $out"
ok

# ---------------------------------------------------------------------------
# Issues
# ---------------------------------------------------------------------------

step "create a label"
out=$(issue label create "$label" --color 0E8A16 --description "created by e2e.sh" --json) ||
    fail "label create failed"
expect_text "$out" "\"name\":\"$label\""
ok

step "label create --force changes the color"
out=$(issue label create "$label" --color D93F0B --force --json) || fail "label create --force failed"
expect_has "${out,,}" '"color":"d93f0b"'
ok

step "label list shows the label with its new color"
# The object of the label alone: the order of its keys is not part of the contract.
label_object() { issue label list --json | grep -o '{[^{}]*}' | grep -F "\"name\":\"$label\""; }
wait_for '"color":"[dD]93[fF]0[bB]"' label_object
ok

step "create an issue with the label"
issue_no=$(issue create --title "$title" --body "first body" --label "$label") ||
    fail "create failed"
[[ $issue_no =~ ^[0-9]+$ ]] || fail "expected an issue number, got: $issue_no"
out=$(issue view "$issue_no" --json) || fail "view failed"
expect_text "$out" "\"title\":\"$title\""
expect_text "$out" "\"$label\""
expect_has "$out" '"state":"open"'
ok

step "view of an issue that does not exist: exit 3"
expect_code 3 issue view 999999999
ok

step "a token that is not valid: exit 4"
expect_code 4 with_bad_token issue view "$issue_no"
ok

step "list --state open --limit 0 has the issue"
wait_for "^${issue_no}$(printf '\t')open$(printf '\t')$(re "$title")" issue list --state open --limit 0
ok

step "edit the issue"
out=$(issue edit "$issue_no" --title "$title edited" --body "second body" --json) ||
    fail "edit failed"
expect_text "$out" "\"title\":\"$title edited\""
expect_has "$out" '"body":"second body"'
ok

step "edit --add-label (a new label) and --remove-label"
issue edit "$issue_no" --add-label "$extra_label" >/dev/null || fail "add-label failed"
wait_for "\"$(re "$extra_label")\"" issue view "$issue_no" --json
expect_text "$OUT" "\"$label\""
issue edit "$issue_no" --remove-label "$extra_label" >/dev/null || fail "remove-label failed"
out=$(issue view "$issue_no" --json) || fail "view failed"
expect_text "$out" "\"$label\""
if grep -Fq -- "\"$extra_label\"" <<<"$out"; then fail "the label $extra_label should be gone"; fi
ok

step "comment on the issue, with --body and with --body-file -"
comment_id=$(issue comment "$issue_no" --body "[e2e] comment $stamp") || fail "comment failed"
[[ $comment_id =~ ^[0-9]+$ ]] || fail "expected a comment id, got: $comment_id"
stdin_id=$(printf '[e2e] stdin %s\nsecond "line"\n' "$stamp" | issue comment "$issue_no" --body-file -) ||
    fail "comment --body-file - failed"
[[ $stdin_id =~ ^[0-9]+$ ]] || fail "expected a comment id, got: $stdin_id"
ok

step "view --comments gives node_id and url"
wait_for "#issuecomment-${stdin_id}\"" issue view "$issue_no" --comments --json
expect_text "$OUT" "[e2e] comment $stamp"
expect_text "$OUT" "[e2e] stdin $stamp\\nsecond \\\"line\\\""
expect_has "$OUT" "#issuecomment-${comment_id}\""
node_id=$(gh api "repos/$repo/issues/comments/$comment_id" --jq .node_id) || fail "cannot read the node_id"
[[ -n $node_id ]] || fail "empty node_id"
expect_text "$OUT" "\"node_id\":\"$node_id\""
ok

step "comment-editors of an edited comment and of one never edited"
gh api -X PATCH "repos/$repo/issues/comments/$comment_id" -f body="[e2e] comment $stamp edited" --silent ||
    fail "cannot edit the comment"
wait_for "^$(re "$login")\$" issue comment-editors "$comment_id"
[[ $OUT == "$login" ]] || fail "expected only $login, got: $OUT"
out=$(issue comment-editors "$node_id" --json) || fail "comment-editors by node_id failed"
expect_text "$out" "\"id\":$comment_id,"
expect_text "$out" "\"editors\":[\"$login\"]"
out=$(issue comment-editors "$stdin_id") || fail "comment-editors failed"
[[ -z $out ]] || fail "expected no editor, got: $out"
ok

# ---------------------------------------------------------------------------
# Kanban: create and the columns
# ---------------------------------------------------------------------------

step "create a project with three columns"
project_no=$(kanban create --title "$project_title" \
    --column Backlog --column Doing --column Done) || fail "kanban create failed"
[[ $project_no =~ ^[0-9]+$ ]] || fail "expected a project number, got: $project_no"
wait_for '"name":"Backlog".*"name":"Doing".*"name":"Done"' kanban columns --project "$project_no" --json
ok

step "move the issue to Doing"
out=$(kanban move "$issue_no" --column Doing --project "$project_no" --json) ||
    fail "move failed"
expect_has "$out" "\"number\":${issue_no}[,}]"
expect_has "$out" '"column":"Doing"'
wait_for "\"number\":$issue_no," kanban items --column Doing --project "$project_no" --json
ok

step "rename the column: the card stays in it"
kanban column rename Doing "In work" --project "$project_no" >/dev/null ||
    fail "column rename failed"
wait_for "\"number\":$issue_no,[^}]*\"column\":\"In work\"" kanban items --project "$project_no" --json
wait_for "\"name\":\"In work\"[^]]*\"number\":$issue_no," kanban view --project "$project_no" --json
ok

step "columns set: the card stays in the kept column"
kanban columns set Backlog "In work" Review --project "$project_no" >/dev/null ||
    fail "columns set failed"
wait_for '"name":"Backlog".*"name":"In work".*"name":"Review"' kanban columns --project "$project_no" --json
if grep -q '"name":"Done"' <<<"$OUT"; then fail "the column Done should be gone"; fi
wait_for "\"number\":$issue_no,[^}]*\"column\":\"In work\"" kanban items --project "$project_no" --json
ok

step "ensure: same project, the column with a card stays at the end, a second run changes nothing"
# The title in upper case is the same project. "In work" is not asked for but has a card.
out=$(kanban ensure --title "${project_title^^}" --column Backlog --column Review:BLUE \
    --column Extra --json) || fail "ensure failed"
expect_has "$out" "\"number\":$project_no,"
expect_has "$out" '"name":"Backlog".*"name":"Review".*"color":"BLUE".*"name":"Extra".*"name":"In work"'
wait_for '"name":"Extra"' kanban columns --project "$project_no" --json
out=$(kanban ensure --title "$project_title" --column Backlog --column Review --json) ||
    fail "ensure without Extra failed"
expect_has "$out" '"name":"Backlog".*"name":"Review".*"color":"BLUE".*"name":"In work"'
if grep -q '"name":"Extra"' <<<"$out"; then fail "the empty column Extra should be gone"; fi
wait_for '"name":"Backlog".*"name":"Review".*"name":"In work"' kanban columns --project "$project_no" --json
again=$(kanban ensure --title "$project_title" --column Backlog --column Review --json) ||
    fail "second ensure failed"
[[ $again == "$out" ]] || fail "expected the same as before: $out, got: $again"
wait_for "\"number\":$issue_no,[^}]*\"column\":\"In work\"" kanban items --project "$project_no" --json
ok

# ---------------------------------------------------------------------------
# Kanban: ensure from nothing, and the cards
# ---------------------------------------------------------------------------

ensure_args=(--title "$ensure_title" --column Backlog:GRAY --column Doing:YELLOW --column Done:GREEN)
ensure_columns='"name":"Backlog","id":"[^"]*","color":"GRAY"[^}]*[}],[{]"name":"Doing","id":"[^"]*","color":"YELLOW"[^}]*[}],[{]"name":"Done","id":"[^"]*","color":"GREEN"[^}]*[}]]'

step "ensure of a new title: creates the project with its columns and colors"
writes_reset
out=$(kanban ensure "${ensure_args[@]}" --json) || fail "ensure failed"
[[ $out =~ ^\{\"number\":([0-9]+), ]] || fail "expected a project number in: $out"
ensure_no=${BASH_REMATCH[1]}
[[ $ensure_no != "$project_no" ]] || fail "expected another project than #$project_no"
expect_text "$out" "\"title\":\"$ensure_title\""
expect_has "$out" "\"columns\":\[[{]$ensure_columns"
[[ -s $E2E_WRITES ]] || fail "the writes of ensure were not noted: the check of no writes is useless"
first_ensure=$out
ok

step "ensure linked the project to the repository and created the board view"
[[ $first_ensure =~ \"id\":\"([^\"]+)\",\"title\" ]] || fail "no project id in: $first_ensure"
ensure_id=${BASH_REMATCH[1]}
project_links() {
    gh api graphql -f query='query($id: ID!) { node(id: $id) { ... on ProjectV2 {
  repositories(first: 20) { nodes { nameWithOwner } } views(first: 20) { nodes { name layout } } } } }' \
        -f id="$ensure_id" --jq '.data.node | (.repositories.nodes[] | "repo \(.nameWithOwner | ascii_downcase)"),
            (.views.nodes[] | "view \(.name) \(.layout)")'
}
wait_for "^repo $(re "${repo,,}")\$" project_links
wait_for '^view Kanban BOARD_LAYOUT$' project_links
ok

step "ensure again: writes nothing"
# Until the owner's list and the project show what the first run wrote.
wait_for "^${ensure_no}$(printf '\t')$(re "$ensure_title")" kanban list
wait_for '"name":"Backlog".*"name":"Doing","color":"YELLOW".*"name":"Done","color":"GREEN"' \
    kanban columns --project "$ensure_no" --json
writes_reset
out=$(kanban ensure "${ensure_args[@]}" --json) || fail "second ensure failed"
expect_no_writes
[[ $out == "$first_ensure" ]] || fail "expected the same as before: $first_ensure, got: $out"
ok

step "move of a card that is already in that column: writes nothing"
kanban move "$issue_no" --column Doing --project "$ensure_no" >/dev/null || fail "move failed"
wait_for "\"number\":$issue_no,[^}]*\"column\":\"Doing\"" kanban items --project "$ensure_no" --json
writes_reset
out=$(kanban move "$issue_no" --column doing --project "$ensure_no" --json) || fail "second move failed"
expect_has "$out" '"column":"Doing"'
expect_no_writes
ok

step "move to a column that does not exist: exit 3"
writes_reset
expect_code 3 kanban move "$issue_no" --column "No such column" --project "$ensure_no"
expect_no_writes
ok

# ---------------------------------------------------------------------------
# Issue status and close
# ---------------------------------------------------------------------------

# A repository may have no issue statuses: then `status` is exit 3, to read and to write.
step "status: to one that exists and to one that does not (3)"
got=0
out=$(issue status "$issue_no" 2>"$tmp/err") || got=$?
if ((got == 3)) && grep -q "issue statuses" "$tmp/err"; then
    echo "note: the repository has no issue statuses: $(<"$tmp/err")"
    target=""
    expect_code 3 issue status "$issue_no" "In progress"
else
    ((got == 0)) || fail "status failed ($got): $(<"$tmp/err")"
    available=$(sed -n 's/^available: //p' <<<"$out")
    [[ -n $available ]] || fail "no available statuses in: $out"
    # An open status: "In progress" if there is one, else the first.
    target=${available%%, *}
    if [[ ", $available, " == *", In progress, "* ]]; then target="In progress"; fi
    out=$(issue status "$issue_no" "$target" --json) || fail "status $target failed"
    expect_text "$out" "\"status\":\"$target\""
    wait_for "^status: $(re "$target")\$" issue status "$issue_no"
    expect_code 3 issue status "$issue_no" "[e2e] no such status"
fi
ok

step "items --state all gives the issue status"
if [[ -n $target ]]; then
    status_json="\"$(re "$target")\""
else
    status_json=null
fi
wait_for "\"number\":$issue_no,[^}]*\"issue_status\":$status_json" \
    kanban items --state all --project "$ensure_no" --json
ok

step "close the issue as completed"
out=$(issue close "$issue_no" --reason completed --json) || fail "close failed"
expect_has "$out" '"state":"closed"'
expect_has "$out" '"state_reason":"completed"'
# Both APIs have to show it closed before the next step: it would reopen an open one.
wait_for '"state":"closed"' issue view "$issue_no" --json
wait_for "\"number\":$issue_no," kanban items --state closed --project "$project_no" --json
ok

step "status --skip-closed on the closed issue writes nothing"
writes_reset
out=$(issue status "$issue_no" "${target:-In progress}" --skip-closed) || fail "status --skip-closed failed"
[[ -z $out ]] || fail "expected no output, got: $out"
out=$(issue status "$issue_no" "${target:-In progress}" --skip-closed --json) ||
    fail "status --skip-closed --json failed"
expect_has "$out" '"state":"closed".*"skipped":true'
expect_no_writes
ok

# The rest (delete the projects, close as not_planned, delete the labels) is the cleanup trap.
