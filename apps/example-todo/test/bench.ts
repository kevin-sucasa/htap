// Through the Effect SDK and HTTP: one client, then 32 at once. Then kill -9 under load, 20 times.
import { Effect } from "effect"
import { Db, layer } from "../generated/client.ts"
import { startServer } from "../../../packages/db-core/testing/server.ts"

const spread = (ms: number[]) => { ms.sort((a, b) => a - b); return `p50 ${(ms[ms.length >> 1]! * 1000).toFixed(0)} us, p99 ${(ms[Math.floor(ms.length * 0.99)]! * 1000).toFixed(0)} us` }
const timed = <A, E, R>(n: number, concurrency: number, f: (i: number) => Effect.Effect<A, E, R>) => Effect.gen(function* () {
  const took: number[] = []
  const start = performance.now()
  yield* Effect.forEach(Array.from({ length: n }, (_, i) => i), (i) => Effect.gen(function* () {
    const t = performance.now(); yield* f(i); took.push(performance.now() - t)
  }), { concurrency, discard: true })
  return `${Math.round(n / (performance.now() - start) * 1000)} /s, ${spread(took)}`
})

const s = await startServer("todo")
await Effect.runPromise(Effect.gen(function* () {
  const db = yield* Db
  yield* timed(3000, 1, (i) => db.addTodo({ id: 1e6 + i, title: "warm up", done: false }))
  console.log("add, 1 client:        ", yield* timed(10000, 1, (i) => db.addTodo({ id: i + 1, title: `todo ${i}`, done: false })))
  console.log("add, 32 clients:      ", yield* timed(20000, 32, (i) => db.addTodo({ id: 20000 + i, title: `todo ${i}`, done: false })))
  console.log("timeline, 1 client:   ", yield* timed(5000, 1, (i) => db.todoTimeline({ id: i + 1 })))
  console.log("write then read it in OLAP:", yield* timed(5000, 1, (i) => db.completeTodo({ id: i + 1 }).pipe(
    Effect.flatMap(({ lsn }) => db.todoTimeline({ id: i + 1 }, { atLeast: lsn })),
    Effect.map((r) => { if (r.length !== 2) throw new Error("stale read") }))))
}).pipe(Effect.provide(layer(s))))
await s.kill()

let log: string | undefined, id = 1
const acked = new Set<number>()
for (let round = 0; round <= 20; round++) {
  const srv = await startServer("todo", log); log = srv.log
  const present = new Set((await Effect.runPromise(Effect.flatMap(Db, (d) => d.todos()).pipe(Effect.provide(layer(srv))))).map((t) => t.id))
  for (const a of acked) if (!present.has(a)) throw new Error(`LOST ${a}`)
  if (round === 20) { await srv.kill(); break }
  const load = Effect.runPromise(Effect.gen(function* () {
    const db = yield* Db
    yield* Effect.forEach(Array.from({ length: 16 }), () => Effect.forever(Effect.gen(function* () {
      const mine = id++
      yield* db.addTodo({ id: mine, title: "load", done: false })
      acked.add(mine)
    })), { concurrency: "unbounded" })
  }).pipe(Effect.ignore, Effect.provide(layer(srv))))
  await new Promise((r) => setTimeout(r, 50 + Math.random() * 100))
  await srv.kill(); await load
}
console.log(`kill -9 under load, 20 rounds: ${acked.size} acknowledged writes, 0 lost`)
process.exit(0)
