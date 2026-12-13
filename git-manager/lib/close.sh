# shellcheck shell=bash
# close.sh -- the `close` subcommand: its help and auxiliaries.
# Sourced by git-manager.sh, after common.sh; never run.

help_close() {
    cat <<'TXT'
Usage: git-manager.sh close N -m MESSAGE [--fichero DEST=SOURCE]... [--verificar COMMAND]

Squash the branch of issue N into one commit on origin/<base>, push it and remove the worktree
and the branches of the issue. The worktree must be clean (exit 15) and the base branch must
already be inside the issue (else exit 11: run `update N` first). The branch of the issue is
pushed first (exit 12 if origin has commits that are not here). The commit is made in a
temporary worktree: the main folder is only fast forwarded at the end, if it is on the base
branch and clean. Nothing to merge is exit 14. If the push to the base branch is rejected
because somebody pushed before, exit 12: run `update N` and `close` again. After the push, if
the commit differs from the issue (a hook changed it), exit 16 and nothing is removed.

Run it again with the same arguments after a failure: if the commit is already in origin/<base>
only the cleanup is done. The branch in origin is deleted only if it is still at the commit that
was checked; the worktree is removed without forcing (exit 15 if it has files).

Options:
  -m MESSAGE          Message of the commit (required).
  --fichero DEST=SOURCE
                      Add the file SOURCE (relative to the current folder) to the commit as
                      DEST, a path relative to the repository, without '..', '.git' or symbolic
                      links (repeatable).
  --verificar COMMAND
                      Run COMMAND with `sh -c` in the temporary worktree before pushing; it gets
                      GIT_MANAGER_WORKTREE and GIT_MANAGER_SQUASH. Its output goes to stderr and
                      it has no input. If it fails, nothing is pushed (exit 13). What it changes
                      there is not part of the commit.

Text output: the SHA of the commit.
JSON: squash, rama, rama_remota_borrada, base_local_actualizada.
JSON with exit 16: squash, ficheros (those that differ).
TXT
    help_global_options
}

# The state of `close`. The --fichero pairs: path in the repository and file.
CLOSE_DESTS=()
CLOSE_SOURCES=()
CLOSE_TEMP=""     # temporary folder of the worktree of the squash
CLOSE_SQUASH=""   # the commit published in origin/<base>
CLOSE_SQUASHED="" # the commit of the issue squashed by this run, "" if none

# close_check_dest PATH -- exit 2 unless PATH is a file path inside the repository.
close_check_dest() {
    local rest=$1 part name
    if [[ -z $1 || $1 == /* || $1 == [A-Za-z]:* || $1 == *\\* || $1 == */ ]]; then
        gmc_usage_error "--fichero: the destination must be a relative path of a file: $1"
    fi
    while [[ -n $rest ]]; do
        part=${rest%%/*}
        if [[ $rest == */* ]]; then rest=${rest#*/}; else rest=""; fi
        # .git also as Windows would read it.
        name=${part,,}
        while [[ $name == *[." "] ]]; do
            name=${name%?}
        done
        if [[ -z $part || $part == . || $part == .. || $name == .git || $name == git~1 ]]; then
            gmc_usage_error "--fichero: the destination cannot have '$part' in it: $1"
        fi
    done
}

