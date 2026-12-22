#!/usr/bin/env bash
# Night Shift README Checker — unattended 6-hour run.
#
# Checks every target in targets.json every 15 minutes for 6 hours
# (24 passes), each pass with its own run ID, and writes the shift summary
# (runs/shift-summary.md) at the end. Run the pull-the-plug drill
# separately — this run is the clean, uninterrupted log for the submission.
#
# Usage:
#   export NIGHT_MODEL=ollama:qwen2.5:3b   # or leave unset for scripted replies
#   bash overnight.sh
#
# Overrides for a short test run:
#   OVERNIGHT_INTERVAL_SECONDS=60 OVERNIGHT_PASSES=2 bash overnight.sh

set -u
cd "$(dirname "$0")"

INTERVAL_SECONDS="${OVERNIGHT_INTERVAL_SECONDS:-900}"   # 15 minutes
PASSES="${OVERNIGHT_PASSES:-24}"                        # 24 x 15 min = 6 hours
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

echo "night shift started ${STARTED_AT} — ${PASSES} passes every ${INTERVAL_SECONDS}s"
echo "model: ${NIGHT_MODEL:-scripted (echo provider)}"

finish_summary() {
  local ended_at
  ended_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "night shift ended ${ended_at} — see runs/shift-summary.md"
}
trap finish_summary EXIT

i=1
while [ "$i" -le "$PASSES" ]; do
  pass_id="pass-$(date +%Y%m%d-%H%M%S)"
  echo "[pass ${i}/${PASSES}] ${pass_id} starting $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if node shift.mjs start "$pass_id" >> runs/overnight.log 2>&1; then
    echo "[pass ${i}/${PASSES}] ${pass_id} succeeded"
  else
    echo "[pass ${i}/${PASSES}] ${pass_id} FAILED — see runs/${pass_id}.md and runs/overnight.log"
  fi
  i=$((i + 1))
  if [ "$i" -le "$PASSES" ]; then
    sleep "$INTERVAL_SECONDS"
  fi
done
