# shellcheck shell=bash disable=SC2034
# common.sh -- shared code of git-manager.sh.
#
# This file is meant to be SOURCED, never run. A command does:
#
#   set -euo pipefail
#   root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"   # the folder of the command
#   GMC_CMD="git-manager.sh"             # optional; defaults to the basename of $0
#   source "$root/lib/common.sh"
#
#   gmc_parse_global "$@"                # global options out of the arguments
#   set -- ${GMC_ARGS[@]+"${GMC_ARGS[@]}"}
#   ... (help: GMC_HELP=1; own usage checks) ...
#   gmc_init                             # git requirements, main folder, base, token
#   gmc_require_worktree "$n"            # GMC_WORKTREE and GMC_BRANCH of an issue
#   gmc_fetch
#
# Conventions
#   * Everything public starts with gmc_ (functions) or GMC_ (variables).
#   * The library does not rely on `set -e` inside its functions, so it also
#     works when a function is called in an `if` or after `||`.
#   * Fatal errors (gmc_die and friends) print "<GMC_CMD>: error: <message>" on
#     stderr and `exit` with the code. Inside `$(...)` the exit only leaves the
#     subshell; the code reaches the caller as the status of the assignment
#     (`x=$(...)`, not `local x=$(...)`).
#   * With `set -u` and bash < 4.4, expand a possibly empty array as
#     ${arr[@]+"${arr[@]}"}.
#   * Every git call goes through gmc_git (directly or with gmc_call, gmc_call_to,
#     gmc_call_z, gmc_run or gmc_remote): it is what sets the locale and the token.
#
# Exit codes (also GMC_E_* constants): 0 ok, 1 unclassified git error, 2 usage,
# 3 not found, 4 authentication or permissions, 5 missing requirement,
# 10 conflicts, 11 the base branch is not inside the issue, 12 origin has moved,
# 13 the verification failed, 14 nothing to merge, 15 the worktree is not clean,
# 16 the published squash differs from the issue.
#
# The token never goes to argv or to a file written by this code, only to the
# environment of the git calls, and every message passes through gmc_redact.
# Whatever git runs in those calls (the local hooks, filters, merge drivers...)
# inherits that environment, with the authorization header in GIT_CONFIG_*.

if [[ -n ${GMC_LOADED:-} ]]; then
    return 0
fi
GMC_LOADED=1

if ((BASH_VERSINFO[0] < 4)); then
    printf '%s: error: bash 4 or later is required (this is bash %s)\n' "${0##*/}" "$BASH_VERSION" >&2
    exit 5
fi

readonly GMC_E_ERROR=1 GMC_E_USAGE=2 GMC_E_NOTFOUND=3 GMC_E_AUTH=4 GMC_E_REQUIREMENT=5
readonly GMC_E_CONFLICT=10 GMC_E_BASE_MISSING=11 GMC_E_ORIGIN_MOVED=12 GMC_E_VERIFY=13
readonly GMC_E_NOTHING=14 GMC_E_DIRTY=15 GMC_E_MISMATCH=16
readonly GMC_MIN_GIT_MAJOR=2 GMC_MIN_GIT_MINOR=38 # git merge-tree --write-tree
readonly GMC_DEFAULT_BASE=develop

# Name used in error messages ("<GMC_CMD>: error: ...").
GMC_CMD="${GMC_CMD:-${0##*/}}"

# Variables inherited from a hook, an alias or a `rebase -x` that would point git
# at another repository. The configuration ones (GIT_CONFIG_COUNT and friends)
# stay: they may carry the credentials of the caller.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY \
    GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE GIT_PREFIX GIT_IMPLICIT_WORK_TREE \
    GIT_GRAFT_FILE GIT_SHALLOW_FILE GIT_NO_REPLACE_OBJECTS GIT_REPLACE_REF_BASE GIT_CONFIG

# The token variable is taken out of the environment at once, so that no child
# process inherits it. That does not keep the token from what git itself runs:
# the hooks get the header built from it (see gmc_git).
GMC_ENV_TOKEN=${GIT_MANAGER_TOKEN:-}
unset GIT_MANAGER_TOKEN

# Filled in by gmc_parse_global.
GMC_ARGS=()
GMC_REPO_OPT=""
GMC_BASE_OPT=""
GMC_TOKEN_OPT=""
GMC_JSON=0
GMC_HELP=0
# Filled in by gmc_init.
GMC_REPO=""
GMC_BASE=""
GMC_TOKEN=""
GMC_AUTH_KEY=""
GMC_AUTH_VALUE=""
# Filled in by the functions below.
GMC_ORIGIN_URL=""
GMC_WT_PATHS=()
GMC_WT_BRANCHES=()
GMC_WT_BARE=0
GMC_WORKTREE=""
GMC_BRANCH=""
GMC_NUMBER=""
GMC_SHA=""
GMC_PUSHED=0
GMC_FOLDER=""
GMC_OUT=""
GMC_ITEMS=()
GMC_TREE=""
GMC_CONFLICTED=()
declare -A GMC_UNMERGED=() GMC_SIDES=()
GMC_ERR=""
GMC_RC=0
GMC_WHAT=""
GMC_VAL=""
GMC_SHIFT=0

# ---------------------------------------------------------------------------
# Messages and errors
# ---------------------------------------------------------------------------

