#!/usr/bin/env bash
# git-clone.sh -- clones a repository with one folder per branch: a normal clone in a folder
# named as the development branch, inside a folder named as the repository.
# Run `git-clone.sh --help` for the interface.
# The implementation is in lib/: common.sh (shared with git-manager.sh) and clone.sh.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
GMC_CMD="git-clone.sh"
# shellcheck source=lib/common.sh
source "$root/lib/common.sh"
# shellcheck source=lib/clone.sh
source "$root/lib/clone.sh"

help_main() {
    cat <<'TXT'
Usage: git-clone.sh REPOSITORY

Clones REPOSITORY (a URL or a path, as in `git clone`) in the current folder, with one folder
per branch:

  NAME/BRANCH     A normal clone, with BRANCH checked out

BRANCH is the development branch: ramaPrincipalDesarrollo of the agents.config.json in the
default branch of REPOSITORY. Without that file or that value, it is the default branch; also,
with a warning, if the value is not valid or is not a branch of REPOSITORY. The folder is named
exactly as the branch, so a branch with slashes is an error.

The worktrees of other branches go next to it, in NAME.

NAME is the name of the repository, without .git. It must not exist. If something fails, it is
removed. Prints the path of the clone.

It uses the git credentials of the person.

Options:
  -h, --help      This help.

Exit codes: 0 ok, 1 git error (or NAME already exists, or BRANCH has slashes), 2 usage, 3 the
repository has no default branch, 4 authentication, permissions or network, 5 missing
requirement (bash 4, git 2.38).
TXT
}

main() {
    local arg
    for arg in "$@"; do
        case $arg in
            -h | --help)
                help_main
                exit 0
                ;;
            -*) gmc_usage_error "unknown option: ${arg%%=*}" ;;
        esac
    done
    if (($# != 1)) || [[ -z $1 ]]; then
        help_main >&2
        gmc_usage_error "exactly one repository is required"
    fi
    cmd_clone "$1"
}

main "$@"
