# shellcheck shell=bash
# clone.sh -- the work of git-clone.sh. Sourced after common.sh.

# The folder to remove if the clone does not finish ("" for none).
GMC_CLONE_DIR=""

# clone_cleanup -- EXIT trap: removes the folder of a clone that did not finish.
clone_cleanup() {
    if [[ -n $GMC_CLONE_DIR ]]; then
        cd / && rm -rf -- "$GMC_CLONE_DIR"
    fi
}

# clone_name REPOSITORY -- prints the name of the repository: the last part of its URL
# or path (also host:name.git and C:\folder\name), without .git.
clone_name() {
    local name=${1//\\//}
    while [[ $name == */ ]]; do
        name=${name%/}
    done
    name=${name%/.git}
    name=${name##*/}
    name=${name##*:}
    printf '%s' "${name%.git}"
}

# clone_normal REPOSITORY FOLDER -- git clone, showing what git says (it may take
# long). A failure of authentication or network exits 4.
clone_normal() {
    local errfile err rc=0 progress=()
    if [[ -t 2 ]]; then
        progress=(--progress)
    fi
    errfile=$(gmc_temp) || exit
    gmc_git clone ${progress[@]+"${progress[@]}"} -- "$1" "$2" 2>&1 | tee "$errfile" >&2 || rc=$?
    err=$(<"$errfile")
    rm -f "$errfile"
    if ((rc != 0)); then
        gmc_die "$(gmc_remote_code "$err")" "cannot clone $1"
    fi
}

# clone_switch_to_development DEFAULT -- leaves the clone (GMC_REPO) in the development
# branch, the ramaPrincipalDesarrollo of its agents.config.json, and sets GMC_BRANCH to it.
# Without one, or if it is not valid or not in origin (with a warning), the clone stays in
# DEFAULT. Exits 1 if the chosen branch has slashes.
clone_switch_to_development() {
    local branch
    GMC_BRANCH=$1
    branch=$(gmc_config_base "$GMC_REPO") || exit
    if [[ -n $branch && $branch != "$1" ]]; then
        if ! gmc_is_branch_name "$branch"; then
            gmc_warn "invalid ramaPrincipalDesarrollo in agents.config.json: $branch; using $1"
        elif ! gmc_ref_sha "refs/remotes/origin/$branch"; then
            gmc_warn "the ramaPrincipalDesarrollo of agents.config.json is not in origin: $branch; using $1"
        else
            GMC_BRANCH=$branch
        fi
    fi
    if [[ $GMC_BRANCH == */* ]]; then
        gmc_die "$GMC_E_ERROR" "the folder is named as the branch, so the branch cannot have slashes: $GMC_BRANCH"
    fi
    if [[ $GMC_BRANCH != "$1" ]]; then
        gmc_run switch -q -c "$GMC_BRANCH" --track "refs/remotes/origin/$GMC_BRANCH"
    fi
}

# cmd_clone REPOSITORY
cmd_clone() {
    local name dir branch
    gmc_require_git
    name=$(clone_name "$1")
    case $name in
        "" | . | .. | -*) gmc_usage_error "cannot get the name of the repository from: $1" ;;
    esac
    dir="${PWD%/}/$name"
    if [[ -e $dir || -L $dir ]]; then
        gmc_die "$GMC_E_ERROR" "already exists: $dir"
    fi
    trap clone_cleanup EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    mkdir -- "$dir" || gmc_die "$GMC_E_ERROR" "cannot create the folder: $dir"
    GMC_CLONE_DIR=$dir

    # The branch is not known until the clone is done, so it is cloned in a folder
    # that no branch can be named as (no part of a branch starts with a dot), and renamed.
    # From the current folder, so that a relative path is valid.
    clone_normal "$1" "$dir/.clone"
    # shellcheck disable=SC2034 # read by gmc_git
    GMC_REPO=$dir/.clone

    # The HEAD of a clone is the default branch of the repository.
    gmc_call symbolic-ref --short HEAD ||
        gmc_die "$GMC_E_NOTFOUND" "the repository has no main branch: its HEAD is not a branch"
    branch=$GMC_OUT
    gmc_ref_sha "refs/heads/$branch" ||
        gmc_die "$GMC_E_NOTFOUND" "the main branch does not exist in the repository (is it empty?): $branch"

    clone_switch_to_development "$branch"
    branch=$GMC_BRANCH
    mv -- "$dir/.clone" "$dir/$branch" ||
        gmc_die "$GMC_E_ERROR" "cannot create the folder: $dir/$branch"

    GMC_CLONE_DIR=""
    printf '%s\n' "$dir/$branch"
}
