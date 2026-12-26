# htap

A learning project: describe a database in HCL and get one built for it. One log feeds two engines. OLTP tables hold what's true now, OLAP histories hold everything that ever happened.

```
packages/db-cli    the compiler: HCL -> checked model -> Blood server + Effect client
packages/db-core   the log, value encoding and columns. Knows no table names
  testing/         starts and kills real servers: crash and schema-change tests
apps/example-todo  a todo app
apps/example-shop  two tables, a two-field key, rules, deletes, group-by
```

In each app you write two files, and the rest is generated:

```
schema.htap.hcl    data, tables, histories and the API
handlers.blood     one function per operation
schema.json        generated, but commit it: it holds the table and column numbers your log uses
generated/         Blood types, storage and server, and the Effect client
```

## Run it

Needs Blood 0.0.23, Clang 16+, Node 22.18+ and make.

```sh
npm install
make test                   # compiler, storage, power-loss, kill -9, SDK and schema-change tests
make bench ROWS=1000000     # inside one process
make bench-sdk              # through HTTP and the Effect client
bin/htap generate apps/example-todo
bin/todo-server todo.log --port 7070
```

Everything is Blood except the tests of the generated Effect client, which have to run in TypeScript. `bin/with-server bin/todo-server COMMAND` gives any command a fresh server, with its address in `HTAP_URL`.

## What the schema supports

- Types: `int`, `float`, `text`, `bool`, `time`, `optional(...)`, with `min` and `max` on `int` and `text`
- `schema`, also from another with `from` and `pick` or `omit`
- `oltp table` with `schema`, `primary_key` (one or more fields) and `default`
- `olap history` with `from`
- `error`, `mutation` and `query`, with `args`, `returns`, `fails` and, for a query, `from`

Anything else is an error, never ignored.

## Changing a schema

Add an optional column, or a new one with a `default`. Drop columns or tables freely: their numbers are never reused, and old log entries stay readable. Changing a column's type or a primary key is refused. A rename counts as a drop and an add.

## Not there yet

- Views, indexes, foreign keys, errors with fields, login
- Tables and histories live in memory. Only the log is on disk, and it's never trimmed
- One request at a time: no MVCC, no group commit
- Request ids are logged but not used to spot retries
