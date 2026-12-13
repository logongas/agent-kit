# shellcheck shell=bash
# start.sh -- the `start` subcommand: its help and auxiliaries.
# Sourced by git-manager.sh, after common.sh; never run.

help_start() {
    cat <<'TXT'
Usage: git-manager.sh start N SLUG [--carpeta DIR]

Create the branch issue_N_SLUG from origin/<base> and its worktree, and push the branch, which
tracks origin/issue_N_SLUG. SLUG is [a-z0-9_]+. The files of the main folder are not touched.

An existing branch is used: the one of origin (a local one behind it is fast forwarded; exit 12
if they have diverged) or a local one, which is pushed unless it was deleted in origin. If issue
N already has a worktree nothing is done, except pushing its branch if a push of `start`
failed: after such a failure, run `start` again.

Options:
  --carpeta DIR       Folder where the worktree goes, as <repository>-wt-<branch> (default:
                      the parent of the main folder).

Text output: the path of the worktree.
JSON: rama, worktree, sha (HEAD of the worktree), creada (true if the branch is new, made from
the base by this run).
TXT
    help_global_options
}

# start_push BRANCH WORKTREE -- the push of `start`: if it fails, the worktree
# stays and running `start` again finishes the job.
start_push() {
    local rc=0
    (gmc_push "$1") || rc=$?
    if ((rc != 0)); then
        gmc_error "the worktree $2 is there but $1 is not pushed: run start again"
        exit "$rc"
    fi
}

# start_output BRANCH WORKTREE CREATED(true|false)
start_output() {
    if ((GMC_JSON)); then
        gmc_run -C "$2" rev-parse HEAD
        printf '{"rama":%s,"worktree":%s,"sha":%s,"creada":%s}\n' \
            "$(gmc_json_str "$1")" "$(gmc_json_str "$2")" "$(gmc_json_str "$GMC_OUT")" "$3"
    else
        printf '%s\n' "$2"
    fi
}

cmd_start() {
    local parent="" positional=()
    while (($# > 0)); do
        case $1 in
            --carpeta | --carpeta=*)
                gmc_opt_value "$@"
                parent=$GMC_VAL
                shift "$GMC_SHIFT"
                if [[ -z $parent ]]; then
                    gmc_usage_error "option --carpeta requires a non-empty value"
                fi
                ;;
            -*) gmc_usage_error "start: unknown option: ${1%%=*}" ;;
            *)
                positional+=("$1")
                shift
                ;;
        esac
    done
    if ((${#positional[@]} != 2)); then
        gmc_usage_error "usage: $GMC_CMD start N SLUG [--carpeta DIR]"
    fi
    gmc_parse_number "${positional[0]}"
    local n=$GMC_NUMBER slug=${positional[1]}
    # The characters are listed: in a UTF-8 locale a range matches others.
    if [[ ! $slug =~ ^[abcdefghijklmnopqrstuvwxyz0123456789_]+$ ]]; then
        gmc_usage_error "invalid slug (only a-z, 0-9 and _): $slug"
    fi

    gmc_init
    gmc_fetch

    local branch path
    if gmc_find_worktree "$n"; then
        branch=$GMC_BRANCH
        path=$GMC_WORKTREE
        if [[ -d $path ]]; then
            # Nothing to do, except finishing a `start` whose push failed.
            if [[ $branch == "issue_${n}_"* ]] &&
                ! gmc_ref_sha "refs/remotes/origin/$branch" && ! gmc_was_pushed "$branch"; then
                start_push "$branch" "$path"
            fi
            start_output "$branch" "$path" false
            return
        fi
        # Deleted by hand: forget it (git refuses if it is locked) and create it.
        gmc_run worktree remove "$path"
        gmc_list_worktrees
    fi

    branch="issue_${n}_$slug"
    # A relative --carpeta is relative to the current folder, not to the main one.
    if [[ -z $parent ]]; then
        parent=$(dirname "$GMC_REPO")
    elif [[ $parent != /* && $parent != [A-Za-z]:* ]]; then
        parent=$PWD/$parent
    fi
    path="${parent%/}/${GMC_REPO##*/}-wt-$branch"

    # Everything that can stop us is checked before creating anything.
    local i
    for ((i = 0; i < ${#GMC_WT_PATHS[@]}; i++)); do
        if [[ ${GMC_WT_BRANCHES[i]} == "$branch" ]]; then
            gmc_die "$GMC_E_ERROR" "$branch is already checked out in ${GMC_WT_PATHS[i]}"
        fi
    done
    if [[ -e $path || -L $path ]]; then
        if [[ -L $path || ! -d $path || -n $(ls -A -- "$path") ]]; then
            gmc_die "$GMC_E_ERROR" "the folder of the worktree already exists: $path"
        fi
    fi

    local here="" there="" created=false
    if gmc_ref_sha "refs/heads/$branch"; then here=$GMC_SHA; fi
    if gmc_ref_sha "refs/remotes/origin/$branch"; then there=$GMC_SHA; fi

    if [[ -n $here ]]; then
        if [[ -n $there ]] && ! gmc_is_ancestor "$there" "$here"; then
            if ! gmc_is_ancestor "$here" "$there"; then
                gmc_die "$GMC_E_ORIGIN_MOVED" "$branch and origin/$branch have diverged"
            fi
            # Fast forward; the branch is not checked out anywhere.
            gmc_run update-ref "refs/heads/$branch" "$there" "$here"
        fi
        gmc_run worktree add --quiet "$path" "$branch"
    elif [[ -n $there ]]; then
        gmc_run worktree add --quiet --no-track -b "$branch" "$path" "refs/remotes/origin/$branch"
    else
        gmc_require_base
        # A branch deleted halfway leaves its configuration: the new one was never pushed.
        gmc_call config --remove-section "branch.$branch" || true
        # --no-track: whatever branch.autoSetupMerge says, never origin/<base>.
        gmc_run worktree add --quiet --no-track -b "$branch" "$path" "refs/remotes/origin/$GMC_BASE"
        created=true
    fi
    # The path as git says it, the same one a second `start` prints.
    gmc_require_worktree "$n"
    path=$GMC_WORKTREE

    if [[ -n $there ]]; then
        gmc_set_upstream "$branch"
    elif gmc_was_pushed "$branch"; then
        gmc_warn "$branch was deleted in origin: it is not pushed again"
    else
        start_push "$branch" "$path"
    fi
    start_output "$branch" "$path" "$created"
}
