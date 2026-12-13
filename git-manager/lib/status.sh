# shellcheck shell=bash
# status.sh -- the `status` subcommand: its help and auxiliaries.
# Sourced by git-manager.sh, after common.sh; never run.

help_status() {
    cat <<'TXT'
Usage: git-manager.sh status N [--desde SHA] [--contiene SHA]

Fetch and show the state of the branch of issue N: the HEAD of its worktree, not what origin
has (see por_detras). Nothing but the fetch is changed.

Options (SHA: a commit, full or abbreviated):
  --desde SHA         Also say whether HEAD descends from SHA.
  --contiene SHA      Also say whether the branch contains SHA.
With any of the two, also the conflict blocks committed in the files changed since --desde,
leaving out, if the branch contains --contiene, the files that are as in it. Without --desde,
or if that commit does not exist, every file counts as changed.

Text output: one "field: value" line per field; the lists, as JSON arrays.
JSON:
  rama, worktree
  limpio              No changes and no untracked files.
  merge_en_curso      A merge is half done.
  por_delante, por_detras
                      Commits ahead of and behind origin/<rama> (null if it is not in origin).
  base_dentro         origin/<base> is inside the branch.
  conflictos          Files that would conflict when merging origin/<base> ([] if none).
  desciende_de        Only with --desde: false also if the commit does not exist.
  contiene            Only with --contiene: the same.
  bloques             Only with any of the two: "file:line" of each conflict block.
A failure of git is an error (exit 1), never an empty list.
TXT
    help_global_options
}

# status_sha OPTION VALUE -- exit 2 if VALUE is not a commit id.
status_sha() {
    if [[ ! $2 =~ ^[0123456789abcdefABCDEF]{4,64}$ ]]; then
        gmc_usage_error "option $1 requires the SHA of a commit: $2"
    fi
}

cmd_status() {
    local since="" wanted="" positional=()
    while (($# > 0)); do
        case $1 in
            --desde | --desde=*)
                gmc_opt_value "$@"
                status_sha --desde "$GMC_VAL"
                since=$GMC_VAL
                shift "$GMC_SHIFT"
                ;;
            --contiene | --contiene=*)
                gmc_opt_value "$@"
                status_sha --contiene "$GMC_VAL"
                wanted=$GMC_VAL
                shift "$GMC_SHIFT"
                ;;
            -*) gmc_usage_error "status: unknown option: ${1%%=*}" ;;
            *)
                positional+=("$1")
                shift
                ;;
        esac
    done
    if ((${#positional[@]} != 1)); then
        gmc_usage_error "usage: $GMC_CMD status N [--desde SHA] [--contiene SHA]"
    fi
    gmc_parse_number "${positional[0]}"
    local n=$GMC_NUMBER

    gmc_init
    gmc_fetch
    gmc_require_base
    local base=$GMC_SHA
    gmc_require_issue_folder "$n"
    local branch=$GMC_BRANCH path=$GMC_WORKTREE
    gmc_run -C "$path" rev-parse --verify HEAD
    local head=$GMC_OUT

    local clean=false merging=false ahead=null behind=null inside=false conflicts
    if gmc_is_clean "$path"; then clean=true; fi
    if gmc_merge_in_progress "$path"; then merging=true; fi
    if gmc_ref_sha "refs/remotes/origin/$branch"; then
        gmc_run rev-list --left-right --count "$GMC_SHA...$head" --
        behind=${GMC_OUT%%$'\t'*}
        ahead=${GMC_OUT##*$'\t'}
    fi
    if gmc_is_ancestor "$base" "$head"; then inside=true; fi
    gmc_merge_conflicts "$path" "$head" "$base"
    conflicts=$(gmc_json_list ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"})

    # The fields of --desde and --contiene: name and value, in order.
    local extra=() descends contained from="" same="" i
    if [[ -n $since ]]; then
        descends=false
        if gmc_commit_id "$since"; then
            from=$GMC_SHA
            if gmc_is_ancestor "$from" "$head"; then descends=true; fi
        fi
        extra+=(desciende_de "$descends")
    fi
    if [[ -n $wanted ]]; then
        contained=false
        if gmc_commit_id "$wanted" && gmc_is_ancestor "$GMC_SHA" "$head"; then
            contained=true
            same=$GMC_SHA
        fi
        extra+=(contiene "$contained")
    fi
    if [[ -n $since$wanted ]]; then
        gmc_left_blocks "$head" "$from" "$same"
        extra+=(bloques "$(gmc_json_list ${GMC_ITEMS[@]+"${GMC_ITEMS[@]}"})")
    fi

    if ((GMC_JSON)); then
        printf '{"rama":%s,"worktree":%s' "$(gmc_json_str "$branch")" "$(gmc_json_str "$path")"
        printf ',"limpio":%s,"merge_en_curso":%s,"por_delante":%s,"por_detras":%s' \
            "$clean" "$merging" "$ahead" "$behind"
        printf ',"base_dentro":%s,"conflictos":%s' "$inside" "$conflicts"
        for ((i = 0; i < ${#extra[@]}; i += 2)); do
            printf ',"%s":%s' "${extra[i]}" "${extra[i + 1]}"
        done
        printf '}\n'
    else
        printf 'rama: %s\nworktree: %s\n' "$branch" "$path"
        printf 'limpio: %s\nmerge_en_curso: %s\npor_delante: %s\npor_detras: %s\n' \
            "$clean" "$merging" "$ahead" "$behind"
        printf 'base_dentro: %s\nconflictos: %s\n' "$inside" "$conflicts"
        for ((i = 0; i < ${#extra[@]}; i += 2)); do
            printf '%s: %s\n' "${extra[i]}" "${extra[i + 1]}"
        done
    fi
}