# gmc_redact TEXT -- prints TEXT with the token (also as it goes in the header)
# and the credentials of any URL replaced by ***.
gmc_redact() {
    local s=$1 t re='(://)[^/@[:space:]'\'']+@' out=""
    for t in "$GMC_TOKEN" "$GMC_TOKEN_OPT" "$GMC_ENV_TOKEN" "${GMC_AUTH_VALUE##* }"; do
        if [[ -n $t ]]; then
            s=${s//"$t"/***}
        fi
    done
    while [[ $s =~ $re ]]; do
        out+=${s%%"${BASH_REMATCH[0]}"*}"://***@"
        s=${s#*"${BASH_REMATCH[0]}"}
    done
    printf '%s' "$out$s"
}

# gmc_warn MESSAGE... -- prints "<cmd>: warning: <message>" on stderr.
gmc_warn() {
    local msg
    msg=$(gmc_redact "$*")
    printf '%s: warning: %s\n' "$GMC_CMD" "$msg" >&2
}

# gmc_error MESSAGE... -- prints "<cmd>: error: <message>" on stderr (no exit).
gmc_error() {
    local msg
    msg=$(gmc_redact "$*")
    printf '%s: error: %s\n' "$GMC_CMD" "$msg" >&2
}

# gmc_die CODE MESSAGE... -- prints the error and exits with CODE.
gmc_die() {
    local code=$1
    shift
    gmc_error "$@"
    exit "$code"
}

# gmc_usage_error MESSAGE... -- exit 2.
gmc_usage_error() {
    gmc_die "$GMC_E_USAGE" "$@"
}

# ---------------------------------------------------------------------------
# Requirements
# ---------------------------------------------------------------------------

# gmc_require_git -- git in the PATH, version 2.38 or later; else exit 5.
gmc_require_git() {
    local out major minor wanted="${GMC_MIN_GIT_MAJOR}.${GMC_MIN_GIT_MINOR}"
    if ! command -v git >/dev/null 2>&1; then
        gmc_die "$GMC_E_REQUIREMENT" "git is not installed; version $wanted or later is required"
    fi
    out=$(git --version 2>/dev/null) || out=""
    if [[ ! $out =~ ([0-9]+)\.([0-9]+) ]]; then
        gmc_die "$GMC_E_REQUIREMENT" "cannot read the version of git; version $wanted or later is required"
    fi
    major=${BASH_REMATCH[1]}
    minor=${BASH_REMATCH[2]}
    if ((10#$major < GMC_MIN_GIT_MAJOR || (10#$major == GMC_MIN_GIT_MAJOR && 10#$minor < GMC_MIN_GIT_MINOR))); then
        gmc_die "$GMC_E_REQUIREMENT" "git $major.$minor is too old; version $wanted or later is required"
    fi
}

# ---------------------------------------------------------------------------
# Options
# ---------------------------------------------------------------------------

# gmc_parse_global ARGS... -- takes --repo, --base, --token, --json and
# -h/--help out of ARGS, in any position, as `--opt value` or `--opt=value`.
# Sets GMC_ARGS (the remaining arguments, in order), GMC_REPO_OPT, GMC_BASE_OPT,
# GMC_TOKEN_OPT, GMC_JSON and GMC_HELP. A `--` stops the search: it and
# everything after it stay in GMC_ARGS untouched.
gmc_parse_global() {
    GMC_ARGS=()
    GMC_REPO_OPT=""
    GMC_BASE_OPT=""
    GMC_TOKEN_OPT=""
    GMC_JSON=0
    GMC_HELP=0
    local opt
    while (($# > 0)); do
        case $1 in
            --)
                GMC_ARGS+=("$@")
                break
                ;;
            --repo | --base | --token)
                opt=$1
                if (($# < 2)) || [[ $2 == -* ]]; then
                    gmc_usage_error "option $opt requires a value"
                fi
                gmc_set_global "$opt" "$2"
                shift 2
                ;;
            --repo=* | --base=* | --token=*)
                gmc_set_global "${1%%=*}" "${1#*=}"
                shift
                ;;
            --json)
                GMC_JSON=1
                shift
                ;;
            -h | --help)
                GMC_HELP=1
                shift
                ;;
            *)
                GMC_ARGS+=("$1")
                shift
                ;;
        esac
    done
}

# gmc_set_global OPTION VALUE -- internal helper of gmc_parse_global.
gmc_set_global() {
    if [[ -z $2 ]]; then
        gmc_usage_error "option $1 requires a non-empty value"
    fi
    case $1 in
        --repo) GMC_REPO_OPT=$2 ;;
        --base) GMC_BASE_OPT=$2 ;;
        --token) GMC_TOKEN_OPT=$2 ;;
    esac
}

