#!/usr/bin/env bash
# git-manager.sh -- the git work of the issue branches (issue_<n>_<slug>) and their
# worktrees: create, pull, update from the base branch, push, squash into it and remove.
# Only git: it knows nothing about GitHub, GitLab or its callers. It never forces.
# Run `git-manager.sh --help` for the interface.
# The implementation is in lib/: common.sh and one file per subcommand.
# (SC2317: the help_* functions are called through "help_$1".)
# shellcheck disable=SC2119,SC2317
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
GMC_CMD="git-manager.sh"
# shellcheck source=lib/common.sh
source "$root/lib/common.sh"
# shellcheck source=lib/start.sh
source "$root/lib/start.sh"
# shellcheck source=lib/status.sh
source "$root/lib/status.sh"
# shellcheck source=lib/pull.sh
source "$root/lib/pull.sh"
# shellcheck source=lib/update.sh
source "$root/lib/update.sh"
# shellcheck source=lib/push.sh
source "$root/lib/push.sh"
# shellcheck source=lib/close.sh
source "$root/lib/close.sh"
# shellcheck source=lib/remove.sh
source "$root/lib/remove.sh"

# ---------------------------------------------------------------------------
# Help
# ---------------------------------------------------------------------------

help_global_options() {
    cat <<'TXT'

Global options (valid in any position):
  --repo DIR          Main folder of the repository (default: that of the current folder, also
                      from one of its worktrees).
  --base BRANCH       Base branch (default: ramaPrincipalDesarrollo of the agents.config.json of
                      the main folder, then develop).
  --token TOKEN       Token for an http(s) origin. Note that it shows up in `ps`; the
                      GIT_MANAGER_TOKEN environment variable is safer.
  --json              JSON output, on one line.
  -h, --help          Help of the command or of a subcommand.

Token, in order: --token, GIT_MANAGER_TOKEN, the git credentials of the person.
Exit codes: 0 ok, 1 git error, 2 usage, 3 not found, 4 authentication or permissions,
5 missing requirement (bash 4, git 2.38), 10 conflicts, 11 the base branch is not inside the
issue, 12 origin has moved, 13 the verification failed, 14 nothing to merge, 15 the worktree is
not clean, 16 the published squash differs from the issue.
TXT
}

help_main() {
    cat <<'TXT'
Usage: git-manager.sh SUBCOMMAND [ARGUMENTS] [OPTIONS]

The git work of the branches of the issues (issue_N_SLUG), each one in its own worktree. Only
git, and it never forces.

Subcommands:
  start N SLUG    Create the branch and the worktree of an issue
  status N        Show the state of the branch of an issue
  pull N          Fast forward the branch of an issue to what origin has
  update N        Merge the base branch into the branch of an issue
  push N          Push the branch of an issue
  close N         Squash the branch of an issue into the base branch, push it and clean up
  remove N        Remove the worktree and the branches of an issue
  help [SUBCOMMAND]   Same as SUBCOMMAND --help

Run `git-manager.sh SUBCOMMAND --help` for the options of each one.
TXT
    help_global_options
}

# show_help [SUBCOMMAND] -- prints the help of a subcommand (or the general one).
show_help() {
    case ${1:-} in
        "") help_main ;;
        start | status | pull | update | push | close | remove) "help_$1" ;;
        *) gmc_usage_error "unknown subcommand: ${1%%=*}" ;;
    esac
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

main() {
    gmc_parse_global "$@"
    set -- ${GMC_ARGS[@]+"${GMC_ARGS[@]}"}

    if (($# == 0)); then
        if ((GMC_HELP)); then
            help_main
            exit 0
        fi
        help_main >&2
        gmc_usage_error "missing subcommand"
    fi

    local sub=$1
    shift
    if [[ $sub == help ]]; then
        show_help "$@"
        exit 0
    fi
    if ((GMC_HELP)); then
        show_help "$sub"
        exit 0
    fi

    case $sub in
        start) cmd_start "$@" ;;
        status) cmd_status "$@" ;;
        pull) cmd_pull "$@" ;;
        update) cmd_update "$@" ;;
        push) cmd_push "$@" ;;
        close) cmd_close "$@" ;;
        remove) cmd_remove "$@" ;;
        *) gmc_usage_error "unknown subcommand: ${sub%%=*} (see '$GMC_CMD --help')" ;;
    esac
}

main "$@"
