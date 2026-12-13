# shellcheck shell=bash disable=SC2034
# common.sh -- code shared by github-issue.sh and github-kanban.sh.
#
# This file is meant to be SOURCED, never run. A command does:
#
#   set -euo pipefail
#   root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"   # the folder of the command: github/
#   GHC_CMD="github-issue.sh"            # optional; defaults to the basename of $0
#   source "$root/lib/common.sh"
#
#   ghc_parse_global "$@"                # global options out of the arguments
#   set -- ${GHC_ARGS[@]+"${GHC_ARGS[@]}"}
#   ... (help: GHC_HELP=1; own usage checks) ...
#   ghc_init                             # gh requirements, repository, token
#   ghc_api repos/"$GHC_REPO"/issues/1   # call the GitHub API
#
# Conventions
#   * Everything public starts with ghc_ (functions) or GHC_ (variables). The
#     only variables exported to other processes are GH_TOKEN (for gh).
#   * The library does not rely on `set -e` inside its functions, so it also
#     works when a function is called in an `if` or after `||`.
#   * Fatal errors (ghc_die, ghc_usage_error, ghc_init and friends) print
#     "<GHC_CMD>: error: <message>" on stderr and `exit` with the code.
#     Inside `$(...)` the exit only leaves the subshell; the code reaches the
#     caller as the status of the assignment (`x=$(...)`, not `local x=$(...)`).
#   * With `set -u` and bash < 4.4, expand a possibly empty array as
#     ${arr[@]+"${arr[@]}"}.
#
# Exit codes (also GHC_E_* constants): 0 ok, 1 GitHub/gh error, 2 usage,
# 3 not found, 4 authentication or permissions, 5 missing requirement,
# 6 rate limit (primary or secondary).
#
# The token never goes to stdout or stderr: every message passes through
# ghc_redact, which replaces the values of the token variables with ***.

if [[ -n ${GHC_LOADED:-} ]]; then
    return 0
fi
GHC_LOADED=1

if ((BASH_VERSINFO[0] < 4)); then
    printf '%s: error: bash 4 or later is required (this is bash %s)\n' "${0##*/}" "$BASH_VERSION" >&2
    exit 5
fi

readonly GHC_E_ERROR=1 GHC_E_USAGE=2 GHC_E_NOTFOUND=3 GHC_E_AUTH=4 GHC_E_REQUIREMENT=5
readonly GHC_E_RATELIMIT=6
readonly GHC_MIN_GH_MAJOR=2 GHC_MIN_GH_MINOR=40

# Name used in error messages ("<GHC_CMD>: error: ...").
GHC_CMD="${GHC_CMD:-${0##*/}}"

# State filled in by ghc_parse_global, ghc_resolve_token and ghc_resolve_repo.
GHC_ARGS=()
GHC_TOKEN_OPT=""
GHC_TOKEN_GIVEN=0
GHC_REPO_OPT=""
GHC_JSON=0
GHC_HELP=0
GHC_TOKEN_SOURCE=""
GHC_SESSION_TOKEN=""
GHC_REPO=""
GHC_OWNER=""
GHC_REPO_NAME=""
GHC_REPO_SOURCE=""
# Filled in by ghc_call / ghc_opt_value / ghc_read_body_file.
GHC_OUT=""
GHC_ERR=""
GHC_RC=0
GHC_HTTP=""
GHC_VAL=""
GHC_SHIFT=0
GHC_BODY=""

# ---------------------------------------------------------------------------
# Messages and errors
# ---------------------------------------------------------------------------

