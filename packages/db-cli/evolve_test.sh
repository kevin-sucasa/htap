#!/bin/sh
# Real data, then a changed schema: fills a log with today's todo server, adds a column, drops
# another, regenerates, rebuilds, and reads the old log back. Run it from the repository root.
set -eu
root=$PWD; work=$(mktemp -d); pid=
trap 'if [ -n "$pid" ]; then kill $pid 2>/dev/null || :; fi; rm -rf "$work"' EXIT
call() { curl -sS --max-time 5 -H 'content-type: application/json' -d "$2" "127.0.0.1:7391/$1"; }
start() { "$1" "$work/log" 7391 2>"$work/err" & pid=$!; for _ in 1 2 3 4 5 6 7 8 9 10; do sleep 0.1; curl -s 127.0.0.1:7391 >/dev/null && return; done; cat "$work/err"; exit 1; }
stop() { kill -9 $pid; wait $pid 2>/dev/null || :; pid=; }
expect() { [ "$1" = "$2" ] || { printf 'got  %s\nwant %s\n' "$1" "$2"; exit 1; }; }

cp "$root/bin/todo-server" "$work/old"
start "$work/old"
call add_todo '{"request":1,"args":{"id":1,"title":"milk","done":false}}' >/dev/null
call complete_todo '{"request":2,"args":{"id":1}}' >/dev/null
stop

mkdir "$work/repo"
cp -r "$root/packages" "$root/apps" "$root/workspace.blood" "$root/package.lock" "$work/repo/" 2>/dev/null || cp -r "$root/packages" "$root/apps" "$root/workspace.blood" "$work/repo/"
cd "$work/repo"
sed -i 's/^  done  = bool/  done  = bool\n  priority = int\n  tag = optional(text)/; s/^  primary_key = .*/&\n  default     = { priority = 3 }/' apps/example-todo/schema.htap.hcl
"$root/bin/htap" generate apps/example-todo
blood pkg lock >/dev/null 2>&1 || :
blood build todo.server.main -o "$work/new"
start "$work/new"
expect "$(call todos '{"at_least":0}')" '[{"id":1,"title":"milk","done":true,"priority":3,"tag":null}]'
call add_todo '{"request":3,"args":{"id":2,"title":"eggs","done":false,"priority":9,"tag":"food"}}' >/dev/null
stop

# The old server must refuse the newer log, and leave it alone.
before=$(cksum <"$work/log")
if "$work/old" "$work/log" 7391 2>"$work/err"; then echo "the old server accepted a newer log"; exit 1; fi
grep -q "can't read" "$work/err"
expect "$(cksum <"$work/log")" "$before"
start "$work/new"
expect "$(call todo_timeline '{"at_least":3,"args":{"id":2}}' | sed 's/"at":[0-9]*/"at":0/')" '[{"lsn":3,"at":0,"change":"insert","id":2,"title":"eggs","done":false,"priority":9,"tag":"food"}]'
stop
echo "ok: old rows read with the new schema, new rows refused by the old server"
