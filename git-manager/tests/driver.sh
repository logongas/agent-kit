#!/usr/bin/env bash
# driver.sh -- test driver of lib/common.sh: sources it and does one thing per run.
# Usage: driver.sh [global options] ACTION [ARGUMENTS]
set -euo pipefail

root="$(dirname "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")")"
# shellcheck disable=SC1091
source "$root/lib/common.sh"

gmc_parse_global "$@"
set -- ${GMC_ARGS[@]+"${GMC_ARGS[@]}"}
action=$1
shift

case $action in
    # These need no repository.
    blocks)
        # shellcheck disable=SC2094
        gmc_conflict_blocks "$1" <"$1"
        exit 0
        ;;
    json)
        gmc_json_list "$@"
        printf '\n'
        exit 0
        ;;
    push-code)
        gmc_push_code "$1"
        printf '\n'
        exit 0
        ;;
    redact)
        gmc_redact "$1"
        printf '\n'
        exit 0
        ;;
esac

gmc_init
case $action in
    info)
        printf 'repo=%s\nbase=%s\njson=%s\n' "$GMC_REPO" "$GMC_BASE" "$GMC_JSON"
        ;;
    find)
        gmc_parse_number "$1"
        gmc_require_worktree "$GMC_NUMBER"
        printf '%s\n%s\n' "$GMC_BRANCH" "$GMC_WORKTREE"
        ;;
    find-optional)
        if gmc_find_worktree "$1"; then
            printf 'found %s\n' "$GMC_BRANCH"
        else
            printf 'none [%s]\n' "$GMC_WORKTREE"
        fi
        ;;
    git) gmc_git "$@" ;;
    run) gmc_run "$@" ;;
    remote) gmc_remote "$@" ;;
    fetch)
        gmc_fetch
        gmc_require_base
        printf '%s\n' "$GMC_SHA"
        ;;
    remote-sha)
        gmc_remote_sha "$1"
        printf '[%s]\n' "$GMC_SHA"
        ;;
    ancestor)
        if gmc_is_ancestor "$1" "$2"; then echo yes; else echo no; fi
        ;;
    clean)
        if gmc_is_clean "$1"; then echo yes; else echo no; fi
        ;;
    child-env)
        # What a child that is not git (a verification command) inherits.
        gmc_git rev-parse --git-dir >/dev/null
        env
        ;;
    fail) gmc_die "$GMC_E_ERROR" "$@" ;;
    *) gmc_usage_error "unknown action: $action" ;;
esac
