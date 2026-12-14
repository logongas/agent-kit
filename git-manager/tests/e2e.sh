#!/usr/bin/env bash
# e2e.sh -- end-to-end test of git-manager.sh against the REAL GitHub.
#
# It is NOT run by `python3 -m unittest discover` (it is not a Python test). Run it by hand.
#
# Needs:
#   * a test repository you can push to (GIT_MANAGER_E2E_REPO=owner/repo), and
#   * a token that can write its contents (GIT_MANAGER_TOKEN).
#   * Optional: agent-sandbox.sh with `setup --check` at 0, for the --verificar of `close`.
#     Without it, those two steps verify with a plain command and it says so.
#
# It CREATES in that repository a base branch e2e-gm-<mark> (from the default branch) and
# the branches issue_999999_e2e_<mark> and issue_999998_e2e_<mark>, and DELETES them at the
# end, also when a step fails (trap on EXIT). Everything is run with --base e2e-gm-<mark>:
# the default branch, develop and the issues are not touched. All the local work is in a
# temporary folder: a clone, its worktrees and a second clone that plays somebody else.
#
# The git credentials of the person are not used: git gets its own HOME and configuration
# (no credential helpers), and the token only goes in the environment (GIT_CONFIG_*), never
# in argv, in a URL or in a file. A `git` in front of the real one checks that of
# git-manager.sh.
#
# Without GIT_MANAGER_E2E_REPO or without a token it prints how to run it and exits 0.
#
# Usage:
#   GIT_MANAGER_E2E_REPO=me/test GIT_MANAGER_TOKEN=ghp_xxx git-manager/tests/e2e.sh
set -euo pipefail

# ---------------------------------------------------------------------------
# Guard: nothing else runs without a repository and a token.
# ---------------------------------------------------------------------------

usage() {
    cat <<'TXT'
e2e.sh: end-to-end test against the real GitHub.

It needs a test repository you can push to and a token for it. It creates a base branch
e2e-gm-<mark> and two issue branches (999999 and 999998), and deletes them when it ends.

  GIT_MANAGER_E2E_REPO=me/test GIT_MANAGER_TOKEN=ghp_xxx git-manager/tests/e2e.sh
TXT
}

if (($#)); then
    case $1 in
        -h | --help)
            usage
            exit 0
            ;;
        *)
            echo "e2e.sh: unknown argument" >&2
            exit 2
            ;;
    esac
fi
if [[ -z ${GIT_MANAGER_E2E_REPO:-} || -z ${GIT_MANAGER_TOKEN:-} ]]; then
    echo "e2e.sh: skipped, GIT_MANAGER_E2E_REPO and GIT_MANAGER_TOKEN are required."
    usage
    exit 0
