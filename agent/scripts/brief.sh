#!/usr/bin/env bash
# Prints an implementer's brief for one lane of a Big-mode plan (ADR-0030): the lane block from plan.md and
# the lane's section of tasks.md. The worker passes this to the implementer instead of its conversation.
#
#   brief.sh <artifactsDir> <lane-id, e.g. L1>
set -uo pipefail

DIR="${1:-}"
LANE="${2:-}"
PLAN="$DIR/plan.md"
TASKS="$DIR/tasks.md"
[[ -f "$PLAN" && -f "$TASKS" && -n "$LANE" ]] || {
  echo "usage: $0 <artifactsDir with plan.md and tasks.md> <lane-id, e.g. L1>" >&2
  exit 2
}

# A block runs from "### <lane> " (or "### <lane>" at line end) to the next "### " or "## " heading.
# Fenced code blocks (format examples) before the block are skipped.
block() {
  awk -v lane="$LANE" '
    /^```/ { fence = !fence; if (on) print; next }
    fence && !on { next }
    $0 ~ "^### " lane "([^0-9]|$)" { on = 1; print; next }
    on && /^##+ / { exit }
    on { print }
  ' "$1"
}

LANE_BLOCK="$(block "$PLAN")"
[[ -n "$LANE_BLOCK" ]] || { echo "lane $LANE not found in $PLAN" >&2; exit 1; }
CONTRACTS="$(awk '/^## Contracts/{on=1; next} on && /^## /{exit} on' "$PLAN")"

cat <<BRIEF
You are the implementer for lane $LANE. Work in the current directory (the task's worktree).

- Spec: $DIR/spec.md (read the acceptance criteria your tasks name)
- Plan: $PLAN (your lane block is below; read other parts only for the contracts)
- Tasks: $TASKS (tick your tasks there and write your hand-off line under your lane)
- Per task: the task's narrow check command, then commit.

## Your lane (from plan.md)

$LANE_BLOCK

## Contracts (from plan.md)
$CONTRACTS

## Your lane in tasks.md

$(block "$TASKS" || true)
BRIEF