# gmc_opt_value ARGS... -- for the option parsers of the subcommands. $1 is an
# option (`-m`, `--fichero` or `--fichero=a=b`); ARGS are the arguments from it
# on. Sets GMC_VAL to its value and GMC_SHIFT to how many arguments it used (1
# or 2), or exits 2 if the value is missing. Typical use:
#   -m) gmc_opt_value "$@"; message=$GMC_VAL; shift "$GMC_SHIFT" ;;
gmc_opt_value() {
    case $1 in
        --*=*)
            GMC_VAL=${1#*=}
            GMC_SHIFT=1
            ;;
        *)
            if (($# < 2)); then
                gmc_usage_error "option $1 requires a value"
            fi
            GMC_VAL=$2
            GMC_SHIFT=2
            ;;
    esac
}

# gmc_parse_number VALUE -- sets GMC_NUMBER, or exits 2 if VALUE is not an issue
# number. (The digits are listed: in a UTF-8 locale a range matches others.)
gmc_parse_number() {
    if [[ ! $1 =~ ^[123456789][0123456789]*$ ]]; then
        gmc_usage_error "invalid issue number: $1"
    fi
    GMC_NUMBER=$1
}

# ---------------------------------------------------------------------------
# Calling git
# ---------------------------------------------------------------------------

# gmc_git ARGS... -- runs git in the main folder (an absolute -C in ARGS goes to
# another one, such as a worktree), with LC_ALL=C and, if there is a token, its
# header in GIT_CONFIG_*. Stdin, stdout, stderr and the exit code are those of
# git. The variables are local to this call, but git passes its environment on:
# the hooks it runs (pre-push, commit-msg, post-checkout...), filters and merge
# drivers see the header too. The rest of the children of the command do not.
# Its stderr is not redacted: for anything that ends in a message use gmc_call.
gmc_git() {
    local -x LC_ALL=C
    if [[ -n $GMC_AUTH_KEY ]]; then
        local n=0
        if [[ ${GIT_CONFIG_COUNT:-} =~ ^[0-9]+$ ]]; then
            n=$GIT_CONFIG_COUNT
        fi
        # The empty values drop the headers and credential helpers configured
        # before: with a token, git must never fall back to other credentials.
        local -x "GIT_CONFIG_KEY_$n=$GMC_AUTH_KEY" "GIT_CONFIG_VALUE_$n="
        local -x "GIT_CONFIG_KEY_$((n + 1))=$GMC_AUTH_KEY" "GIT_CONFIG_VALUE_$((n + 1))=$GMC_AUTH_VALUE"
        local -x "GIT_CONFIG_KEY_$((n + 2))=credential.helper" "GIT_CONFIG_VALUE_$((n + 2))="
        local -x GIT_CONFIG_COUNT=$((n + 3))
        local -x GIT_TERMINAL_PROMPT=0 GIT_ASKPASS="" GIT_TRACE_REDACT=1
    elif [[ -n $GMC_TOKEN ]]; then
        local -x GIT_TERMINAL_PROMPT=0
    fi
    git ${GMC_REPO:+-C "$GMC_REPO"} "$@"
}

# gmc_call ARGS... -- gmc_git that keeps the result, without printing or
# exiting. Sets GMC_OUT (stdout, without trailing newlines; NULs are lost, so
# read `-z` outputs straight from gmc_git), GMC_ERR (stderr, redacted), GMC_RC
# (the exit code of git) and GMC_WHAT (the git subcommand). Returns GMC_RC.
gmc_call() {
    gmc_call_to "" "$@"
}

# gmc_temp -- creates a temporary file and prints its path.
gmc_temp() {
    mktemp "${TMPDIR:-/tmp}/gmc.XXXXXX" || gmc_die "$GMC_E_ERROR" "cannot create a temporary file"
}

# gmc_call_to FILE ARGS... -- gmc_call with the stdout in FILE, byte for byte,
# leaving GMC_OUT empty. An empty FILE is gmc_call.
gmc_call_to() {
    local file=$1 errfile rc=0 i
    shift
    GMC_OUT=""
    GMC_ERR=""
    GMC_RC=0
    GMC_WHAT=""
    for ((i = 1; i <= $#; i++)); do
        case ${!i} in
            -C | -c) i=$((i + 1)) ;;
            -*) ;;
            *)
                GMC_WHAT=${!i}
                break
                ;;
        esac
    done
    errfile=$(gmc_temp) || exit
    if [[ -n $file ]]; then
        gmc_git "$@" >"$file" 2>"$errfile" || rc=$?
    else
        GMC_OUT=$(gmc_git "$@" 2>"$errfile") || rc=$?
    fi
    GMC_ERR=$(gmc_redact "$(<"$errfile")")
    rm -f "$errfile"
    GMC_RC=$rc
    return "$rc"
}

# gmc_call_z ARGS... -- gmc_call for a `-z` output: its NUL terminated items go
# to the array GMC_ITEMS.
gmc_call_z() {
    local out item rc=0
    GMC_ITEMS=()
    out=$(gmc_temp) || exit
    gmc_call_to "$out" "$@" || rc=$?
    while IFS= read -r -d '' item; do
        GMC_ITEMS+=("$item")
    done <"$out"
    rm -f "$out"
    return "$rc"
}

# gmc_die_git [CODE] -- prints the failure of the last gmc_call and exits with
# CODE (1 by default).
gmc_die_git() {
    gmc_die "${1:-$GMC_E_ERROR}" "git ${GMC_WHAT} failed: ${GMC_ERR:-exit code $GMC_RC}"
}

# gmc_run ARGS... -- gmc_call for a local git command that must work: else
# exit 1. The output stays in GMC_OUT.
gmc_run() {
    gmc_call "$@" || gmc_die_git
}

