#!/bin/sh
# Runs a Vitest command under one machine-wide lock, so test runs from several
# sessions on the laptop queue instead of sharing the cores: each run starts about
# one worker per core, each Workers worker its own workerd, and side by side they
# pushed the Workers tests past their timeout.
# Usage: sh scripts/test-lock.sh vp test --run --project unit ...
lock=/tmp/mirana-vitest.lock
wait_seconds=900

exec 9>>"$lock"
flock -n -E 75 9
status=$?
if [ "$status" -eq 75 ]; then
  echo "test-lock: another test run holds $lock; waiting up to ${wait_seconds}s for it" >&2
  started=$(date +%s)
  flock -w "$wait_seconds" -E 75 9
  status=$?
  if [ "$status" -eq 75 ]; then
    echo "test-lock: gave up after ${wait_seconds}s: another run still holds $lock, and these tests did not run. Rerun once it ends; fuser $lock shows its processes." >&2
    exit 75
  fi
  [ "$status" -eq 0 ] && echo "test-lock: got $lock after $(($(date +%s) - started))s" >&2
fi
if [ "$status" -ne 0 ]; then
  echo "test-lock: flock failed on $lock (exit $status), so these tests did not run" >&2
  exit "$status"
fi

# The test command runs without the lock's descriptor, so a process it leaves
# behind cannot keep the lock once this script exits.
"$@" 9>&-
