# htap

A learning project: one log, two copies of it. OLTP (`rows`) holds what's true now, OLAP (`history`) holds everything that ever happened.

```
schema.htap.hcl    you write this
tools/generate.mjs HCL -> schema.json, Blood API, Effect client
engine/log.blood     the log: one checksummed entry per commit, synced before it counts
engine/db.blood      rows in a hash map, plus the operations
engine/history.blood history as one array per column, read only from the log
engine/handlers.blood your logic, one function per operation
engine/server.blood  HTTP server
sdk/todo.test.ts     the end-to-end test
```

## Run it

Needs Blood 0.0.23, Clang 16+ and Node 22.18+.

```sh
(cd tools && npm install) && (cd sdk && npm install)
node tools/generate.mjs
cd engine && blood test
blood build htap.server.main -o ../bin/htap-server
blood build htap.bench.main -o ../bin/htap-bench
cd ../sdk && npm test && node bench.ts
../bin/htap-bench /tmp/bench.log 1000000
```

## Not there yet

- Rows and history live in memory. Only the log is on disk, it's never trimmed, and a restart reads all of it at once.
- One request at a time: no MVCC, no group commit.
- Changing a schema also means editing the row format in `engine/log.blood` by hand.
- Request ids are logged but not used to spot retries. A retried `add_todo` answers `TodoExists`.
- No login, and it listens on 127.0.0.1 only.
