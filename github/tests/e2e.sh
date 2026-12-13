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
# It CREATES things in that account (a label, an issue with a comment, a project with
# columns) and DELETES them at the end, also when a step fails (trap on EXIT): the project
# is deleted, the issue is closed as not_planned (GitHub does not delete issues) and the
# label is deleted. Names are unique (timestamp and pid).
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
a label, an issue and a project in it, and deletes them when it ends.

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
label="e2e-label-$stamp"
title="e2e issue $stamp"
project_title="e2e project $stamp"

issue_no=""
project_no=""
label_created=0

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

# Cleanup: tolerates failures, and goes from the newest thing to the oldest.
cleanup() {
    local code=$?
    trap - EXIT
    set +e
    echo "cleanup: removing what was created"
    if [[ -n $project_no ]]; then
        kanban delete --project "$project_no" --yes >/dev/null 2>&1 ||
            echo "cleanup: could not delete project $project_no" >&2
    fi
    if [[ -n $issue_no ]]; then
        issue close "$issue_no" --reason not_planned >/dev/null 2>&1 ||
            echo "cleanup: could not close issue $issue_no" >&2
    fi
    if ((label_created)); then
        issue label delete "$label" >/dev/null 2>&1 ||
            echo "cleanup: could not delete label $label" >&2
    fi
    if ((code == 0)); then
        echo "all steps passed"
    else
        echo "e2e.sh failed (exit $code)" >&2
    fi
    exit "$code"
}
trap cleanup EXIT

echo "e2e.sh: repository $repo, run $stamp"

# ---------------------------------------------------------------------------
# Issues
# ---------------------------------------------------------------------------

step "create a label"
out=$(issue label create "$label" --color 0E8A16 --description "created by e2e.sh" --json) ||
    fail "label create failed"
label_created=1
expect_has "$out" "\"name\":\"$label\""
ok

step "label list shows the label"
out=$(issue label list --json) || fail "label list failed"
expect_has "$out" "\"name\":\"$label\""
ok

step "create an issue with the label"
issue_no=$(issue create --title "$title" --body "first body" --label "$label") ||
    fail "create failed"
[[ $issue_no =~ ^[0-9]+$ ]] || fail "expected an issue number, got: $issue_no"
out=$(issue view "$issue_no" --json) || fail "view failed"
expect_has "$out" "\"title\":\"$title\""
expect_has "$out" "\"labels\":\[[^]]*\"$label\""
expect_has "$out" '"state":"open"'
ok

step "edit the issue"
out=$(issue edit "$issue_no" --title "$title edited" --body "second body" --json) ||
    fail "edit failed"
expect_has "$out" "\"title\":\"$title edited\""
expect_has "$out" '"body":"second body"'
ok

step "comment on the issue"
comment_id=$(issue comment "$issue_no" --body "e2e comment $stamp") || fail "comment failed"
[[ $comment_id =~ ^[0-9]+$ ]] || fail "expected a comment id, got: $comment_id"
out=$(issue view "$issue_no" --comments --json) || fail "view --comments failed"
expect_has "$out" "e2e comment $stamp"
ok

# ---------------------------------------------------------------------------
# Kanban
# ---------------------------------------------------------------------------

step "create a project with three columns"
project_no=$(kanban create --title "$project_title" \
    --column Backlog --column Doing --column Done) || fail "kanban create failed"
[[ $project_no =~ ^[0-9]+$ ]] || fail "expected a project number, got: $project_no"
out=$(kanban columns --project "$project_no" --json) || fail "columns failed"
expect_has "$out" '"name":"Backlog".*"name":"Doing".*"name":"Done"'
ok

step "move the issue to Doing"
out=$(kanban move "$issue_no" --column Doing --project "$project_no" --json) ||
    fail "move failed"
expect_has "$out" "\"number\":${issue_no}[,}]"
expect_has "$out" '"column":"Doing"'
out=$(kanban items --column Doing --project "$project_no" --json) || fail "items failed"
expect_has "$out" "\"number\":$issue_no,"
ok

step "rename the column: the card stays in it"
kanban column rename Doing "In work" --project "$project_no" >/dev/null ||
    fail "column rename failed"
out=$(kanban items --project "$project_no" --json) || fail "items failed"
expect_has "$out" "\"number\":$issue_no,[^}]*\"column\":\"In work\""
out=$(kanban view --project "$project_no" --json) || fail "view failed"
expect_has "$out" "\"name\":\"In work\"[^]]*\"number\":$issue_no,"
ok

step "columns set: the card stays in the kept column"
kanban columns set Backlog "In work" Review --project "$project_no" >/dev/null ||
    fail "columns set failed"
out=$(kanban columns --project "$project_no" --json) || fail "columns failed"
expect_has "$out" '"name":"Backlog".*"name":"In work".*"name":"Review"'
if grep -q '"name":"Done"' <<<"$out"; then fail "the column Done should be gone"; fi
out=$(kanban items --project "$project_no" --json) || fail "items failed"
expect_has "$out" "\"number\":$issue_no,[^}]*\"column\":\"In work\""
ok

step "ensure: same project, the column with a card stays at the end, a second run changes nothing"
# The title in upper case is the same project. "In work" is not asked for but has a card.
out=$(kanban ensure --title "${project_title^^}" --column Backlog --column Review:BLUE \
    --column Extra --json) || fail "ensure failed"
expect_has "$out" "\"number\":$project_no,"
expect_has "$out" '"name":"Backlog".*"name":"Review".*"color":"BLUE".*"name":"Extra".*"name":"In work"'
out=$(kanban ensure --title "$project_title" --column Backlog --column Review --json) ||
    fail "ensure without Extra failed"
expect_has "$out" '"name":"Backlog".*"name":"Review".*"color":"BLUE".*"name":"In work"'
if grep -q '"name":"Extra"' <<<"$out"; then fail "the empty column Extra should be gone"; fi
again=$(kanban ensure --title "$project_title" --column Backlog --column Review --json) ||
    fail "second ensure failed"
[[ $again == "$out" ]] || fail "expected the same as before: $out, got: $again"
out=$(kanban items --project "$project_no" --json) || fail "items failed"
expect_has "$out" "\"number\":$issue_no,[^}]*\"column\":\"In work\""
ok

step "close the issue"
out=$(issue close "$issue_no" --json) || fail "close failed"
expect_has "$out" '"state":"closed"'
out=$(kanban items --state closed --project "$project_no" --json) || fail "items failed"
expect_has "$out" "\"number\":$issue_no,"
ok

# The rest (delete the project, close as not_planned, delete the label) is the cleanup trap.
