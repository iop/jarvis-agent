#!/usr/bin/env bash
# Fails when the task's branch changed a file outside the owned paths of its Big-mode plan (ADR-0030).
# Run it in the task's worktree.
#
#   check-owned-paths.sh <artifactsDir>/plan.md [base-ref]
#
# The base is the commit Implementing started from: the argument, else the plan's `base:` field. Comparing
# with the base branch would flag everything else that landed there meanwhile. Owned paths are the backticked
# entries on the plan's "Owned paths:" lines; `dir/**` and `*` globs work. The task's artifacts live outside the
# worktree, so they never show up here.
set -uo pipefail

PLAN="${1:-}"
[[ -f "$PLAN" ]] || { echo "usage: $0 <artifactsDir>/plan.md [base-ref]" >&2; exit 2; }
BASE="${2:-$(grep -m1 -E '^base:' "$PLAN" | sed -E 's/^base:[[:space:]]*//; s/[[:space:]]*#.*$//')}"
[[ -n "$BASE" && "$BASE" != "<commit>" ]] || { echo "no base: pass one or set base: in $PLAN" >&2; exit 2; }
git rev-parse --verify -q "$BASE^{commit}" >/dev/null || { echo "base $BASE is not a commit" >&2; exit 2; }

OWNED=()
while IFS= read -r path; do
  OWNED+=("$path")
done < <(grep -E '^\s*-\s*\*\*Owned paths:\*\*' "$PLAN" | grep -oE '`[^`]+`' | tr -d '`')
[[ ${#OWNED[@]} -gt 0 ]] || { echo "no 'Owned paths:' entries in $PLAN" >&2; exit 2; }

CHANGED="$( { git diff --name-only "$BASE"...HEAD; git diff --name-only HEAD; git ls-files --others --exclude-standard; } | sort -u)"

outside=0
while IFS= read -r file; do
  [[ -z "$file" ]] && continue
  ok=0
  for pattern in "${OWNED[@]}"; do
    # In a case pattern `*` also matches `/`, so `dir/**` covers the whole subtree.
    # shellcheck disable=SC2254
    case "$file" in $pattern|$pattern/*) ok=1; break ;; esac
  done
  if [[ $ok -eq 0 ]]; then
    echo "outside owned paths: $file"
    outside=1
  fi
done <<< "$CHANGED"

[[ $outside -eq 0 ]] || exit 1
echo "owned paths OK ($(echo "$CHANGED" | grep -c .) files)"