# ghc_redact TEXT -- prints TEXT with the token values replaced by ***.
ghc_redact() {
    local s=$1 t
    for t in "${GH_TOKEN:-}" "${GITHUB_TOKEN:-}" "$GHC_TOKEN_OPT" "$GHC_SESSION_TOKEN"; do
        if [[ -n $t ]]; then
            s=${s//"$t"/***}
        fi
    done
    printf '%s' "$s"
}

# ghc_error MESSAGE... -- prints "<cmd>: error: <message>" on stderr (no exit).
ghc_error() {
    local msg
    msg=$(ghc_redact "$*")
    printf '%s: error: %s\n' "$GHC_CMD" "$msg" >&2
}

# ghc_die CODE MESSAGE... -- prints the error and exits with CODE.
ghc_die() {
    local code=$1
    shift
    ghc_error "$@"
    exit "$code"
}

# ghc_usage_error MESSAGE... -- exit 2.
ghc_usage_error() {
    ghc_die "$GHC_E_USAGE" "$@"
}

# ghc_die_last -- prints GHC_ERR (the last failed ghc_call) and exits with GHC_RC.
ghc_die_last() {
    ghc_die "$GHC_RC" "$GHC_ERR"
}

# ---------------------------------------------------------------------------
# Requirements
# ---------------------------------------------------------------------------

# ghc_require_gh -- gh in the PATH, version 2.40 or later; else exit 5.
ghc_require_gh() {
    local out version major minor
    if ! command -v gh >/dev/null 2>&1; then
        ghc_die "$GHC_E_REQUIREMENT" "gh (the GitHub CLI) is not installed; version ${GHC_MIN_GH_MAJOR}.${GHC_MIN_GH_MINOR} or later is required"
    fi
    out=$(gh --version 2>/dev/null | head -n 1) || out=""
    if [[ $out =~ ([0-9]+)\.([0-9]+)(\.[0-9]+)? ]]; then
        major=${BASH_REMATCH[1]}
        minor=${BASH_REMATCH[2]}
    else
        ghc_die "$GHC_E_REQUIREMENT" "cannot read the version of gh; version ${GHC_MIN_GH_MAJOR}.${GHC_MIN_GH_MINOR} or later is required"
    fi
    version="${major}.${minor}"
    if ((10#$major < GHC_MIN_GH_MAJOR || (10#$major == GHC_MIN_GH_MAJOR && 10#$minor < GHC_MIN_GH_MINOR))); then
        ghc_die "$GHC_E_REQUIREMENT" "gh $version is too old; version ${GHC_MIN_GH_MAJOR}.${GHC_MIN_GH_MINOR} or later is required"
    fi
}

# ---------------------------------------------------------------------------
# Global options
# ---------------------------------------------------------------------------

# ghc_parse_global ARGS... -- takes --token, --repo, --json and -h/--help out of
# ARGS, in any position, as `--opt value` or `--opt=value`. Sets:
#   GHC_ARGS         the remaining arguments, in order
#   GHC_TOKEN_OPT    value of --token ("" if not given; GHC_TOKEN_GIVEN=1 if given)
#   GHC_REPO_OPT     value of --repo
#   GHC_JSON         1 with --json
#   GHC_HELP         1 with -h/--help
# A `--` stops the search: it and everything after it stay in GHC_ARGS untouched
# (use it, or `--opt=value`, when an option value looks like a global option,
# for example `--body -h`).
ghc_parse_global() {
    GHC_ARGS=()
    GHC_TOKEN_OPT=""
    GHC_TOKEN_GIVEN=0
    GHC_REPO_OPT=""
    GHC_JSON=0
    GHC_HELP=0
    local opt
    while (($# > 0)); do
        case $1 in
            --)
                GHC_ARGS+=("$@")
                break
                ;;
            --token | --repo)
                opt=$1
                if (($# < 2)) || [[ $2 == -* ]]; then
                    ghc_usage_error "option $opt requires a value"
                fi
                ghc_set_global "$opt" "$2"
                shift 2
                ;;
            --token=* | --repo=*)
                ghc_set_global "${1%%=*}" "${1#*=}"
                shift
                ;;
            --json)
                GHC_JSON=1
                shift
                ;;
            -h | --help)
                GHC_HELP=1
                shift
                ;;
            *)
                GHC_ARGS+=("$1")
                shift
                ;;
        esac
    done
}

# ghc_set_global OPTION VALUE -- internal helper of ghc_parse_global.
ghc_set_global() {
    if [[ -z $2 ]]; then
        ghc_usage_error "option $1 requires a non-empty value"
    fi
    case $1 in
        --token)
            GHC_TOKEN_OPT=$2
            GHC_TOKEN_GIVEN=1
            ;;
        --repo)
            GHC_REPO_OPT=$2
            ;;
    esac
}