fi
if [[ $GIT_MANAGER_E2E_REPO != */* ]]; then
    echo "e2e.sh: GIT_MANAGER_E2E_REPO must be OWNER/REPO, got: $GIT_MANAGER_E2E_REPO" >&2
    exit 2
fi
# A shell variable from here on: only the calls that need the token get it.
token=$GIT_MANAGER_TOKEN
unset GIT_MANAGER_TOKEN GH_TOKEN GITHUB_TOKEN

here="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
gm_sh="$here/../git-manager.sh"
server="https://github.com"
url="$server/$GIT_MANAGER_E2E_REPO.git"
auth_key="http.$server/.extraheader"
# printf is a builtin: the token goes through a pipe, never through argv.
encoded=$(printf 'x-access-token:%s' "$token" | base64 | tr -d '\r\n')
# Not a token of anybody.
bad_token="ghp_000000000000000000000000000000000000"

mark="$(date +%Y%m%d%H%M%S)_$$"
base="e2e-gm-$mark"
slug="e2e_$mark"
branch="issue_999999_$slug"
other_branch="issue_999998_$slug"

# The sandbox is asked before HOME and the git configuration change.
sandbox=0
if command -v agent-sandbox.sh >/dev/null 2>&1 && agent-sandbox.sh setup --check; then
    sandbox=1
fi

# ---------------------------------------------------------------------------
# Isolation: nothing of the git of the person, so only the token can authenticate.
# ---------------------------------------------------------------------------

export E2E_REAL_HOME=$HOME
for name in GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_CONFIG GIT_CONFIG_PARAMETERS \
    GIT_CONFIG_COUNT GIT_ASKPASS SSH_ASKPASS ${!GIT_CONFIG_KEY_@} ${!GIT_CONFIG_VALUE_@} \
    ${!GIT_AUTHOR_@} ${!GIT_COMMITTER_@}; do
    unset "$name"
done

tmp=""
cloned=0

# rgit ARGS... -- the git of this script: the token only in the environment of this call,
# the same way git-manager.sh does it.
rgit() {
    local -x GIT_CONFIG_COUNT=3
    local -x GIT_CONFIG_KEY_0="$auth_key" GIT_CONFIG_VALUE_0=""
    local -x GIT_CONFIG_KEY_1="$auth_key" GIT_CONFIG_VALUE_1="Authorization: Basic $encoded"
    local -x GIT_CONFIG_KEY_2=credential.helper GIT_CONFIG_VALUE_2=""
    "$real_git" "$@"
}

redact() {
    local s=$1
    s=${s//"$token"/***}
    printf '%s' "${s//"$encoded"/***}"
}

current_step=""
fail() {
    echo "FAIL: $current_step${1:+ -- $(redact "$1")}" >&2
    exit 1
}
ok() { echo "ok: $current_step"; }
step() { current_step=$1; }

# Cleanup: tolerates failures. Only the three branches of this run are deleted in origin.
cleanup() {
    local code=$? refs ref
    trap - EXIT
    set +e
    if ((cloned)); then
        echo "cleanup: removing what was created"
        local -a patterns=("refs/heads/$base" "refs/heads/$branch*" "refs/heads/$other_branch*")
        if refs=$(rgit -C "$tmp/repo" ls-remote origin "${patterns[@]}"); then
            while read -r _ ref; do
                [[ -n $ref ]] || continue
                rgit -C "$tmp/repo" push --quiet origin --delete "$ref" ||
                    echo "cleanup: could not delete $ref in origin" >&2
            done <<<"$refs"
        fi
        if ! refs=$(rgit -C "$tmp/repo" ls-remote origin "${patterns[@]}") || [[ -n $refs ]]; then
            echo "cleanup: branches of this run may be left in origin ($base, $branch, $other_branch)" >&2
            ((code)) || code=1
        fi
    fi
    [[ -z $tmp ]] || rm -rf "$tmp"
    if ((code == 0)); then
        echo "all steps passed"
    else
        echo "e2e.sh failed (exit $code)" >&2
    fi
    exit "$code"
}

real_git=$(command -v git) || {
    echo "e2e.sh: git is not installed" >&2
    exit 5
}
tmp=$(mktemp -d)
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
tmp=$(cd "$tmp" && pwd -P)
repo="$tmp/repo"
other="$tmp/other"
wt="$tmp/repo-wt-$branch"
other_wt="$tmp/repo-wt-$other_branch"
mkdir "$tmp/home" "$tmp/bin" "$tmp/sandbox"

export HOME="$tmp/home" GIT_CONFIG_GLOBAL="$tmp/home/.gitconfig" GIT_CONFIG_NOSYSTEM=1
export GIT_TERMINAL_PROMPT=0
printf '[user]\n\tname = git-manager e2e\n\temail = e2e@example.invalid\n' >"$GIT_CONFIG_GLOBAL"

# A git in front of the real one, for git-manager.sh (rgit calls the real one). Of each
# call that carries the header in GIT_CONFIG_*, it notes the arguments, and whether the
# token or the header are among them.
cat >"$tmp/bin/git" <<'SH'
#!/usr/bin/env bash
header=""
for ((i = 0; i < ${GIT_CONFIG_COUNT:-0}; i++)); do
    v=GIT_CONFIG_VALUE_$i
    if [[ ${!v:-} == "Authorization: Basic "* ]]; then header=${!v##* }; fi
done
if [[ -n $header ]]; then
    printf '%s \n' "$*" >>"$E2E_GIT_CALLS"
    secret=$(printf '%s' "$header" | base64 -d)
    if [[ "$*" == *"$header"* || "$*" == *"${secret#*:}"* ]]; then
        echo leak >>"$E2E_GIT_LEAKS"
    fi
fi
exec "$E2E_REAL_GIT" "$@"
SH
chmod +x "$tmp/bin/git"
export E2E_REAL_GIT="$real_git" E2E_GIT_CALLS="$tmp/git-calls" E2E_GIT_LEAKS="$tmp/git-leaks"
: >"$E2E_GIT_CALLS"
: >"$E2E_GIT_LEAKS"
PATH="$tmp/bin:$PATH"

# The --verificar of `close`. The sandbox runs with the HOME and the git configuration of
# the person.
export E2E_SANDBOX="$tmp/sandbox"
# shellcheck disable=SC2016 # expanded by the `sh -c` of git-manager.sh
if ((sandbox)); then
    in_sandbox='env -u GIT_CONFIG_GLOBAL -u GIT_CONFIG_NOSYSTEM HOME="$E2E_REAL_HOME" agent-sandbox.sh exec --project "$GIT_MANAGER_WORKTREE"'
    verify_ok="$in_sandbox"' --output "$E2E_SANDBOX/ok" -- sh -c "test -f e2e.txt"'
    verify_fail="$in_sandbox"' --output "$E2E_SANDBOX/fail" -- sh -c "exit 1"'
else
    echo "WARNING: no agent-sandbox.sh ready ('setup --check'): close is verified without a sandbox" >&2
    verify_ok="true"
    verify_fail="exit 1"
fi

# ---------------------------------------------------------------------------
# Helpers of the steps
# ---------------------------------------------------------------------------

# gm CODE ARGS... -- runs git-manager.sh on the clone, with --base and --json; it has to
# exit with CODE. Its stdout is left in OUT and its stderr in ERR.
OUT=""
ERR=""
gm_token=$token
gm() {
    local want=$1 got=0
    shift
    OUT=$(GIT_MANAGER_TOKEN=$gm_token "$gm_sh" "$@" --repo "$repo" --base "$base" --json 2>"$tmp/err") || got=$?
    ERR=$(<"$tmp/err")
    printf '%s\n%s\n' "$OUT" "$ERR" >>"$tmp/output"
    ((got == want)) || fail "expected exit $want from 'git-manager.sh $*', got $got: $OUT $ERR"
}

expect_out() { [[ $OUT == "$1" ]] || fail "expected $1, got: $OUT"; }

# same GOT WANTED WHAT
same() { [[ $1 == "$2" ]] || fail "$3: expected '$2', got '$1'"; }

# remote_sha BRANCH -- the commit of BRANCH in origin, empty if it is not there.
remote_sha() {
    local out
    out=$(rgit -C "$repo" ls-remote origin "refs/heads/$1") || fail "ls-remote failed"
    printf '%s' "${out%%$'\t'*}"
}

head_of() { rgit -C "$1" rev-parse --verify HEAD; }

# commit DIR FILE TEXT -- writes TEXT in FILE and commits it in DIR.
commit() {
    printf '%s\n' "$3" >"$1/$2"
    rgit -C "$1" add -- "$2"
    rgit -C "$1" commit --quiet -m "e2e: $2 $3"
}

# somebody_commits BRANCH FILE TEXT -- the other clone commits on top of origin/BRANCH and
# pushes it.
somebody_commits() {
    rgit -C "$other" fetch --quiet origin
    rgit -C "$other" checkout --quiet -B "$1" "origin/$1"
    commit "$other" "$2" "$3"
    rgit -C "$other" push --quiet origin "HEAD:refs/heads/$1"
}

clean() { [[ -z $(rgit -C "$1" status --porcelain) ]] || fail "not clean: $1"; }

merging() {
    local file
    file=$(rgit -C "$1" rev-parse --path-format=absolute --git-path MERGE_HEAD)
    [[ -e $file ]]
}

echo "e2e.sh: repository $GIT_MANAGER_E2E_REPO, run $mark"

# ---------------------------------------------------------------------------
# Clones and temporary base branch
# ---------------------------------------------------------------------------

step "clone and check that without the token git cannot push"
rgit clone --quiet "$url" "$repo" || fail "clone failed"
default=$(rgit -C "$repo" symbolic-ref --short refs/remotes/origin/HEAD) || fail "no default branch"
# A dry run writes nothing. If it works, other credentials are around and the rest of the
# checks of the token would prove nothing.
if "$real_git" -C "$repo" push --dry-run --quiet origin "HEAD:refs/heads/$base" >/dev/null 2>&1; then
    fail "git can push without the token"
fi
ok

step "create the base branch $base from $default"
rgit -C "$repo" checkout --quiet --no-track -b "$base" "$default" || fail "cannot create $base"
cloned=1
rgit -C "$repo" push --quiet -u origin "$base" || fail "cannot push $base"
rgit clone --quiet "$url" "$other" || fail "second clone failed"
ok

# ---------------------------------------------------------------------------
# start, push, pull
# ---------------------------------------------------------------------------

step "start: the branch, its worktree and the branch in origin"
gm 0 start 999999 "$slug"
sha=$(head_of "$repo")
expect_out "{\"rama\":\"$branch\",\"worktree\":\"$wt\",\"sha\":\"$sha\",\"creada\":true}"
[[ -d $wt ]] || fail "no worktree: $wt"
same "$(remote_sha "$branch")" "$sha" "branch in origin"
for sub in fetch ls-remote push; do
    grep -Fq -- " $sub " "$E2E_GIT_CALLS" || fail "git $sub did not get the token in GIT_CONFIG_*"
done
ok

choque="choque_$mark.txt"

step "push of a commit of the worktree"
commit "$wt" "$choque" "issue"
sha=$(head_of "$wt")
gm 0 push 999999
expect_out "{\"rama\":\"$branch\",\"sha\":\"$sha\",\"subida\":true}"
same "$(remote_sha "$branch")" "$sha" "branch in origin"
ok

step "pull: fast forward to the commit of somebody else"
somebody_commits "$branch" "otro_$mark.txt" "from the other clone"
theirs=$(head_of "$other")
gm 0 pull 999999
expect_out "{\"rama\":\"$branch\",\"sha\":\"$theirs\",\"avanzada\":true}"
same "$(head_of "$wt")" "$theirs" "HEAD of the worktree"
ok

# ---------------------------------------------------------------------------
# update: conflicts, --continue and --abort
# ---------------------------------------------------------------------------

conflicts="{\"conflictos\":[\"$choque\"]}"

step "update with a conflict: exit 10"
somebody_commits "$base" "$choque" "base"
base_sha=$(head_of "$other")
gm 10 update 999999
expect_out "$conflicts"
merging "$wt" || fail "the merge is not half done"
grep -q '^<<<<<<< ' "$wt/$choque" || fail "no conflict block in $choque"
ok

step "update --continue after solving it: committed and pushed"
printf 'resolved\n' >"$wt/$choque"
gm 0 update 999999 --continue
sha=$(head_of "$wt")
expect_out "{\"fusionada\":true,\"sha\":\"$sha\"}"
same "$(remote_sha "$branch")" "$sha" "branch in origin"
rgit -C "$wt" merge-base --is-ancestor "$base_sha" "$sha" || fail "the base is not inside the issue"
clean "$wt"
ok

step "update --abort of another conflict: back to where it was, nothing pushed"
somebody_commits "$base" "$choque" "base again"
base_sha=$(head_of "$other")
commit "$wt" "$choque" "issue again"
head=$(head_of "$wt")
gm 10 update 999999
expect_out "$conflicts"
gm 0 update 999999 --abort
expect_out "{\"fusionada\":false,\"sha\":\"$head\"}"
same "$(head_of "$wt")" "$head" "HEAD of the worktree"
if merging "$wt"; then fail "the merge is still half done"; fi
clean "$wt"
same "$(remote_sha "$branch")" "$sha" "branch in origin"
ok

step "update again and solve it, so that the base is inside for close"
gm 10 update 999999
printf 'resolved again\n' >"$wt/$choque"
gm 0 update 999999 --continue
sha=$(head_of "$wt")
expect_out "{\"fusionada\":true,\"sha\":\"$sha\"}"
same "$(remote_sha "$branch")" "$sha" "branch in origin"
ok

# ---------------------------------------------------------------------------
# close
# ---------------------------------------------------------------------------

step "close: squash in the base, with --fichero and --verificar"
printf '%s\n' "$mark" >"$tmp/e2e.txt"
gm 0 close 999999 -m "e2e" --fichero "e2e.txt=$tmp/e2e.txt" --verificar "$verify_ok"
squash=$(remote_sha "$base")
[[ -n $squash && $squash != "$base_sha" ]] || fail "nothing was pushed to $base"
expect_out "{\"squash\":\"$squash\",\"rama\":\"$branch\",\"rama_remota_borrada\":true,\"base_local_actualizada\":true}"
rgit -C "$other" fetch --quiet origin
same "$(rgit -C "$other" log -1 --format=%P "$squash")" "$base_sha" "parents of the squash"
same "$(rgit -C "$other" log -1 --format=%s "$squash")" "e2e" "message of the squash"
same "$(rgit -C "$other" show "$squash:e2e.txt")" "$mark" "e2e.txt in the squash"
same "$(rgit -C "$other" show "$squash:$choque")" "resolved again" "$choque in the squash"
same "$(remote_sha "$branch")" "" "branch in origin"
same "$(head_of "$repo")" "$squash" "base of the main folder"
[[ ! -e $wt ]] || fail "the worktree is still there: $wt"
if rgit -C "$repo" rev-parse --verify --quiet "refs/heads/$branch" >/dev/null; then
    fail "the local branch is still there"
fi
if ((sandbox)); then
    grep -Eq '"command_exit_code": *0' "$E2E_SANDBOX/ok/result.json" || fail "the sandbox did not verify"
fi
ok

step "close with a verification that fails: exit 13, nothing pushed to the base"
gm 0 start 999998 "$slug"
commit "$other_wt" "falla_$mark.txt" "never in the base"
head=$(head_of "$other_wt")
gm 13 close 999998 -m "e2e" --verificar "$verify_fail"
[[ $ERR == *"failed with code 1"* ]] || fail "expected the code 1 of the verification: $ERR"
if ((sandbox)); then
    grep -Eq '"command_exit_code": *1' "$E2E_SANDBOX/fail/result.json" || fail "the sandbox did not run"
fi
same "$(remote_sha "$base")" "$squash" "$base in origin"
[[ -d $other_wt ]] || fail "the worktree is gone: $other_wt"
ok

step "remove"
gm 0 remove 999998
expect_out "{\"rama\":\"$other_branch\",\"sha\":\"$head\",\"rama_remota_borrada\":true}"
same "$(remote_sha "$other_branch")" "" "branch in origin"
[[ ! -e $other_wt ]] || fail "the worktree is still there: $other_wt"
ok

# ---------------------------------------------------------------------------
# Token
# ---------------------------------------------------------------------------

step "start with a token that is not valid: exit 4, nothing created"
gm_token=$bad_token
gm 4 start 999998 "${slug}_bad"
gm_token=$token
[[ ! -e ${other_wt}_bad ]] || fail "a worktree was created"
if rgit -C "$repo" rev-parse --verify --quiet "refs/heads/${other_branch}_bad" >/dev/null; then
    fail "a branch was created"
fi
same "$(remote_sha "${other_branch}_bad")" "" "branch in origin"
ok

step "the token is not in any argument of git, output or file (.git/config, URLs...)"
[[ ! -s $E2E_GIT_LEAKS ]] || fail "the token went in the arguments of git"
# The patterns go through a pipe: never through argv.
found=0
grep -rFq -f <(printf '%s\n%s\n' "$token" "$encoded") "$tmp" || found=$?
((found == 1)) || fail "the token is in a file of the temporary folder (grep: $found)"
ok

# The rest (delete the branches of this run in origin and the folder) is the cleanup trap.
