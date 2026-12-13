# shellcheck shell=bash
# remove.sh -- the `remove` subcommand: its help and auxiliaries.
# Sourced by git-manager.sh, after common.sh; never run.

help_remove() {
    cat <<'TXT'
Usage: git-manager.sh remove N [--conservar-remota]

Throw away the work of issue N: remove its worktree, its branch in origin and its local branch,
also with commits that are nowhere else. The worktree is removed without forcing (exit 15 if it
has changes, untracked files or a merge half done; ignored files go with it). The base branch is
never removed, nor a branch in use in the main folder or in another worktree (exit 1).

The branch in origin is only deleted if all its commits are in the local one: else exit 12 and
nothing is removed. One that is not in origin is not an error.

Run it again after a failure. Without a worktree, it takes the local branch issue_N_... that was
pushed (exit 3 with none, also when all is already removed; exit 2 with several).

Options:
  --conservar-remota  Keep the branch in origin; origin is not even contacted.

Text output: "removed BRANCH".
JSON: rama, sha (the commit the local branch was at), rama_remota_borrada (deleted by this run).
TXT
    help_global_options
}

# remove_find_branch N -- for a `remove` that was cut after removing the
# worktree: sets GMC_BRANCH to the local branch issue_N_... that was pushed.
# Exit 3 with none, 2 with several. Other names with the number (release-N) and
# branches never pushed are not taken: nothing says that they are of this issue.
remove_find_branch() {
    local n=$1 ref name refs
    local -a matches=() unpushed=()
    gmc_run for-each-ref --format='%(refname)' refs/heads/
    refs=$GMC_OUT
    while IFS= read -r ref; do
        name=${ref#refs/heads/}
        if [[ $name != "issue_${n}_"* || $name == "$GMC_BASE" ]]; then
            continue
        fi
        if gmc_was_pushed "$name"; then
            matches+=("$name")
        else
            unpushed+=("$name")
        fi
    done <<<"$refs"
    if ((${#matches[@]} > 1)); then
        gmc_usage_error "several branches of issue $n without worktree: $(gmc_join_list "${matches[@]}")"
    fi
    if ((${#matches[@]} == 0)); then
        if ((${#unpushed[@]} > 0)); then
            gmc_die "$GMC_E_NOTFOUND" "no worktree for issue $n; never pushed, so left alone" \
                "(git branch -D removes a branch): $(gmc_join_list "${unpushed[@]}")"
        fi
        gmc_die "$GMC_E_NOTFOUND" "no worktree for issue $n"
    fi
    GMC_BRANCH=${matches[0]}
}

# remove_branch_user BRANCH WORKTREE -- sets GMC_FOLDER to a folder, other than
# WORKTREE, that has BRANCH checked out or is rebasing or bisecting it (the main
# folder too); returns 1 if there is none.
remove_branch_user() {
    local i dir file name
    gmc_list_worktrees
    for ((i = 0; i < ${#GMC_WT_PATHS[@]}; i++)); do
        dir=${GMC_WT_PATHS[i]}
        GMC_FOLDER=$dir
        if [[ ${GMC_WT_BRANCHES[i]} == "$1" ]]; then
            if [[ $dir != "$2" ]]; then
                return 0
            fi
        elif [[ -z ${GMC_WT_BRANCHES[i]} && -e $dir/.git ]]; then
            # HEAD is detached while rebasing or bisecting.
            for file in rebase-merge/head-name rebase-apply/head-name BISECT_START; do
                gmc_run -C "$dir" rev-parse --path-format=absolute --git-path "$file"
                if [[ -f $GMC_OUT ]]; then
                    name=$(<"$GMC_OUT")
                    if [[ ${name#refs/heads/} == "$1" ]]; then
                        return 0
                    fi
                fi
            done
        fi
    done
    GMC_FOLDER=""
    return 1
}

# remove_check_remote BRANCH SHA -- sets GMC_SHA to the commit of BRANCH in
# origin, "" if it is not there. Exit 12 if it has commits that SHA, the local
# branch, has not: deleting it would lose them unseen.
remove_check_remote() {
    local there
    gmc_remote_sha "$1"
    there=$GMC_SHA
    if [[ -z $there ]]; then
        return 0
    fi
    # A commit that is not even here is not in the local branch.
    if ! gmc_commit_id "$there" || ! gmc_is_ancestor "$there" "$2"; then
        gmc_die "$GMC_E_ORIGIN_MOVED" "origin/$1 has commits that are not in the local branch" \
            "(--conservar-remota removes only what is local)"
    fi
    GMC_SHA=$there
}

cmd_remove() {
    local keep=0 positional=()
    while (($# > 0)); do
        case $1 in
            --conservar-remota)
                keep=1
                shift
                ;;
            -*) gmc_usage_error "remove: unknown option: ${1%%=*}" ;;
            *)
                positional+=("$1")
                shift
                ;;
        esac
    done
    if ((${#positional[@]} != 1)); then
        gmc_usage_error "usage: $GMC_CMD remove N [--conservar-remota]"
    fi
    gmc_parse_number "${positional[0]}"
    local n=$GMC_NUMBER

    gmc_init
    # With --conservar-remota nothing talks to origin.
    ((keep)) || gmc_require_origin
    local branch path=""
    if gmc_find_worktree "$n"; then
        branch=$GMC_BRANCH
        path=$GMC_WORKTREE
    else
        remove_find_branch "$n"
        branch=$GMC_BRANCH
    fi

    # Everything that can stop us is checked before removing anything.
    if [[ $branch == "$GMC_BASE" ]]; then
        gmc_usage_error "the worktree of issue $n is on the base branch: $path"
    fi
    if remove_branch_user "$branch" "$path"; then
        gmc_die "$GMC_E_ERROR" "$branch is in use in $GMC_FOLDER: nothing is removed"
    fi
    if [[ -n $path && -d $path ]]; then
        gmc_require_removable "$n" "$path"
    fi
    gmc_run rev-parse --verify "refs/heads/$branch^{commit}"
    local checked=$GMC_OUT deleted=false
    ((keep)) || remove_check_remote "$branch" "$checked"

    gmc_drop_worktree "$path"
    # Origin before the local branch: after a cut or a failure, that branch is
    # what `remove` finds when it is run again.
    if ! ((keep)); then
        # Asked again: the removal of the worktree may have taken a while.
        remove_check_remote "$branch" "$checked"
        if [[ -n $GMC_SHA ]]; then
            if gmc_call push --quiet origin --delete "refs/heads/$branch"; then
                deleted=true
            else
                local said=$GMC_ERR code
                code=$(gmc_push_code "$said")
                # Somebody else may have deleted it in between.
                gmc_remote_sha "$branch"
                if [[ -n $GMC_SHA ]]; then
                    gmc_die "$code" "$branch is not deleted in origin, the local branch is kept: $said"
                fi
            fi
        fi
    fi
    gmc_drop_local_branch "$branch" "$checked"

    if ((GMC_JSON)); then
        printf '{"rama":%s,"sha":%s,"rama_remota_borrada":%s}\n' \
            "$(gmc_json_str "$branch")" "$(gmc_json_str "$checked")" "$deleted"
    else
        printf 'removed %s\n' "$branch"
    fi
}