# close_add_file WORKTREE DEST SOURCE -- copies SOURCE to DEST and stages it. No
# part of DEST may be a symbolic link or a submodule: nothing is written outside.
close_add_file() {
    local wt=$1 dest=$2 rest=$2 prefix="" item
    while :; do
        prefix+=${rest%%/*}
        gmc_call_z -C "$wt" --literal-pathspecs ls-files --stage -z -- "$prefix" || gmc_die_git
        for item in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
            if [[ ${item#*$'\t'} == "$prefix" && ($item == 120000\ * || $item == 160000\ *) ]]; then
                gmc_usage_error "--fichero: $dest goes through a symbolic link or a submodule: $prefix"
            fi
        done
        if [[ -L $wt/$prefix ]]; then
            gmc_usage_error "--fichero: $dest goes through a symbolic link: $prefix"
        fi
        if [[ $rest != */* ]]; then
            if [[ -e $wt/$prefix && ! -f $wt/$prefix ]]; then
                gmc_usage_error "--fichero: the destination is not a file: $dest"
            fi
            break
        fi
        if [[ -e $wt/$prefix && ! -d $wt/$prefix ]]; then
            gmc_usage_error "--fichero: $prefix is not a folder: $dest"
        fi
        rest=${rest#*/}
        prefix+=/
    done
    if [[ $dest == */* ]]; then
        mkdir -p -- "$wt/${dest%/*}" || gmc_die "$GMC_E_ERROR" "cannot create the folder of $dest"
    fi
    cp -- "$3" "$wt/$dest" || gmc_die "$GMC_E_ERROR" "cannot copy $3 to $dest"
    gmc_run -C "$wt" update-index --add -- "$dest"
}

# close_differences A B -- sets GMC_ITEMS to the files that differ between the
# commits A and B, leaving out the destinations of --fichero.
close_differences() {
    local path dest
    local -a kept=()
    local -A skip=()
    for dest in ${CLOSE_DESTS[@]+"${CLOSE_DESTS[@]}"}; do
        skip[$dest]=1
    done
    # diff-tree is plumbing: no configuration of the person changes its list.
    gmc_call_z diff-tree -r -z --name-only --no-renames "$1" "$2" -- || gmc_die_git
    for path in ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"}; do
        if [[ -z ${skip[$path]+x} ]]; then
            kept+=("$path")
        fi
    done
    GMC_ITEMS=(${kept[@]+"${kept[@]}"})
}

# close_find_squash HEAD MESSAGE -- looks in origin/<base>, out of HEAD, for the
# squash of HEAD already published: a commit with that message, made on top of a
# commit that HEAD has, that changes something and leaves the files as in HEAD
# (but the --fichero ones). Sets GMC_SHA and returns 0, else returns 1.
close_find_squash() {
    local head=$1 wanted said i sha parent
    local -a log=()
    wanted=$(printf '%s\n' "$2" | gmc_git stripspace) || gmc_die "$GMC_E_ERROR" "git stripspace failed"
    gmc_call_z log -z --no-show-signature --encoding=UTF-8 --format=%H%x00%P%x00%B \
        "refs/remotes/origin/$GMC_BASE" "^$head" -- || gmc_die_git
    log=(${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"})
    for ((i = 0; i + 2 < ${#log[@]}; i += 3)); do
        sha=${log[i]}
        parent=${log[i + 1]}
        said=$(printf '%s\n' "${log[i + 2]}" | gmc_git stripspace) || gmc_die "$GMC_E_ERROR" "git stripspace failed"
        if [[ $said != "$wanted" || -z $parent || $parent == *" "* ]] || ! gmc_is_ancestor "$parent" "$head"; then
            continue
        fi
        gmc_call diff-tree -r --name-only --no-renames "$parent" "$sha" -- || gmc_die_git
        if [[ -z $GMC_OUT ]]; then
            continue
        fi
        close_differences "$sha" "$head"
        if ((${#GMC_ITEMS[@]} == 0)); then
            GMC_SHA=$sha
            return 0
        fi
    done
    GMC_SHA=""
    return 1
}

# close_find_leftover N MESSAGE -- for a `close` cut after removing the worktree:
# the branch of issue N, pushed by it and not checked out anywhere, whose squash is
# published. Sets GMC_BRANCH and CLOSE_SQUASH; exit 3 with none, 2 with several.
# A branch whose squash is not published is never taken.
close_find_leftover() {
    local n=$1 ref name used other published=""
    local -a matches=()
    gmc_run for-each-ref --format='%(refname)' refs/heads/
    local refs=$GMC_OUT
    gmc_list_worktrees
    while IFS= read -r ref; do
        name=${ref#refs/heads/}
        if [[ -z $name || $name == "$GMC_BASE" ]] || ! gmc_has_number "$name" "$n"; then
            continue
        fi
        if [[ $name =~ ^issue_([0123456789]+)_ && ${BASH_REMATCH[1]} != "$n" ]]; then
            continue
        fi
        used=0
        for other in "${GMC_WT_BRANCHES[@]}"; do
            if [[ $other == "$name" ]]; then used=1; fi
        done
        if ((used)) || ! gmc_was_pushed "$name"; then
            continue
        fi
        gmc_run rev-parse --verify "$ref^{commit}"
        if close_find_squash "$GMC_OUT" "$2"; then
            matches+=("$name")
            published=$GMC_SHA
        fi
    done <<<"$refs"
    if ((${#matches[@]} == 0)); then
        gmc_die "$GMC_E_NOTFOUND" "no worktree for issue $n"
    fi
    if ((${#matches[@]} > 1)); then
        gmc_usage_error "several branches of issue $n without worktree are published: $(gmc_join_list "${matches[@]}")"
    fi
    GMC_BRANCH=${matches[0]}
    CLOSE_SQUASH=$published
}

# close_drop_temp -- removes the temporary worktree, if there is one. It is only a
# scratch copy of the squash, so what a hook or --verificar left in it goes too.
close_drop_temp() {
    local dir=$CLOSE_TEMP
    CLOSE_TEMP=""
    if [[ -z $dir ]]; then
        return 0
    fi
    if ! gmc_call worktree remove --force --force "$dir/wt"; then
        rm -rf -- "$dir/wt" || true
        gmc_call worktree remove --force --force "$dir/wt" || true
    fi
    rm -rf -- "$dir" || gmc_warn "cannot remove the temporary folder $dir"
    return 0
}

# close_publish N BRANCH WORKTREE MESSAGE VERIFY -- pushes the branch, squashes it
# on origin/<base> in a temporary worktree and pushes that commit. Sets
# CLOSE_SQUASH and CLOSE_SQUASHED.
close_publish() {
    local n=$1 branch=$2 path=$3 message=$4 verify=$5 head base wt i rc=0
    if [[ ! -d $path ]]; then
        gmc_die "$GMC_E_NOTFOUND" "the folder of the worktree of issue $n is missing: $path"
    fi
    for i in "${!CLOSE_SOURCES[@]}"; do
        if [[ ! -f ${CLOSE_SOURCES[i]} || ! -r ${CLOSE_SOURCES[i]} ]]; then
            gmc_die "$GMC_E_NOTFOUND" "--fichero: cannot read the file: ${CLOSE_SOURCES[i]}"
        fi
    done

    gmc_push "$branch"
    head=$GMC_SHA
    gmc_fetch
    gmc_require_base
    base=$GMC_SHA
    if ! gmc_is_ancestor "$base" "$head"; then
        gmc_die "$GMC_E_BASE_MISSING" "origin/$GMC_BASE is not inside $branch: run update $n and close again"
    fi

    # The temporary worktree goes away however this ends.
    trap close_drop_temp EXIT
    trap 'exit 129' HUP
    trap 'exit 130' INT
    trap 'exit 141' PIPE
    trap 'exit 143' TERM
    CLOSE_TEMP=$(mktemp -d "${TMPDIR:-/tmp}/git-manager-close.XXXXXX") ||
        gmc_die "$GMC_E_ERROR" "cannot create a temporary folder"
    wt=$CLOSE_TEMP/wt
    gmc_run worktree add --quiet --detach "$wt" "$base"
    gmc_run -C "$wt" -c rerere.enabled=false merge --squash --ff --no-stat "$head"
    if gmc_call -C "$wt" diff-index --cached --quiet HEAD --; then
        gmc_die "$GMC_E_NOTHING" "nothing to merge: $branch changes nothing of origin/$GMC_BASE"
    elif ((GMC_RC != 1)); then
        gmc_die_git
    fi
    for i in "${!CLOSE_DESTS[@]}"; do
        close_add_file "$wt" "${CLOSE_DESTS[i]}" "${CLOSE_SOURCES[i]}"
    done
    # --cleanup: the message must be found again, whatever commit.cleanup says.
    if ! gmc_call -C "$wt" commit --quiet --cleanup=whitespace -m "$message"; then
        gmc_die "$GMC_E_ERROR" "git commit failed (a hook?): ${GMC_ERR:-$GMC_OUT}"
    fi
    gmc_run -C "$wt" rev-parse --verify HEAD
    local squash=$GMC_OUT

    if [[ -n $verify ]]; then
        # Its output must not mix with the result of `close`.
        (cd -- "$wt" && GIT_MANAGER_WORKTREE=$wt GIT_MANAGER_SQUASH=$squash sh -c "$verify") </dev/null >&2 || rc=$?
        if ((rc != 0)); then
            gmc_die "$GMC_E_VERIFY" "the verification failed with code $rc: nothing is pushed to $GMC_BASE"
        fi
        if [[ ! -e $wt/.git ]]; then
            gmc_die "$GMC_E_VERIFY" "the verification removed the temporary worktree: nothing is pushed to $GMC_BASE"
        fi
    fi

    # By its SHA: whatever the verification did in the worktree stays out.
    if ! gmc_call -C "$wt" push --quiet origin "$squash:refs/heads/$GMC_BASE"; then
        rc=$(gmc_push_code "$GMC_ERR")
        if ((rc == GMC_E_ORIGIN_MOVED)); then
            gmc_die "$rc" "origin/$GMC_BASE has moved, run update $n and close again: $GMC_ERR"
        fi
        gmc_die_git "$rc"
    fi
    CLOSE_SQUASH=$squash
    CLOSE_SQUASHED=$head
    close_drop_temp
}

# close_mismatch BRANCH FILE... -- the published squash is not the issue: exit 16,
# with nothing removed.
close_mismatch() {
    local branch=$1
    shift
    if ((GMC_JSON)); then
        printf '{"squash":%s,"ficheros":%s}\n' "$(gmc_json_str "$CLOSE_SQUASH")" "$(gmc_json_list "$@")"
    elif (($# > 0)); then
        printf '%s\n' "$@"
    fi
    gmc_die "$GMC_E_MISMATCH" "$CLOSE_SQUASH is published in $GMC_BASE but differs from $branch" \
        "(nothing is removed): $(gmc_join_list "$@")"
}

# close_advance_base -- fast forwards the base branch of the main folder, if it is
# checked out there and clean. Returns 1, with a warning, if it is not updated.
close_advance_base() {
    local target="refs/remotes/origin/$GMC_BASE" why=""
    gmc_list_worktrees
    if [[ ${GMC_WT_BRANCHES[0]} != "$GMC_BASE" ]]; then
        why="it is not on $GMC_BASE"
    elif gmc_merge_in_progress "$GMC_REPO" || ! gmc_is_clean "$GMC_REPO"; then
        why="it is not clean"
    else
        # A clone that does not follow the base branch keeps an old origin/<base>.
        if ! gmc_is_ancestor "$CLOSE_SQUASH" "$target"; then
            target=$CLOSE_SQUASH
        fi
        gmc_overwritten "$GMC_REPO" HEAD "$target"
        if ((${#GMC_ITEMS[@]} > 0)); then
            why="ignored files would be written over: $(gmc_join_list "${GMC_ITEMS[@]}")"
        elif ! gmc_call -c "branch.$GMC_BASE.mergeoptions=" merge --ff-only --no-squash --quiet "$target"; then
            why="it cannot be fast forwarded: $GMC_ERR"
        fi
    fi
    if [[ -n $why ]]; then
        gmc_warn "$GMC_BASE of the main folder is not updated: $why"
        return 1
    fi
}

# close_finish BRANCH WORKTREE -- checks the published squash against the branch and
# removes the worktree ("" if it is already gone) and the branches. Everything is
# checked before removing anything.
close_finish() {
    local branch=$1 path=$2 checked deleted=false updated=false other
    gmc_run rev-parse --verify "refs/heads/$branch^{commit}"
    checked=$GMC_OUT
    close_differences "$CLOSE_SQUASH" "$checked"
    if ((${#GMC_ITEMS[@]} > 0)); then
        close_mismatch "$branch" "${GMC_ITEMS[@]}"
    fi
    # Commits made while closing: not even a --fichero destination may be lost.
    if [[ -n $CLOSE_SQUASHED && $checked != "$CLOSE_SQUASHED" ]]; then
        gmc_call_z diff-tree -r -z --name-only --no-renames "$CLOSE_SQUASHED" "$checked" -- || gmc_die_git
        if ((${#GMC_ITEMS[@]} > 0)); then
            close_mismatch "$branch" "${GMC_ITEMS[@]}"
        fi
    fi
    if [[ -n $path && -d $path ]]; then
        gmc_require_removable "$GMC_NUMBER" "$path"
        gmc_run -C "$path" rev-parse --verify HEAD
        if [[ $GMC_OUT != "$checked" ]]; then
            gmc_die "$GMC_E_DIRTY" "the HEAD of $path is no longer $branch: nothing is removed"
        fi
    fi

    gmc_remote_sha "$branch"
    if [[ $GMC_SHA == "$checked" ]]; then
        gmc_branch_folder "$branch"
        if gmc_call -C "$GMC_FOLDER" push --quiet origin --delete "refs/heads/$branch"; then
            deleted=true
        elif (($(gmc_push_code "$GMC_ERR") == GMC_E_AUTH)); then
            gmc_die_git "$GMC_E_AUTH"
        else
            # A protected branch or a hook: trying again would not help.
            gmc_warn "$branch is not deleted in origin: $GMC_ERR"
        fi
    elif [[ -n $GMC_SHA ]]; then
        gmc_warn "$branch has moved in origin (${GMC_SHA}): it is not deleted there"
    fi

    gmc_drop_worktree "$path"

    gmc_list_worktrees
    local used=0
    for other in "${GMC_WT_BRANCHES[@]}"; do
        if [[ $other == "$branch" ]]; then used=1; fi
    done
    if ((used)); then
        gmc_warn "$branch is checked out in another folder: it is not deleted"
    else
        gmc_drop_local_branch "$branch" "$checked"
    fi

    if (close_advance_base); then updated=true; fi

    if ((GMC_JSON)); then
        printf '{"squash":%s,"rama":%s,"rama_remota_borrada":%s,"base_local_actualizada":%s}\n' \
            "$(gmc_json_str "$CLOSE_SQUASH")" "$(gmc_json_str "$branch")" "$deleted" "$updated"
    else
        printf '%s\n' "$CLOSE_SQUASH"
    fi
}

cmd_close() {
    local message="" verify="" positional=()
    CLOSE_DESTS=()
    CLOSE_SOURCES=()
    while (($# > 0)); do
        case $1 in
            -m)
                gmc_opt_value "$@"
                if [[ -n $message ]]; then
                    gmc_usage_error "close: -m can only be given once"
                fi
                message=$GMC_VAL
                shift "$GMC_SHIFT"
                if [[ ! $message =~ [^[:space:]] ]]; then
                    gmc_usage_error "option -m requires a non-empty value"
                fi
                ;;
            --fichero | --fichero=*)
                gmc_opt_value "$@"
                shift "$GMC_SHIFT"
                if [[ $GMC_VAL != *=?* ]]; then
                    gmc_usage_error "option --fichero requires DEST=SOURCE: $GMC_VAL"
                fi
                close_check_dest "${GMC_VAL%%=*}"
                CLOSE_DESTS+=("${GMC_VAL%%=*}")
                CLOSE_SOURCES+=("${GMC_VAL#*=}")
                ;;
            --verificar | --verificar=*)
                gmc_opt_value "$@"
                if [[ -n $verify || -z $GMC_VAL ]]; then
                    gmc_usage_error "close: --verificar takes one non-empty command, once"
                fi
                verify=$GMC_VAL
                shift "$GMC_SHIFT"
                ;;
            -*) gmc_usage_error "close: unknown option: ${1%%=*}" ;;
            *)
                positional+=("$1")
                shift
                ;;
        esac
    done
    if ((${#positional[@]} != 1)) || [[ -z $message ]]; then
        gmc_usage_error "usage: $GMC_CMD close N -m MESSAGE [--fichero DEST=SOURCE]... [--verificar COMMAND]"
    fi
    gmc_parse_number "${positional[0]}"
    local n=$GMC_NUMBER

    gmc_init
    gmc_require_origin
    local branch path=""
    if gmc_find_worktree "$n"; then
        branch=$GMC_BRANCH
        path=$GMC_WORKTREE
        if [[ $branch == "$GMC_BASE" ]]; then
            gmc_usage_error "the worktree of issue $n is on the base branch: $path"
        fi
        if [[ -d $path ]]; then
            gmc_require_removable "$n" "$path"
        fi
        gmc_fetch
        gmc_require_base
        gmc_run rev-parse --verify "refs/heads/$branch^{commit}"
        # Already published by a `close` that was cut: only the cleanup is left. This
        # goes before everything else: after it, the base is not inside the issue.
        if close_find_squash "$GMC_OUT" "$message"; then
            CLOSE_SQUASH=$GMC_SHA
        else
            close_publish "$n" "$branch" "$path" "$message" "$verify"
        fi
    else
        gmc_fetch
        gmc_require_base
        close_find_leftover "$n" "$message"
        branch=$GMC_BRANCH
    fi
    close_finish "$branch" "$path"
}
