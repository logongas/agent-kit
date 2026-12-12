#!/usr/bin/env bash
# common-driver.sh -- a tiny test driver for lib/common.sh (used by test_common.py).
#
# It stands in for github-issue.sh / github-kanban.sh while testing the shared
# library: it sources ../../lib/common.sh, parses the global options, runs
# ghc_init and then does ONE thing chosen by the first argument that is left
# after the global options (global options can be anywhere).
#
#   common-driver.sh [global options] info                    resolved token source, repo, flags
#   common-driver.sh [global options] api ARG...              ghc_api ARG... (stdout of gh)
#   common-driver.sh [global options] call ARG...             ghc_call ARG..., prints rc/http/err/out
#   common-driver.sh [global options] args                    the remaining arguments, one per line
#   common-driver.sh [global options] opt NAME [ARG...]       ghc_opt_value of "$@" after NAME
#   common-driver.sh [global options] parse-opts ARG...      a subcommand-style option parser built on
#                                                            ghc_opt_value (--title, --label, --flag);
#                                                            an unknown option is a usage error (exit 2)
#   common-driver.sh [global options] urlencode STRING
#   common-driver.sh [global options] jsonstr STRING
#   common-driver.sh [global options] bodyfile PATH           ghc_read_body_file; prints [body]
#   common-driver.sh [global options] parse-repo STRING       ghc_parse_repo_string
#
# Modes that do not need gh, a repository or a token (args, opt, parse-opts,
# urlencode, jsonstr, bodyfile, parse-repo) are run before ghc_init. Environment:
#   DRIVER_REPO_OPTIONAL=1   call ghc_init --repo-optional
#   DRIVER_NO_INIT=1         do not call ghc_init at all
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

root="$(dirname "$(dirname "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")")")"
# shellcheck disable=SC2034
GHC_CMD="common-driver.sh"
# shellcheck source=../../lib/common.sh
source "$root/lib/common.sh"

ghc_parse_global "$@"
set -- ${GHC_ARGS[@]+"${GHC_ARGS[@]}"}

mode=${1:-info}
if (($# > 0)); then
    shift
fi

case $mode in
    args)
        printf 'help=%s json=%s\n' "$GHC_HELP" "$GHC_JSON"
        for a in "$@"; do printf '%s\n' "$a"; done
        exit 0
        ;;
    opt)
        name=$1
        shift
        ghc_opt_value "$name" "$@"
        printf 'value=[%s] shift=%s\n' "$GHC_VAL" "$GHC_SHIFT"
        exit 0
        ;;
    parse-opts)
        title="" flag=0 labels=() positional=()
        while (($# > 0)); do
            case $1 in
                --title | --title=*)
                    ghc_opt_value "$@"
                    title=$GHC_VAL
                    shift "$GHC_SHIFT"
                    ;;
                --label | --label=*)
                    ghc_opt_value "$@"
                    labels+=("$GHC_VAL")
                    shift "$GHC_SHIFT"
                    ;;
                --flag)
                    flag=1
                    shift
                    ;;
                -*) ghc_usage_error "unknown option: $1" ;;
                *)
                    positional+=("$1")
                    shift
                    ;;
            esac
        done
        printf 'title=[%s] flag=%s labels=[%s] positional=[%s]\n' "$title" "$flag" \
            "${labels[*]+$(IFS=,; echo "${labels[*]}")}" "${positional[*]-}"
        exit 0
        ;;
    urlencode)
        ghc_urlencode "$1"
        printf '\n'
        exit 0
        ;;
    jsonstr)
        ghc_json_str "$1"
        printf '\n'
        exit 0
        ;;
    bodyfile)
        ghc_read_body_file "$1"
        printf '[%s]' "$GHC_BODY"
        exit 0
        ;;
    parse-repo)
        ghc_parse_repo_string "$1"
        printf '\n'
        exit 0
        ;;
esac

if [[ -z ${DRIVER_NO_INIT:-} ]]; then
    if [[ -n ${DRIVER_REPO_OPTIONAL:-} ]]; then
        ghc_init --repo-optional
    else
        ghc_init
    fi
fi

case $mode in
    info)
        printf 'token_source=%s\n' "$GHC_TOKEN_SOURCE"
        printf 'repo=%s owner=%s name=%s repo_source=%s\n' "$GHC_REPO" "$GHC_OWNER" "$GHC_REPO_NAME" "$GHC_REPO_SOURCE"
        printf 'json=%s help=%s\n' "$GHC_JSON" "$GHC_HELP"
        printf 'gh_token_set=%s\n' "$([[ -n ${GH_TOKEN:-} ]] && echo yes || echo no)"
        ;;
    api)
        rc=0
        ghc_api "$@" || rc=$?
        exit "$rc"
        ;;
    call)
        rc=0
        ghc_call "$@" || rc=$?
        printf 'rc=%s http=%s\nerr=%s\nout=%s\n' "$GHC_RC" "$GHC_HTTP" "$GHC_ERR" "$GHC_OUT"
        exit "$rc"
        ;;
    *)
        ghc_usage_error "unknown driver mode: $mode"
        ;;
esac
