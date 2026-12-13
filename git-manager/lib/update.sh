# shellcheck shell=bash
# update.sh -- the `update` subcommand: its help and auxiliaries.
# Sourced by git-manager.sh, after common.sh; never run.

help_update() {
    cat <<'TXT'
Usage: git-manager.sh update N [--continue | --abort]

Merge origin/<base> into the branch of issue N, in its worktree, and push it. The worktree must
be clean (exit 15). Commits of origin/issue_N_SLUG that are not here are brought first, if it
is a fast forward (exit 12 if they have diverged). With the base already inside there is
nothing to merge, but the commits not pushed yet are pushed: run it again if a push failed. A
branch deleted in origin is not pushed again (use `push N`). Ignored files that the merge would
write over stop it (exit 15) before the merge.

With conflicts the merge is left half done and the exit code is 10: edit the files (no `git add`
needed) and run `update N --continue`, or `update N --abort`.

  --continue          Commit the merge and push it. Exit 10 if a conflicted file still has a
                      conflict block. Exit 15 if there are changes in other files, which would
                      not be in the commit: `git add` them or undo them. A conflicted file that
                      is left as one of the two sides, or deleted, is reported on stderr. Exit 2
                      if no merge is in progress. A conflicted submodule needs its commit in the
                      index: `git update-index --cacheinfo 160000,SHA,PATH` (check SHA out in the
                      submodule first if it is initialized).
  --abort             Undo the merge, also the edits made to solve it.

Text output: what was done; with exit 10, the conflicted files, one per line.
JSON: fusionada (the base branch was merged into the branch by this run), sha (HEAD of the
worktree).
JSON with exit 10: conflictos (the conflicted files, or those that still have blocks).
TXT
    help_global_options
}

# update_done WORKTREE MERGED(true|false) TEXT
update_done() {
    if ((GMC_JSON)); then
        gmc_run -C "$1" rev-parse HEAD
        printf '{"fusionada":%s,"sha":%s}\n' "$2" "$(gmc_json_str "$GMC_OUT")"
    else
        printf '%s\n' "$3"
    fi
}

# update_conflicts MESSAGE FILE... -- prints the files and exits 10.
update_conflicts() {
    local message=$1
    shift
    if ((GMC_JSON)); then
        printf '{"conflictos":%s}\n' "$(gmc_json_list "$@")"
    else
        printf '%s\n' "$@"
    fi
    gmc_die "$GMC_E_CONFLICT" "$message"
}

# update_push N BRANCH -- the push of `update`: if it fails, what is committed
# stays and running `update` again pushes it.
update_push() {
    local rc=0
    # Origin is asked: --continue does not fetch.
    (
        gmc_remote_sha "$2"
        if [[ -z $GMC_SHA ]] && gmc_was_pushed "$2"; then
            gmc_warn "$2 was deleted in origin: it is not pushed again (use push $1)"
        else
            gmc_push "$2"
        fi
    ) || rc=$?
    if ((rc != 0)); then
        gmc_error "$2 is not pushed: what is committed is kept, run update $1 again"
        exit "$rc"
    fi
}