# gmc_remote_code TEXT -- prints the exit code for the stderr of a failed git
# command that talks to origin: 4 for authentication, permissions or network,
# else 1.
gmc_remote_code() {
    local lc=${1,,} pattern
    for pattern in "authentication failed" "could not read username" "could not read password" \
        "terminal prompts disabled" "permission denied" "could not read from remote repository" \
        "does not appear to be a git repository" "repository not found" "unable to access" \
        "could not resolve host" "the requested url returned error" "connection refused" \
        "connection timed out" "operation timed out" "host key verification failed" \
        "rpc failed" "early eof" "the remote end hung up unexpectedly"; do
        if [[ $lc == *"$pattern"* ]]; then
            printf '%s' "$GMC_E_AUTH"
            return 0
        fi
    done
    printf '%s' "$GMC_E_ERROR"
}

# gmc_remote ARGS... -- gmc_run for a git command that talks to origin: a failure
# of authentication or network exits 4.
gmc_remote() {
    gmc_call "$@" || gmc_die_git "$(gmc_remote_code "$GMC_ERR")"
}

# ---------------------------------------------------------------------------
# Main folder, base branch and token
# ---------------------------------------------------------------------------

# gmc_list_worktrees [DIR] -- fills GMC_WT_PATHS and GMC_WT_BRANCHES (without
# refs/heads/, "" if detached) with the worktrees of the repository of DIR (by
# default the one of GMC_REPO). Index 0 is the main folder; GMC_WT_BARE=1 if it
# is a bare repository.
gmc_list_worktrees() {
    local field i=-1
    GMC_WT_PATHS=()
    GMC_WT_BRANCHES=()
    GMC_WT_BARE=0
    while IFS= read -r -d '' field; do
        case $field in
            "worktree "*)
                i=$((i + 1))
                GMC_WT_PATHS[i]=${field#worktree }
                GMC_WT_BRANCHES[i]=""
                ;;
            "branch "*)
                field=${field#branch }
                GMC_WT_BRANCHES[i]=${field#refs/heads/}
                ;;
            bare)
                if ((i == 0)); then
                    GMC_WT_BARE=1
                fi
                ;;
        esac
    done < <(gmc_git ${1:+-C "$1"} worktree list --porcelain -z)
    if ((i < 0)); then
        gmc_die "$GMC_E_ERROR" "cannot list the worktrees of the repository"
    fi
}

# gmc_resolve_repo -- sets GMC_REPO to the main folder of the repository of
# --repo or of the current folder (the first entry of `git worktree list`), so
# it can be run from a worktree. Exit 3 if there is no repository there.
gmc_resolve_repo() {
    local dir=${GMC_REPO_OPT:-.}
    GMC_REPO=""
    if [[ ! -d $dir ]]; then
        gmc_die "$GMC_E_NOTFOUND" "folder not found: $dir"
    fi
    dir=$(cd -- "$dir" && pwd) || gmc_die "$GMC_E_NOTFOUND" "cannot enter the folder: $dir"
    if ! gmc_call -C "$dir" rev-parse --git-dir; then
        gmc_die "$GMC_E_NOTFOUND" "not a git repository: $dir ($GMC_ERR)"
    fi
    gmc_list_worktrees "$dir"
    if ((GMC_WT_BARE)); then
        gmc_die "$GMC_E_NOTFOUND" "a bare repository has no main folder: ${GMC_WT_PATHS[0]}"
    fi
    GMC_REPO=${GMC_WT_PATHS[0]}
}

