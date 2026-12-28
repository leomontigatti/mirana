#!/bin/sh
# Runs a heavy command (Vitest, a production build, the browser suite) under one
# machine-wide lock, so several sessions on the laptop queue instead of sharing the
# cores and the memory: side by side, test runs pushed the Workers tests past their
# timeout, and builds beside them ran the machine out of memory.
# With the lock held it also waits for free memory, since what runs outside the lock
# (dev servers, type checks, browsers) takes some too.
# Usage: sh scripts/test-lock.sh vp test --run --project unit ...
min_available_kb=3000000
# The TEST_LOCK_* settings are for this script's own test.
lock=${TEST_LOCK_FILE:-/tmp/stack-vitest.lock}
meminfo=${TEST_LOCK_MEMINFO:-/proc/meminfo}
wait_seconds=${TEST_LOCK_WAIT_SECONDS:-900}

# Inside a locked run, waiting would be for this run's own lock: STACK_LOCK_HELD is the
# script that holds it, gone once that run ends. CI has no other session.
if kill -0 "$STACK_LOCK_HELD" 2>/dev/null || [ -n "$CI" ]; then
  exec "$@"
fi

started=$(date +%s)
waited() { echo $(($(date +%s) - started)); }

exec 9>>"$lock"
flock -n -E 75 9
status=$?
if [ "$status" -eq 75 ]; then
  echo "test-lock: another run holds $lock; waiting up to ${wait_seconds}s for it" >&2
  flock -w "$wait_seconds" -E 75 9
  status=$?
  if [ "$status" -eq 75 ]; then
    echo "test-lock: gave up after ${wait_seconds}s: another run still holds $lock, and this command did not run. Rerun once it ends; fuser $lock shows its processes." >&2
    exit 75
  fi
  [ "$status" -eq 0 ] && echo "test-lock: got $lock after $(waited)s" >&2
fi
if [ "$status" -ne 0 ]; then
  echo "test-lock: flock failed on $lock (exit $status), so this command did not run" >&2
  exit "$status"
fi

short_of_memory=
while :; do
  available_kb=$(awk '/^MemAvailable:/ { print $2 }' "$meminfo" 2>/dev/null)
  if [ -z "$available_kb" ]; then
    echo "test-lock: $meminfo gives no MemAvailable, so this command starts without the memory check" >&2
    break
  fi
  if [ "$available_kb" -ge "$min_available_kb" ]; then
    [ -n "$short_of_memory" ] && echo "test-lock: enough memory after $(waited)s" >&2
    break
  fi
  if [ "$(waited)" -ge "$wait_seconds" ]; then
    echo "test-lock: gave up after ${wait_seconds}s: under $((min_available_kb / 1000)) MB of memory is available, and this command did not run. Stop what uses it (a dev server, another session's browser), then rerun." >&2
    exit 75
  fi
  if [ -z "$short_of_memory" ]; then
    short_of_memory=1
    echo "test-lock: $((available_kb / 1000)) MB of memory is available; waiting for $((min_available_kb / 1000)) MB, up to ${wait_seconds}s in all" >&2
  fi
  sleep 2 9>&-
done

# The given processes and all that descend from them, each once, on one line.
with_descendants() {
  ps -eo pid=,ppid= | awk -v roots="$*" '
    function visit(pid, list, count, i) {
      if (seen[pid]++) return
      printf "%s%s", separator, pid
      separator = " "
      count = split(children[pid], list, " ")
      for (i = 1; i <= count; i++) visit(list[i])
    }
    { children[$2] = children[$2] " " $1 }
    END { count = split(roots, root, " "); for (i = 1; i <= count; i++) visit(root[i]) }'
}

# Passes a signal on to all the command started, since ending the command alone is not
# enough: `vp` runs its work in a child, which outlives it.
signalled=
pass_on() {
  [ -n "$!" ] || exit 75
  signalled=$(with_descendants $! $signalled)
  kill -s "$1" $signalled 2>/dev/null
}
# A terminal sends its Ctrl-C to the command as well, and many tools take a second one
# as an order to quit without cleaning up. A `kill -INT` of this script alone looks the same
# from here, so in a terminal's foreground it ends nothing: use TERM.
in_terminal_foreground() {
  set -- $(ps -o pgid=,tpgid= -p $$)
  [ "$1" = "$2" ]
}
trap 'interrupted=1; pass_on HUP' HUP
trap 'interrupted=1; pass_on TERM' TERM
trap 'interrupted=1; in_terminal_foreground || pass_on INT' INT
trap 'interrupted=1; in_terminal_foreground || pass_on QUIT' QUIT

# The command runs without the lock's descriptor, so a process it leaves behind cannot
# keep the lock once this script exits. It runs in the background, since a shell handles
# no signal while it waits for a foreground command. There a shell would give it an empty
# input and have it ignore Ctrl-C, which descriptor 8 and `env` undo.
# SIGKILL cannot be passed on: it frees the lock at once while the command goes on, so
# end the command too.
exec 8<&0
env --default-signal=INT,QUIT STACK_LOCK_HELD=$$ "$@" <&8 8<&- 9>&- &
exec 8<&-

# A signal interrupts `wait`, whose status is then the signal's: the next one has the command's.
while :; do
  interrupted=
  wait $!
  status=$?
  [ -n "$interrupted" ] && [ "$status" -gt 128 ] || break
done
# What was signalled may still be cleaning up. A zombie has ended.
while [ -n "$signalled" ] && ps -o stat= -p "$signalled" | grep -q '^[^Z]'; do
  sleep 0.1
done
exit "$status"
