# shellcheck shell=bash
# push.sh -- the `push` subcommand: its help.
# Sourced by git-manager.sh, after common.sh; never run.

help_push() {
    cat <<'TXT'
Usage: git-manager.sh push N

Push the branch of issue N to the branch of the same name in origin, which becomes its upstream,
without forcing. Only its commits are sent: changes not committed stay where they are. Nothing is
sent if origin already has the last one. A branch that is not in origin is created, also if it
was deleted there. As every push of the branch of an issue, it runs in its worktree, so the
pre-push hook works on its code.

Exit 12 if origin has commits that are not here (`update N` brings them if the branch is only
behind), 1 if the server refuses the push (a protected branch or a hook, with its "remote:"
lines) or a local pre-push hook fails, and 4 for authentication or network.

Text output: "pushed BRANCH" or "nothing to push".
JSON: rama, sha (the last commit of the branch, which origin has), subida (false if origin
already had it).
TXT
    help_global_options
}

cmd_push() {
    local positional=()
    while (($# > 0)); do
        case $1 in
            -*) gmc_usage_error "push: unknown option: ${1%%=*}" ;;
            *)
                positional+=("$1")
                shift
                ;;
        esac
    done
    if ((${#positional[@]} != 1)); then
        gmc_usage_error "usage: $GMC_CMD push N"
    fi
    gmc_parse_number "${positional[0]}"
    local n=$GMC_NUMBER

    gmc_init
    gmc_require_origin
    # Only the branch is needed: the folder of the worktree may be missing.
    gmc_require_worktree "$n"
    local branch=$GMC_BRANCH
    gmc_push "$branch"

    if ((GMC_JSON)); then
        local sent=false
        if ((GMC_PUSHED)); then sent=true; fi
        printf '{"rama":%s,"sha":%s,"subida":%s}\n' \
            "$(gmc_json_str "$branch")" "$(gmc_json_str "$GMC_SHA")" "$sent"
    elif ((GMC_PUSHED)); then
        printf 'pushed %s\n' "$branch"
    else
        printf 'nothing to push\n'
    fi
}