# ghc_opt_value ARGS... -- for the option parsers of the subcommands. $1 is an
# option (`--title` or `--title=text`); ARGS are the arguments from it on.
# Sets GHC_VAL to its value and GHC_SHIFT to how many arguments it used (1 or
# 2), or exits 2 if the value is missing. Typical use:
#   --title | --title=*) ghc_opt_value "$@"; title=$GHC_VAL; shift "$GHC_SHIFT" ;;
ghc_opt_value() {
    case $1 in
        --*=*)
            GHC_VAL=${1#*=}
            GHC_SHIFT=1
            ;;
        *)
            if (($# < 2)); then
                ghc_usage_error "option $1 requires a value"
            fi
            GHC_VAL=$2
            GHC_SHIFT=2
            ;;
    esac
}

# ---------------------------------------------------------------------------
# Token
# ---------------------------------------------------------------------------

# ghc_resolve_token -- --token > GH_TOKEN > GITHUB_TOKEN > gh session. Exports
# GH_TOKEN when the token comes from --token or GITHUB_TOKEN (gh gives GH_TOKEN
# preference over its stored session, so no `gh auth login` is needed). Sets
# GHC_TOKEN_SOURCE to option, GH_TOKEN, GITHUB_TOKEN or session. With nothing,
# exits 4.
ghc_resolve_token() {
    local t
    if ((GHC_TOKEN_GIVEN)); then
        GH_TOKEN=$GHC_TOKEN_OPT
        export GH_TOKEN
        GHC_TOKEN_SOURCE=option
    elif [[ -n ${GH_TOKEN:-} ]]; then
        export GH_TOKEN
        GHC_TOKEN_SOURCE=GH_TOKEN
    elif [[ -n ${GITHUB_TOKEN:-} ]]; then
        GH_TOKEN=$GITHUB_TOKEN
        export GH_TOKEN
        GHC_TOKEN_SOURCE=GITHUB_TOKEN
    elif t=$(gh auth token 2>/dev/null) && [[ -n $t ]]; then
        GHC_SESSION_TOKEN=$t
        GHC_TOKEN_SOURCE=session
    else
        ghc_die "$GHC_E_AUTH" "no GitHub token: pass --token TOKEN, set the GH_TOKEN (or GITHUB_TOKEN) environment variable, or log in with 'gh auth login'"
    fi
}

# ---------------------------------------------------------------------------
# Repository
# ---------------------------------------------------------------------------

# ghc_parse_repo_string VALUE -- prints "owner/repo" if VALUE is OWNER/REPO, a
# github.com URL (https, ssh, git) or git@github.com:o/r.git; else prints
# nothing and returns 1. A trailing .git or / is dropped. Never prints the URL.
ghc_parse_repo_string() {
    local url=$1 path=""
    if [[ $url =~ ^(https?|ssh|git)://([^@/]*@)?(www\.)?github\.com(:[0-9]+)?/(.+)$ ]]; then
        path=${BASH_REMATCH[5]}
    elif [[ $url =~ ^([^@/]+@)?github\.com:(.+)$ ]]; then
        path=${BASH_REMATCH[2]}
    elif [[ $url =~ ^github\.com/(.+)$ ]]; then
        path=${BASH_REMATCH[1]}
    else
        path=$url
    fi
    path=${path%/}
    path=${path%.git}
    path=${path%/}
    if [[ $path =~ ^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$ ]]; then
        printf '%s/%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
        return 0
    fi
    return 1
}

# ghc_resolve_repo [--optional] -- --repo > GH_REPO > remote origin of the
# current folder. Sets GHC_REPO (owner/repo), GHC_OWNER, GHC_REPO_NAME and
# GHC_REPO_SOURCE (option, GH_REPO or origin). A --repo or GH_REPO that is not
# OWNER/REPO, or nothing found without --optional, exits 2. With --optional
# and nothing found, the variables stay empty and it returns 0.
ghc_resolve_repo() {
    local optional=0 value="" source="" parsed="" url=""
    if [[ ${1:-} == --optional ]]; then
        optional=1
    fi
    GHC_REPO=""
    GHC_OWNER=""
    GHC_REPO_NAME=""
    GHC_REPO_SOURCE=""
    if [[ -n $GHC_REPO_OPT ]]; then
        value=$GHC_REPO_OPT
        source=option
    elif [[ -n ${GH_REPO:-} ]]; then
        value=$GH_REPO
        source=GH_REPO
    fi
    if [[ -n $value ]]; then
        if ! parsed=$(ghc_parse_repo_string "$value"); then
            if [[ $source == option ]]; then
                ghc_usage_error "invalid repository for --repo: expected OWNER/REPO"
            fi
            ghc_usage_error "invalid repository in GH_REPO: expected OWNER/REPO"
        fi
    elif command -v git >/dev/null 2>&1 && url=$(git remote get-url origin 2>/dev/null) && [[ -n $url ]]; then
        if parsed=$(ghc_parse_repo_string "$url"); then
            source=origin
        else
            parsed=""
        fi
    fi
    if [[ -z $parsed ]]; then
        if ((optional)); then
            return 0
        fi
        ghc_usage_error "cannot work out the repository: use --repo OWNER/REPO, set GH_REPO, or run it in a clone whose origin remote is on github.com"
    fi
    GHC_REPO=$parsed
    GHC_OWNER=${parsed%%/*}
    GHC_REPO_NAME=${parsed#*/}
    GHC_REPO_SOURCE=$source
}

# ghc_init [--repo-optional] -- requirements, then repository, then token.
# Run it after the parsing of the arguments and after handling --help.
ghc_init() {
    local repo_flag=""
    if [[ ${1:-} == --repo-optional ]]; then
        repo_flag=--optional
    fi
    ghc_require_gh
    ghc_resolve_repo ${repo_flag:+"$repo_flag"}
    ghc_resolve_token
}

# ---------------------------------------------------------------------------
# Calling the API
# ---------------------------------------------------------------------------

# ghc_rate_limit_notice MESSAGE RESOURCE -- tells on stderr until when to wait
# after a rate limit: "rate limit; reset=<epoch>" with the reset of RESOURCE (core
# or graphql) from `gh api rate_limit`, which does not use up quota; or
# "rate limit; retry-after=60" for a secondary limit (MESSAGE says so) or if the
# reset cannot be read.
ghc_rate_limit_notice() {
    local reset=""
    if [[ ${1,,} != *"secondary rate limit"* ]]; then
        reset=$(gh api rate_limit --jq ".resources.$2.reset" </dev/null 2>/dev/null) || reset=""
    fi
    if [[ $reset =~ ^[0-9]+$ ]]; then
        printf 'rate limit; reset=%s\n' "$reset" >&2
    else
        printf 'rate limit; retry-after=60\n' >&2
    fi
}

# ghc_call GH_API_ARGS... -- runs `gh api GH_API_ARGS...` in the current shell
# (stdin is passed through, so `--input -` works). Prints nothing, except the
# line of ghc_rate_limit_notice on stderr after a rate limit. Sets:
#   GHC_OUT   stdout of gh, without trailing newlines
#   GHC_RC    0 if it worked, else the exit code of the specification:
#               6  rate limits, primary or secondary (checked first)
#               4  HTTP 401; HTTP 403 (except rate limits); any message about
#                  scopes (INSUFFICIENT_SCOPES, `needs the "project" scope`);
#                  gh without credentials
#               3  HTTP 404; GraphQL type NOT_FOUND ("Could not resolve to ...")
#               1  anything else (including HTTP 5xx)
#   GHC_ERR   the error message (token redacted), empty if it worked; it ends
#             with "(HTTP nnn)" when the status is known
#   GHC_HTTP  the HTTP status if gh said it, else empty
# GraphQL answers that arrive with HTTP 200 and a top-level "errors" array are
# failures too (also when gh exits 0). Returns GHC_RC.
ghc_call() {
    local errfile stderr="" rc=0 a is_graphql=0 http="" text="" line="" code=1 lc="" first=""
    local re_http='\(HTTP ([0-9]{3})\)'
    local re_http_bare='^gh: HTTP ([0-9]{3})' # an error whose body is not JSON
    local re_status='"status"[[:space:]]*:[[:space:]]*"?([0-9]{3})'
    local re_errors='"errors"[[:space:]]*:[[:space:]]*\['
    local re_message='"message"[[:space:]]*:[[:space:]]*"(([^"\\]|\\.)*)"'
    local re_notfound='"type"[[:space:]]*:[[:space:]]*"NOT_FOUND"'
    local re_scopes='"type"[[:space:]]*:[[:space:]]*"INSUFFICIENT_SCOPES"'
    GHC_OUT=""
    GHC_ERR=""
    GHC_RC=0
    GHC_HTTP=""

    errfile=$(mktemp "${TMPDIR:-/tmp}/ghc.XXXXXX") || {
        GHC_ERR="cannot create a temporary file"
        GHC_RC=1
        return 1
    }
    GHC_OUT=$(gh api "$@" 2>"$errfile") || rc=$?
    stderr=$(<"$errfile")
    rm -f "$errfile"

    for a in "$@"; do
        if [[ $a == graphql ]]; then
            is_graphql=1
        fi
    done

    if ((rc == 0)); then
        if ((is_graphql)) && [[ $GHC_OUT =~ $re_errors ]]; then
            rc=1
        else
            return 0
        fi
    fi

    # The message: stderr of gh without the "gh: " prefixes, else the first
    # "message" of the JSON body.
    while IFS= read -r line; do
        line=${line#gh: }
        line=${line#"${line%%[![:space:]]*}"}
        line=${line%"${line##*[![:space:]]}"}
        if [[ -n $line ]]; then
            text+="${text:+ }$line"
        fi
    done <<<"$stderr"
    if [[ $stderr =~ $re_http || $stderr =~ $re_http_bare ]]; then
        http=${BASH_REMATCH[1]}
    fi
    if [[ -z $http && $GHC_OUT =~ $re_status ]]; then
        http=${BASH_REMATCH[1]}
    fi
    if [[ $GHC_OUT =~ $re_message ]]; then
        first=${BASH_REMATCH[1]}
        first=${first//\\\"/\"}
        first=${first//\\n/ }
        first=${first//\\\\/\\}
    fi
    if [[ -z $text ]]; then
        text=$first
    fi
    if [[ -z $text ]]; then
        text="gh api failed with exit code $rc"
    fi

    lc="${text,,} ${first,,}"
    if [[ $lc == *"rate limit"* ]]; then
        code=$GHC_E_RATELIMIT
    elif [[ $lc == *scope* || $GHC_OUT =~ $re_scopes ]]; then
        code=4
    elif [[ $http == 401 || $http == 403 || $lc == *"bad credentials"* || $lc == *"gh auth login"* ||
        $lc == *"gh_token environment variable"* || $lc == *"requires authentication"* ]]; then
        code=4
    elif [[ $http == 404 || $lc == *"could not resolve to"* || $GHC_OUT =~ $re_notfound ]]; then
        code=3
    else
        code=1
    fi

    # The status goes at the end of the message (gh may put it in the middle).
    if [[ -n $http && $text != *"(HTTP $http)" ]]; then
        text=${text//" (HTTP $http)"/}
        text+=" (HTTP $http)"
    fi
    if ((code == GHC_E_RATELIMIT)); then
        ghc_rate_limit_notice "$lc" "$( ((is_graphql)) && echo graphql || echo core)"
    fi

    GHC_ERR=$(ghc_redact "$text")
    GHC_RC=$code
    GHC_HTTP=$http
    return "$code"
}

# ghc_api GH_API_ARGS... -- like ghc_call, but prints stdout on success; on
# failure prints "<cmd>: error: <message>" on stderr and returns the code
# (it does not exit, so the caller can use `|| rc=$?`; under `set -e` a plain
# call or `x=$(ghc_api ...)` stops the script with that code).
ghc_api() {
    if ghc_call "$@"; then
        if [[ -n $GHC_OUT ]]; then
            printf '%s\n' "$GHC_OUT"
        fi
        return 0
    fi
    ghc_error "$GHC_ERR"
    return "$GHC_RC"
}

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

# ghc_urlencode STRING -- prints STRING percent-encoded byte by byte, for a
# segment of a REST path (label "good first issue" -> good%20first%20issue,
# "a/b" -> a%2Fb, UTF-8 bytes -> %XX). Only A-Z a-z 0-9 . _ ~ - stay as they are.
ghc_urlencode() {
    local LC_ALL=C s=$1 out="" c h i
    for ((i = 0; i < ${#s}; i++)); do
        c=${s:i:1}
        case $c in
            [A-Za-z0-9._~-]) out+=$c ;;
            *)
                printf -v h '%%%02X' "'$c"
                out+=$h
                ;;
        esac
    done
    printf '%s' "$out"
}

# ghc_json_str STRING -- prints STRING as a JSON string, quotes included, for
# building a JSON body for `gh api --input -` without jq.
ghc_json_str() {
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

# ghc_read_body_file PATH -- reads PATH ("-" = stdin) into GHC_BODY, exactly as
# it is (trailing newlines included). A file that cannot be read exits 2.
ghc_read_body_file() {
    local path=$1
    if [[ $path == - ]]; then
        GHC_BODY=$(
            cat
            printf x
        ) || ghc_usage_error "cannot read the body from stdin"
    else
        if [[ ! -f $path || ! -r $path ]]; then
            ghc_usage_error "cannot read body file: $path"
        fi
        GHC_BODY=$(
            cat -- "$path"
            printf x
        ) || ghc_usage_error "cannot read body file: $path"
    fi
    GHC_BODY=${GHC_BODY%x}
}
