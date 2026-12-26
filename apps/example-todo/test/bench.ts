// Times the generated Effect client. Run it with `bin/db-testing with-server bin/todo-server node apps/example-todo/test/bench.ts`.
import { Effect } from "effect"
import { Db, layer } from "../src/platform/generated/client.ts"

const spread = (ms: number[]) => { ms.sort((a, b) => a - b); return `p50 ${(ms[ms.length >> 1]! * 1000).toFixed(0)} us, p99 ${(ms[Math.floor(ms.length * 0.99)]! * 1000).toFixed(0)} us` }
const timed = <A, E, R>(n: number, concurrency: number, f: (i: number) => Effect.Effect<A, E, R>) => Effect.gen(function* () {
  const took: number[] = []
  const start = performance.now()
  yield* Effect.forEach(Array.from({ length: n }, (_, i) => i), (i) => Effect.gen(function* () {
    const t = performance.now(); yield* f(i); took.push(performance.now() - t)
  }), { concurrency, discard: true })
  return `${Math.round(n / (performance.now() - start) * 1000)} /s, ${spread(took)}`
})

await Effect.runPromise(Effect.gen(function* () {
  const db = yield* Db
  yield* timed(3000, 1, (i) => db.addTodo({ id: 1e6 + i, title: "warm up", done: false }))
  console.log("add, 1 client:        ", yield* timed(10000, 1, (i) => db.addTodo({ id: i + 1, title: `todo ${i}`, done: false })))
  console.log("add, 32 clients:      ", yield* timed(20000, 32, (i) => db.addTodo({ id: 20000 + i, title: `todo ${i}`, done: false })))
  console.log("timeline, 1 client:   ", yield* timed(5000, 1, (i) => db.todoTimeline({ id: i + 1 })))
  console.log("write then read it in OLAP:", yield* timed(5000, 1, (i) => db.completeTodo({ id: i + 1 }).pipe(
    Effect.flatMap(({ lsn }) => db.todoTimeline({ id: i + 1 }, { atLeast: lsn })),
    Effect.map((r) => { if (r.length !== 2) throw new Error("stale read") }))))
}).pipe(Effect.provide(layer({ url: process.env.HTAP_URL! }))))
