# shellcheck shell=bash
# pull.sh -- the `pull` subcommand: its help.
# Sourced by git-manager.sh, after common.sh; never run.

help_pull() {
    cat <<'TXT'
Usage: git-manager.sh pull N

Bring the commits of origin/issue_N_SLUG to the branch of issue N, in its worktree, only if it is
a fast forward. It never merges the base branch (see update) and pushes nothing. The worktree must
be clean, with no merge half done (exit 15). Ignored files that the fast forward would write over
stop it too (exit 15).

With nothing to bring (the branch is not in origin, or it already has all its commits) nothing
changes and the exit code is 0. Exit 12 if the branch and origin have diverged, and nothing is
touched.

Text output: the SHA of HEAD of the worktree.
JSON: rama, sha (HEAD of the worktree), avanzada (true if this run moved the branch).
TXT
    help_global_options
}

cmd_pull() {
    local positional=()
    while (($# > 0)); do
        case $1 in
            -*) gmc_usage_error "pull: unknown option: ${1%%=*}" ;;
            *)
                positional+=("$1")
                shift
                ;;
        esac
    done
    if ((${#positional[@]} != 1)); then
        gmc_usage_error "usage: $GMC_CMD pull N"
    fi
    gmc_parse_number "${positional[0]}"
    local n=$GMC_NUMBER

    gmc_init
    gmc_require_issue_folder "$n"
    local branch=$GMC_BRANCH path=$GMC_WORKTREE
    if gmc_merge_in_progress "$path"; then
        gmc_die "$GMC_E_DIRTY" "a merge is half done in $path: run update $n --continue or update $n --abort"
    fi
    if ! gmc_is_clean "$path"; then
        gmc_die "$GMC_E_DIRTY" "the worktree is not clean: $path"$'\n'"$GMC_OUT"
    fi
    gmc_fetch
    gmc_run -C "$path" rev-parse --verify HEAD
    local head=$GMC_OUT advanced=false

    if gmc_ref_sha "refs/remotes/origin/$branch" && ! gmc_is_ancestor "$GMC_SHA" "$head"; then
        local there=$GMC_SHA
        if ! gmc_is_ancestor "$head" "$there"; then
            gmc_die "$GMC_E_ORIGIN_MOVED" "$branch and origin/$branch have diverged"
        fi
        gmc_require_no_overwrite pull "$n" "$path" "$head" "$there"
        # As in update: mergeoptions of the person could make it a squash.
        gmc_run -C "$path" -c "branch.$branch.mergeoptions=" merge --ff-only --no-squash --commit \
            --no-stat --quiet "$there"
        head=$there
        advanced=true
    fi

    if ((GMC_JSON)); then
        printf '{"rama":%s,"sha":%s,"avanzada":%s}\n' \
            "$(gmc_json_str "$branch")" "$(gmc_json_str "$head")" "$advanced"
    else
        printf '%s\n' "$head"
    fi
}