# require_no_overwrite N WORKTREE FROM TO -- exit 15 if going from FROM to TO
# would write over files that git does not track.
require_no_overwrite() {
    gmc_overwritten "$2" "$3" "$4"
    if ((${#GMC_ITEMS[@]} > 0)); then
        gmc_die "$GMC_E_DIRTY" "the merge would write over ignored files of $2: $(gmc_join_list "${GMC_ITEMS[@]}");" \
            "move them away and run update $1 again"
    fi
}

# update_merge N BRANCH WORKTREE
update_merge() {
    local n=$1 branch=$2 path=$3 base head there
    if gmc_merge_in_progress "$path"; then
        gmc_die "$GMC_E_DIRTY" "a merge is half done in $path: run update $n --continue or update $n --abort"
    fi
    if ! gmc_is_clean "$path"; then
        gmc_die "$GMC_E_DIRTY" "the worktree is not clean: $path"$'\n'"$GMC_OUT"
    fi
    gmc_fetch
    gmc_require_base
    base=$GMC_SHA
    # No setting of the person changes what a merge does: mergeoptions could make
    # it a squash or take one side, and rerere could solve a conflict unseen.
    local -a merge=(-C "$path" -c rerere.enabled=false -c "branch.$branch.mergeoptions=" merge
        --no-edit --ff --no-squash --commit --no-stat)

    gmc_run -C "$path" rev-parse --verify HEAD
    head=$GMC_OUT
    if gmc_ref_sha "refs/remotes/origin/$branch" && ! gmc_is_ancestor "$GMC_SHA" "$head"; then
        there=$GMC_SHA
        if ! gmc_is_ancestor "$head" "$there"; then
            gmc_die "$GMC_E_ORIGIN_MOVED" "$branch and origin/$branch have diverged"
        fi
        require_no_overwrite "$n" "$path" "$head" "$there"
        gmc_run "${merge[@]}" --ff-only "$there"
        head=$there
    fi

    if gmc_is_ancestor "$base" "$head"; then
        update_push "$n" "$branch"
        update_done "$path" false "nothing to bring"
        return
    fi

    local -a predicted=()
    gmc_merge_conflicts "$path" "$head" "$base"
    predicted=(${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"})
    require_no_overwrite "$n" "$path" "$head" "$GMC_TREE"

    # The short name makes a better message, unless a local ref hides it.
    local source="origin/$GMC_BASE"
    if gmc_ref_sha "refs/heads/$source" || gmc_ref_sha "refs/tags/$source"; then
        source="refs/remotes/$source"
    fi
    if ! gmc_call "${merge[@]}" "$source"; then
        local said="${GMC_ERR:-$GMC_OUT}"
        if ! gmc_merge_in_progress "$path"; then
            gmc_die "$GMC_E_ERROR" "git merge failed, nothing is merged: $said"
        fi
        gmc_conflicted "$path"
        local -a files=()
        local file
        for file in ${GMC_CONFLICTED[@]+"${GMC_CONFLICTED[@]}"}; do
            files+=("$file")
        done
        if ((${#files[@]} == 0)); then
            files=(${predicted[@]+"${predicted[@]}"})
        fi
        if ((${#files[@]} > 0)); then
            update_conflicts "conflicts merging origin/$GMC_BASE in $path: solve them and run update $n --continue" \
                "${files[@]}"
        fi
        gmc_die "$GMC_E_ERROR" "the merge commit was not made (a hook?): $said"$'\n'"the merge is half" \
            "done in $path: fix it and run update $n --continue, or update $n --abort"
    fi
    update_push "$n" "$branch"
    update_done "$path" true "merged origin/$GMC_BASE"
}

# blocks_left WORKTREE PATH -- sets GMC_ITEMS to the "file:line" of what is left
# of the conflict in PATH: whole blocks, or a lone first or last mark of this
# merge. A file that is as one of its sides has nothing left by git.
blocks_left() {
    local path=$2 file="$1/$2" side size=7 lines line
    GMC_ITEMS=()
    if [[ -L $file || ! -f $file ]]; then
        return 0
    fi
    gmc_run -C "$1" hash-object -- "$path"
    for side in ${GMC_SIDES[$path]}; do
        if [[ $side == [23]:*:"$GMC_OUT" ]]; then
            return 0
        fi
    done
    gmc_call_z -C "$1" check-attr -z conflict-marker-size -- "$path" || gmc_die_git
    if [[ ${GMC_ITEMS[2]-} =~ ^[123456789][0123456789]{0,3}$ ]]; then
        size=${GMC_ITEMS[2]}
    fi
    GMC_ITEMS=()
    lines=$(gmc_conflict_blocks "" "$size" <"$file") || gmc_die "$GMC_E_ERROR" "cannot read $file"
    if [[ -z $lines ]]; then
        lines=$(GMC_THEIRS="origin/$GMC_BASE" LC_ALL=C awk -v size="$size" '
            BEGIN {
                for (i = 0; i < size; i++) {
                    left = left "<"
                    right = right ">"
                }
                theirs = ENVIRON["GMC_THEIRS"]
            }
            { sub(/\r+$/, ""); mark = $0; sub(/:.*/, "", mark) }
            mark == left " HEAD" || mark == right " " theirs || mark == right " refs/remotes/" theirs {
                print ":" NR
            }
        ' <"$file") || gmc_die "$GMC_E_ERROR" "cannot read $file"
    fi
    while IFS= read -r line; do
        if [[ -n $line ]]; then
            GMC_ITEMS+=("$path$line")
        fi
    done <<<"$lines"
}

# report_taken WORKTREE PATH -- warns if the conflict of PATH was not merged but
# settled for one side, so that nothing of the other is lost without saying so.
report_taken() {
    local path=$2 file="$1/$2" side ours="" theirs="" now=""
    for side in ${GMC_SIDES[$path]}; do
        case $side in
            2:*) ours=${side##*:} ;;
            3:*) theirs=${side##*:} ;;
        esac
    done
    if [[ -z $ours$theirs ]]; then
        return 0 # deleted by both
    fi
    if [[ -L $file ]]; then
        now=$(printf '%s' "$(readlink "$file")" | gmc_git hash-object --stdin) || gmc_die "$GMC_E_ERROR" "cannot read $file"
    elif [[ -f $file ]]; then
        gmc_run -C "$1" hash-object -- "$path"
        now=$GMC_OUT
    elif [[ ! -e $file ]]; then
        gmc_warn "$path: the conflict is solved by deleting it"
        return 0
    fi
    if [[ -n $ours && $now == "$ours" ]]; then
        gmc_warn "$path: left as in the issue (HEAD); nothing of origin/$GMC_BASE is in it"
    elif [[ -n $theirs && $now == "$theirs" ]]; then
        gmc_warn "$path: left as in origin/$GMC_BASE; nothing of the issue is in it"
    elif [[ -z $ours || -z $theirs ]]; then
        gmc_warn "$path: kept, although only one side has it (deleted or renamed in the other)"
    fi
}

# update_continue N BRANCH WORKTREE -- commits the merge that somebody solved by
# editing files, and pushes it. Everything is checked before touching the index.
update_continue() {
    local n=$1 branch=$2 path=$3 file entry
    if ! gmc_merge_in_progress "$path"; then
        gmc_usage_error "no merge in progress in $path (if it is committed but not pushed, run update $n)"
    fi
    gmc_conflicted "$path"

    local -a left=() blocks=() pending=() submodules=()
    for file in ${GMC_CONFLICTED[@]+"${GMC_CONFLICTED[@]}"}; do
        if [[ " ${GMC_SIDES[$file]}" == *:160000:* ]]; then
            if [[ -n ${GMC_UNMERGED[$file]+x} ]]; then
                submodules+=("$file")
            fi
            continue
        fi
        blocks_left "$path" "$file"
        if ((${#GMC_ITEMS[@]} > 0)); then
            left+=("$file")
            blocks+=("${GMC_ITEMS[@]}")
        fi
    done
    if ((${#left[@]} > 0)); then
        update_conflicts "conflict blocks left: $(gmc_join_list "${blocks[@]}")" "${left[@]}"
    fi
    if ((${#submodules[@]} > 0)); then
        update_conflicts "conflicts of submodules, choose their commit with git update-index --cacheinfo 160000,SHA,PATH: $(gmc_join_list "${submodules[@]}")" \
            "${submodules[@]}"
    fi

    # What is changed or new and is not a conflict would stay out of the commit.
    gmc_call_z -C "$path" status --porcelain -z --no-renames --untracked-files=normal \
        --ignore-submodules=dirty || gmc_die_git
    for entry in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
        file=${entry:3}
        if [[ -z ${GMC_UNMERGED[$file]+x} && ${entry:1:1} != " " ]]; then
            pending+=("$file")
        fi
    done
    if ((${#pending[@]} > 0)); then
        gmc_die "$GMC_E_DIRTY" "changes that would not be in the merge commit: $(gmc_join_list "${pending[@]}");" \
            "git add them (in $path) to include them, or undo them, and run update $n --continue again"
    fi

    local -a removed=() present=()
    for file in ${GMC_CONFLICTED[@]+"${GMC_CONFLICTED[@]}"}; do
        report_taken "$path" "$file"
        if [[ -z ${GMC_UNMERGED[$file]+x} ]]; then
            continue
        elif [[ -e $path/$file || -L $path/$file ]]; then
            present+=("$file")
        else
            removed+=("$file")
        fi
    done
    if ((${#removed[@]} + ${#present[@]} > 0)); then
        local list rc=0
        list=$(gmc_temp) || exit
        # The removals first: a file may give way to a folder.
        printf '%s\0' ${removed[@]+"${removed[@]}"} ${present[@]+"${present[@]}"} >"$list"
        # update-index and not add: add refuses the paths that .gitignore names.
        gmc_call -C "$path" update-index --add --remove -z --stdin <"$list" || rc=$?
        rm -f "$list"
        if ((rc != 0)); then
            gmc_die_git
        fi
    fi
    # strip: without the "# Conflicts:" lines of the message of git.
    if ! gmc_call -C "$path" commit --quiet --no-edit --cleanup=strip; then
        gmc_die "$GMC_E_ERROR" "git commit failed (a hook?): ${GMC_ERR:-$GMC_OUT}"$'\n'"the merge is still half" \
            "done in $path: fix it and run update $n --continue again, or update $n --abort"
    fi
    update_push "$n" "$branch"
    update_done "$path" true "merged origin/$GMC_BASE"
}

# update_abort WORKTREE
update_abort() {
    local path=$1 file
    if ! gmc_merge_in_progress "$path"; then
        gmc_usage_error "no merge in progress in $path"
    fi
    if ! gmc_call -C "$path" merge --abort; then
        # git refuses if a file that the merge brought was edited afterwards: it
        # is an edit of the solution, which the abort discards anyway.
        local -a edited=()
        local -A merged=()
        gmc_conflicted "$path"
        gmc_call_z -C "$path" diff --cached --name-only --no-renames -z HEAD -- || gmc_die_git
        for file in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
            merged[$file]=1
        done
        gmc_call_z -C "$path" diff --name-only --no-renames -z -- || gmc_die_git
        for file in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
            if [[ -n ${merged[$file]+x} && -z ${GMC_UNMERGED[$file]+x} ]]; then
                edited+=("$file")
            fi
        done
        if ((${#edited[@]} > 0)); then
            gmc_warn "discarding the edits of files of the merge: $(gmc_join_list "${edited[@]}")"
            gmc_run -C "$path" --literal-pathspecs checkout --quiet -- "${edited[@]}"
        fi
        gmc_run -C "$path" merge --abort
    fi
    if ! gmc_is_clean "$path"; then
        gmc_warn "changes made outside the merge are still in $path:"$'\n'"$GMC_OUT"
    fi
    update_done "$path" false "merge aborted"
}

cmd_update() {
    local action=merge positional=()
    while (($# > 0)); do
        case $1 in
            --continue | --abort)
                if [[ $action != merge && $action != "${1#--}" ]]; then
                    gmc_usage_error "update: --continue and --abort cannot go together"
                fi
                action=${1#--}
                shift
                ;;
            -*) gmc_usage_error "update: unknown option: ${1%%=*}" ;;
            *)
                positional+=("$1")
                shift
                ;;
        esac
    done
    if ((${#positional[@]} != 1)); then
        gmc_usage_error "usage: $GMC_CMD update N [--continue | --abort]"
    fi
    gmc_parse_number "${positional[0]}"
    local n=$GMC_NUMBER

    gmc_init
    gmc_require_issue_folder "$n"
    case $action in
        merge) update_merge "$n" "$GMC_BRANCH" "$GMC_WORKTREE" ;;
        continue) update_continue "$n" "$GMC_BRANCH" "$GMC_WORKTREE" ;;
        abort) update_abort "$GMC_WORKTREE" ;;
    esac
}