# gmc_config_base FOLDER -- prints ramaPrincipalDesarrollo of the agents.config.json of
# FOLDER, or nothing if there is no file or it does not have it. The value is not checked.
gmc_config_base() {
    local base config="$1/agents.config.json"
    if [[ ! -f $config ]]; then
        return 0
    fi
    base=$(sed -n 's/.*"ramaPrincipalDesarrollo"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$config") ||
        gmc_die "$GMC_E_ERROR" "cannot read $config"
    printf '%s' "${base%%$'\n'*}"
}

# gmc_is_branch_name NAME -- true if NAME is valid as the name of a branch.
gmc_is_branch_name() {
    [[ $1 != -* ]] && gmc_git check-ref-format "refs/heads/$1"
}

# gmc_resolve_base -- sets GMC_BASE: --base, else ramaPrincipalDesarrollo of the
# agents.config.json of the main folder, else develop.
gmc_resolve_base() {
    local base=$GMC_BASE_OPT
    if [[ -z $base ]]; then
        base=$(gmc_config_base "$GMC_REPO") || exit
    fi
    base=${base:-$GMC_DEFAULT_BASE}
    if ! gmc_is_branch_name "$base"; then
        gmc_usage_error "invalid base branch: $base"
    fi
    GMC_BASE=$base
}

# gmc_resolve_token -- sets GMC_TOKEN (--token, else GIT_MANAGER_TOKEN, else
# nothing: the git credentials of the person are used). With a token and an
# http(s) origin, sets GMC_AUTH_KEY and GMC_AUTH_VALUE for gmc_git.
gmc_resolve_token() {
    local url user=x-access-token scheme host encoded
    local re='^([Hh][Tt][Tt][Pp][Ss]?)://([^/]*@)?([^/@]+)(/|$)'
    GMC_AUTH_KEY=""
    GMC_AUTH_VALUE=""
    GMC_TOKEN=${GMC_TOKEN_OPT:-$GMC_ENV_TOKEN}
    if [[ -z $GMC_TOKEN ]]; then
        return 0
    fi
    if [[ $GMC_TOKEN == *[[:space:][:cntrl:]]* ]]; then
        gmc_usage_error "the token has spaces or control characters"
    fi
    url=$(gmc_git remote get-url origin 2>/dev/null) || return 0
    if [[ ! $url =~ $re ]]; then
        gmc_warn "the token is not used: origin is not an http(s) URL"
        return 0
    fi
    scheme=${BASH_REMATCH[1],,}
    host=${BASH_REMATCH[3]}
    if [[ ${host,,} == *gitlab* ]]; then
        user=oauth2 # not checked against a real GitLab
    fi
    # printf is a builtin: the token goes through a pipe, never through argv.
    encoded=$(printf '%s:%s' "$user" "$GMC_TOKEN" | base64 | tr -d '\r\n') ||
        gmc_die "$GMC_E_REQUIREMENT" "cannot encode the token: base64 is required"
    GMC_AUTH_KEY="http.$scheme://$host/.extraheader"
    GMC_AUTH_VALUE="Authorization: Basic $encoded"
}

# gmc_init -- requirements, then main folder, base branch and token. Run it after
# the parsing of the arguments and after handling --help.
gmc_init() {
    gmc_require_git
    gmc_resolve_repo
    gmc_resolve_base
    gmc_resolve_token
}

# ---------------------------------------------------------------------------
# The worktree of an issue
# ---------------------------------------------------------------------------

# gmc_has_number NAME N -- true if NAME has the number N on its own, with no
# digit stuck to it (issue 12: issue_12_x and fix-12, not issue_123 or v2012).
gmc_has_number() {
    local re="(^|[^0123456789])$2([^0123456789]|\$)"
    [[ $1 =~ $re ]]
}

# gmc_find_worktree N -- looks for the worktree of issue N: among all but the
# main folder, the one with N on its own both in the name of its folder and in
# that of its branch. A branch issue_M_... is only of issue M, whatever numbers
# its slug has. Sets GMC_WORKTREE and GMC_BRANCH and returns 0; with none
# returns 3 without a message (call it in an `if` or after `||`); with several,
# exits 2 listing them. The folder of a worktree deleted by hand may be missing.
gmc_find_worktree() {
    local n=$1 i path branch count=0 list=""
    GMC_WORKTREE=""
    GMC_BRANCH=""
    gmc_list_worktrees
    for ((i = 1; i < ${#GMC_WT_PATHS[@]}; i++)); do
        path=${GMC_WT_PATHS[i]}
        branch=${GMC_WT_BRANCHES[i]}
        if [[ $branch =~ ^issue_([0123456789]+)_ && ${BASH_REMATCH[1]} != "$n" ]]; then
            continue
        fi
        if [[ -n $branch ]] && gmc_has_number "${path##*/}" "$n" && gmc_has_number "$branch" "$n"; then
            count=$((count + 1))
            list+="${list:+, }$path ($branch)"
            GMC_WORKTREE=$path
            GMC_BRANCH=$branch
        fi
    done
    if ((count > 1)); then
        GMC_WORKTREE=""
        GMC_BRANCH=""
        gmc_usage_error "several worktrees for issue $n: $list"
    fi
    if ((count == 0)); then
        return "$GMC_E_NOTFOUND"
    fi
}

# gmc_require_worktree N -- like gmc_find_worktree, but with none exits 3.
gmc_require_worktree() {
    gmc_find_worktree "$1" || gmc_die "$GMC_E_NOTFOUND" "no worktree for issue $1"
}

# ---------------------------------------------------------------------------
# Refs and state
# ---------------------------------------------------------------------------

# gmc_require_origin -- sets GMC_ORIGIN_URL; exit 3 without an origin remote.
gmc_require_origin() {
    gmc_call remote get-url origin || gmc_die "$GMC_E_NOTFOUND" "the repository has no origin remote"
    GMC_ORIGIN_URL=$GMC_OUT
}

# gmc_fetch -- brings origin, dropping the remote branches that are gone. The
# refspec is explicit: with a narrower one in the clone (--single-branch),
# origin/<base> or the branch of an issue would stay old, or not exist. Its "+"
# only lets the copies of origin follow it, as in any clone; nothing is forced.
gmc_fetch() {
    gmc_require_origin
    gmc_remote fetch --quiet --prune origin "+refs/heads/*:refs/remotes/origin/*"
}

# gmc_ref_sha REF -- sets GMC_SHA to the commit of REF and returns 0; if it does
# not exist, leaves it empty and returns 1.
gmc_ref_sha() {
    GMC_SHA=""
    gmc_call rev-parse --verify --quiet --end-of-options "$1^{commit}" || return 1
    GMC_SHA=$GMC_OUT
}

# gmc_require_base -- exit 3 if origin/<base> does not exist (fetch before).
gmc_require_base() {
    gmc_ref_sha "refs/remotes/origin/$GMC_BASE" ||
        gmc_die "$GMC_E_NOTFOUND" "the base branch is not in origin: $GMC_BASE"
}

# gmc_remote_sha BRANCH -- asks origin (ls-remote) and sets GMC_SHA to the commit
# of BRANCH, empty if origin does not have it.
gmc_remote_sha() {
    local line ref="refs/heads/$1"
    GMC_SHA=""
    gmc_remote ls-remote origin "$ref"
    # The pattern of ls-remote matches the end of the ref: compare the whole name.
    while IFS= read -r line; do
        if [[ ${line#*$'\t'} == "$ref" ]]; then
            GMC_SHA=${line%%$'\t'*}
        fi
    done <<<"$GMC_OUT"
}

# gmc_is_ancestor A B -- true if the commit A is an ancestor of B (or B itself).
# Both must exist: any other failure exits 1.
gmc_is_ancestor() {
    gmc_call merge-base --is-ancestor "$1" "$2" && return 0
    if ((GMC_RC != 1)); then
        gmc_die_git
    fi
    return 1
}

# gmc_is_clean DIR -- true if the working tree of DIR has no changes, staged or
# not, and no untracked files.
gmc_is_clean() {
    gmc_run -C "$1" status --porcelain --untracked-files=normal
    [[ -z $GMC_OUT ]]
}

# gmc_was_pushed BRANCH -- true if the upstream of BRANCH is the branch of the
# same name in origin: if origin does not have it, it was deleted there.
gmc_was_pushed() {
    gmc_call config --get "branch.$1.remote" || return 1
    [[ $GMC_OUT == origin ]] || return 1
    gmc_call config --get "branch.$1.merge" || return 1
    [[ $GMC_OUT == "refs/heads/$1" ]]
}

# gmc_set_upstream BRANCH -- makes BRANCH track the branch of the same name in
# origin. It writes the configuration itself: `branch --set-upstream-to` fails if
# the fetch refspec of the clone does not cover that branch.
gmc_set_upstream() {
    gmc_run config "branch.$1.remote" origin
    gmc_run config "branch.$1.merge" "refs/heads/$1"
}

# gmc_push_code TEXT -- prints the exit code for the stderr of a failed push: 12
# if origin has moved, 4 for authentication, permissions or network, else 1 (the
# server refused it, or a local pre-push hook did).
gmc_push_code() {
    local line fatal=""
    # "cannot lock ref ... but expected": another push got there in between. It
    # comes in a "remote:" line or as the reason of a "remote rejected".
    if [[ $1 == *"cannot lock ref"*"but expected"* ]]; then
        printf '%s' "$GMC_E_ORIGIN_MOVED"
        return 0
    fi
    # Line by line: what a hook says must not pass for a message of git.
    while IFS= read -r line; do
        line=${line#"${line%%[![:space:]]*}"}
        case $line in
            "! [remote rejected] "*)
                printf '%s' "$GMC_E_ERROR"
                return 0
                ;;
            "! [rejected] "*"(non-fast-forward)"* | "! [rejected] "*"(fetch first)"*)
                printf '%s' "$GMC_E_ORIGIN_MOVED"
                return 0
                ;;
            # Where git says that it could not talk to origin. The output of a
            # local hook (its tests, say) does not count.
            "fatal: "* | "error: RPC failed"*) fatal+=$line$'\n' ;;
        esac
    done <<<"$1"
    gmc_remote_code "$fatal"
}

# gmc_branch_folder BRANCH -- sets GMC_FOLDER to the worktree that has BRANCH
# checked out, or to the main folder if there is none. What talks to origin about
# the branch runs there, so that the pre-push hook (also one of a relative
# core.hooksPath) works on the code of the branch.
gmc_branch_folder() {
    local i
    GMC_FOLDER=$GMC_REPO
    gmc_list_worktrees
    for ((i = 1; i < ${#GMC_WT_PATHS[@]}; i++)); do
        # A folder deleted by hand has no .git: git would fail or find another one.
        if [[ ${GMC_WT_BRANCHES[i]} == "$1" && -e ${GMC_WT_PATHS[i]}/.git ]]; then
            GMC_FOLDER=${GMC_WT_PATHS[i]}
        fi
    done
}

# gmc_push BRANCH -- pushes BRANCH, from its worktree if it has one, to the branch of
# the same name in origin, which becomes its upstream; nothing is sent if origin already has that commit. Sets
# GMC_SHA to the commit that origin has now and GMC_PUSHED to 1 if it was sent.
# Never forces: rejected because origin has moved exits 12, refused by the server
# (a protected branch, a hook) exits 1 with its "remote:" lines.
gmc_push() {
    local ref="refs/heads/$1" mine
    GMC_PUSHED=0
    gmc_run rev-parse --verify "$ref^{commit}"
    mine=$GMC_OUT
    gmc_remote_sha "$1"
    if [[ $GMC_SHA == "$mine" ]]; then
        gmc_was_pushed "$1" || gmc_set_upstream "$1"
        return 0
    fi
    gmc_branch_folder "$1"
    gmc_call -C "$GMC_FOLDER" push --quiet --set-upstream origin "$ref:$ref" ||
        gmc_die_git "$(gmc_push_code "$GMC_ERR")"
    GMC_SHA=$mine
    GMC_PUSHED=1
}

# ---------------------------------------------------------------------------
# Conflict blocks
# ---------------------------------------------------------------------------

# gmc_conflict_blocks NAME [SIZE] -- reads a file from stdin and prints
# "NAME:line" for each whole conflict block: a line starting with "<<<<<<< ", then
# a line that is "=======" and then one starting with ">>>>>>> ". A lone
# "=======", such as the underline of a Markdown title, is not one. CRLF line ends
# are accepted. SIZE is the length of the marks (the conflict-marker-size
# attribute), 7 by default.
gmc_conflict_blocks() {
    GMC_BLOCKS_NAME=$1 LC_ALL=C awk -v size="${2:-7}" '
        BEGIN {
            for (i = 0; i < size; i++) {
                left = left "<"
                middle = middle "="
                right = right ">"
            }
        }
        { sub(/\r+$/, "") }
        index($0, left " ") == 1 { start = NR; separated = 0; next }
        start && $0 == middle { separated = 1; next }
        separated && index($0, right " ") == 1 {
            print ENVIRON["GMC_BLOCKS_NAME"] ":" start
            start = 0
            separated = 0
        }
    '
}

# gmc_commit_id SHA -- sets GMC_SHA to the full id of the commit SHA (full or
# abbreviated) and returns 0; returns 1 if there is no such commit here. A ref
# that happens to be named like SHA does not count.
gmc_commit_id() {
    local sha=${1,,}
    gmc_ref_sha "$sha" || return 1
    if [[ $GMC_SHA != "$sha"* ]]; then
        GMC_SHA=""
        return 1
    fi
}

# gmc_left_blocks COMMIT SINCE SAME -- sets GMC_ITEMS to the "file:line" of the
# conflict blocks of the files of COMMIT: only of those changed since the commit
# SINCE and different from those of the commit SAME. An empty SINCE or SAME does
# not narrow anything. Any failure of git exits.
gmc_left_blocks() {
    local commit=$1 from path line out lines
    local -a files=() blocks=() found=()
    local -A changed
    # Only the files with a "<<<<<<< " line are worth reading. -a: also the ones
    # git takes for binary; -G: whatever grep.patternType says.
    if ! gmc_call_z grep --no-color --no-recurse-submodules --full-name -a -G -l -z \
        -e '^<<<<<<< ' "$commit" -- && ((GMC_RC != 1)); then
        gmc_die_git
    fi
    for path in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
        files+=("${path#"$commit":}")
    done
    for from in "$2" "$3"; do
        if [[ -z $from ]] || ((${#files[@]} == 0)); then
            continue
        fi
        # diff-tree is plumbing: no configuration of the person changes its list.
        gmc_call_z diff-tree -r -z --name-only --no-renames "$from" "$commit" -- || gmc_die_git
        changed=()
        for path in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
            changed[$path]=1
        done
        found=("${files[@]}")
        files=()
        for path in "${found[@]}"; do
            if [[ -n ${changed[$path]+x} ]]; then
                files+=("$path")
            fi
        done
    done
    out=$(gmc_temp) || exit
    for path in ${files[@]+"${files[@]}"}; do
        if ! gmc_call_to "$out" cat-file blob "$commit:$path"; then
            rm -f "$out"
            gmc_die_git
        fi
        # With an empty name it prints ":line": a name may have line breaks.
        if ! lines=$(gmc_conflict_blocks "" <"$out"); then
            rm -f "$out"
            gmc_die "$GMC_E_ERROR" "cannot look for conflict blocks in $path"
        fi
        while IFS= read -r line; do
            if [[ -n $line ]]; then
                blocks+=("$path$line")
            fi
        done <<<"$lines"
    done
    rm -f "$out"
    GMC_ITEMS=(${blocks[@]+"${blocks[@]}"})
}

# ---------------------------------------------------------------------------
# Merges
# ---------------------------------------------------------------------------

# gmc_merge_in_progress DIR -- true if the worktree DIR has a merge half done.
gmc_merge_in_progress() {
    gmc_run -C "$1" rev-parse --path-format=absolute --git-path MERGE_HEAD
    [[ -e $GMC_OUT ]]
}

# gmc_merge_conflicts DIR OURS THEIRS -- sets GMC_ITEMS to the files that would
# conflict when merging the commit THEIRS into OURS, none if it merges clean.
# Nothing is touched. Any failure of git exits: it is never a clean merge.
gmc_merge_conflicts() {
    GMC_TREE=""
    if gmc_call_z -C "$1" merge-tree --write-tree --name-only --no-messages -z "$2" "$3"; then
        GMC_TREE=${GMC_ITEMS[0]-}
        GMC_ITEMS=()
        return 0
    fi
    # Exit 1 means conflicts only if it printed the tree and then the files.
    if ((GMC_RC != 1 || ${#GMC_ITEMS[@]} < 2)); then
        gmc_die_git
    fi
    GMC_TREE=${GMC_ITEMS[0]}
    GMC_ITEMS=("${GMC_ITEMS[@]:1}")
}

# gmc_conflicted DIR -- the files that conflicted in the merge half done in DIR:
# the unmerged ones and those already solved with add or rm (git remembers them in
# the index). Sets GMC_CONFLICTED (paths, each once), GMC_UNMERGED[path] for the
# unmerged ones and GMC_SIDES[path], a "stage:mode:sha " for each version there
# was: 1 the common one, 2 ours, 3 theirs.
gmc_conflicted() {
    local flag item path mode sha stage
    GMC_CONFLICTED=()
    GMC_UNMERGED=()
    GMC_SIDES=()
    for flag in --unmerged --resolve-undo; do
        gmc_call_z -C "$1" ls-files "$flag" -z --full-name || gmc_die_git
        for item in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
            path=${item#*$'\t'}
            read -r mode sha stage <<<"${item%%$'\t'*}"
            if [[ -z ${GMC_SIDES[$path]+x} ]]; then
                GMC_CONFLICTED+=("$path")
            fi
            GMC_SIDES[$path]+="$stage:$mode:$sha "
            if [[ $flag == --unmerged ]]; then
                GMC_UNMERGED[$path]=1
            fi
        done
    done
}

# gmc_overwritten DIR FROM TO -- sets GMC_ITEMS to the untracked files of the
# worktree DIR that going from the commit FROM to the tree TO would write over.
# With a clean worktree they are the ignored ones, which git replaces silently.
gmc_overwritten() {
    local path rest prefix
    local -a added=() found=()
    gmc_call_z -C "$1" diff-tree -r -z --name-only --no-renames --diff-filter=A "$2" "$3" -- || gmc_die_git
    added=(${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"})
    for path in ${added[@]+"${added[@]}"}; do
        # Down the path until something that is not there or not a folder.
        rest=$path
        prefix=""
        while :; do
            prefix+=${rest%%/*}
            if [[ ! -e $1/$prefix && ! -L $1/$prefix ]]; then
                break
            fi
            if [[ $rest != */* || -L $1/$prefix || ! -d $1/$prefix ]]; then
                found+=("$prefix")
                break
            fi
            rest=${rest#*/}
            prefix+=/
        done
    done
    GMC_ITEMS=()
    if ((${#found[@]} > 0)); then
        gmc_call_z -C "$1" --literal-pathspecs ls-files --others -z --full-name -- "${found[@]}" || gmc_die_git
    fi
}

# ---------------------------------------------------------------------------
# JSON
# ---------------------------------------------------------------------------

# gmc_json_str STRING -- prints STRING as a JSON string, quotes included.
gmc_json_str() {
    local s=$1 c e
    s=${s//\\/\\\\}
    s=${s//\"/\\\"}
    s=${s//$'\n'/\\n}
    s=${s//$'\r'/\\r}
    s=${s//$'\t'/\\t}
    s=${s//$'\b'/\\b}
    s=${s//$'\f'/\\f}
    while [[ $s =~ [[:cntrl:]] ]]; do
        c=${BASH_REMATCH[0]}
        printf -v e '\\u%04x' "'$c"
        s=${s//"$c"/"$e"}
    done
    printf '"%s"' "$s"
}

# gmc_json_list ITEM... -- prints a JSON array of strings.
gmc_json_list() {
    local out="" x
    for x in "$@"; do
        out+="${out:+,}$(gmc_json_str "$x")"
    done
    printf '[%s]' "$out"
}

# ---------------------------------------------------------------------------
# Shared by several subcommands
# ---------------------------------------------------------------------------

# gmc_join_list ITEM... -- prints "a, b, c".
gmc_join_list() {
    local out="" x
    for x in "$@"; do
        out+="${out:+, }$x"
    done
    printf '%s' "$out"
}

# gmc_require_issue_folder N -- gmc_require_worktree, and its folder is there.
gmc_require_issue_folder() {
    gmc_require_worktree "$1"
    if [[ ! -d $GMC_WORKTREE ]]; then
        gmc_die "$GMC_E_NOTFOUND" "the folder of the worktree of issue $1 is missing: $GMC_WORKTREE"
    fi
}

# gmc_require_no_overwrite SUBCOMMAND N WORKTREE FROM TO -- exit 15 if going from
# FROM to TO would write over files that git does not track. SUBCOMMAND is what
# the message says to run again.
gmc_require_no_overwrite() {
    gmc_overwritten "$3" "$4" "$5"
    if ((${#GMC_ITEMS[@]} > 0)); then
        gmc_die "$GMC_E_DIRTY" "the merge would write over ignored files of $3: $(gmc_join_list "${GMC_ITEMS[@]}");" \
            "move them away and run $1 $2 again"
    fi
}

# gmc_require_removable N WORKTREE -- exit 15 if removing WORKTREE could lose work.
# The check of git is not enough: with status.showUntrackedFiles=no,
# `worktree remove` deletes the untracked files.
gmc_require_removable() {
    # Without its .git, git would look at whatever repository is above.
    if [[ ! -e $2/.git ]]; then
        gmc_die "$GMC_E_DIRTY" "the worktree has lost its .git file: $2 (see git worktree repair)"
    fi
    if gmc_merge_in_progress "$2"; then
        gmc_die "$GMC_E_DIRTY" "a merge is half done in $2: run update $1 --continue or update $1 --abort"
    fi
    if ! gmc_is_clean "$2"; then
        gmc_die "$GMC_E_DIRTY" "the worktree is not clean: $2"$'\n'"$GMC_OUT"
    fi
}

# gmc_drop_worktree WORKTREE -- `git worktree remove`, without forcing ("" does
# nothing). The current folder moves to the main one: it may be the one that goes.
gmc_drop_worktree() {
    local path=$1
    cd -- "$GMC_REPO" || gmc_die "$GMC_E_ERROR" "cannot enter the folder: $GMC_REPO"
    if [[ -n $path ]] && ! gmc_call worktree remove "$path"; then
        local said=$GMC_ERR
        if [[ -e $path/.git ]] && ! gmc_is_clean "$path"; then
            gmc_die "$GMC_E_DIRTY" "the worktree is not clean: $path"$'\n'"$GMC_OUT"
        fi
        gmc_die "$GMC_E_ERROR" "git worktree remove failed: $said"
    fi
}

# gmc_drop_local_branch BRANCH SHA -- like `branch -D`, but only if BRANCH is still
# at SHA, the commit that was checked.
gmc_drop_local_branch() {
    gmc_run update-ref -d "refs/heads/$1" "$2"
    gmc_call config --remove-section "branch.$1" || true
}
