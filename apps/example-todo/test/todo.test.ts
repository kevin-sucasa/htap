import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Db, layer } from "../generated/client.ts"
import { startServer } from "../../../packages/db-core/testing/server.ts"

const todos = [
  { id: 1, title: "milk", done: false },
  { id: 2, title: "eggs", done: false },
  { id: 3, title: "bread", done: false },
]

const server = (log?: string) =>
  Effect.acquireRelease(Effect.promise(() => startServer("todo", log)), (s) => Effect.promise(s.kill))

const addAll = Effect.gen(function* () {
  const db = yield* Db
  for (const todo of todos) yield* db.addTodo(todo)
})

it.effect("OLTP shows what's true now, OLAP shows what happened", () =>
  Effect.gen(function* () {
    const { url } = yield* server()
    yield* Effect.gen(function* () {
      const db = yield* Db
      yield* addAll
      expect(yield* db.todos()).toEqual(todos)

      const { lsn } = yield* db.completeTodo({ id: 1 })
      expect(lsn).toBe(4)

      const now = yield* db.todos()
      expect(now.length).toBe(3)
      expect(now.find((t) => t.id === 1)?.done).toBe(true)

      const past = yield* db.todoTimeline({ id: 1 }, { atLeast: lsn })
      expect(past.map((e) => [e.lsn, e.change, e.done])).toEqual([
        [1, "insert", false],
        [4, "update", true],
      ])
    }).pipe(Effect.provide(layer({ url })))
  }))

it.effect("kill -9 between the write and the read loses nothing", () =>
  Effect.gen(function* () {
    const first = yield* server()
    yield* addAll.pipe(Effect.provide(layer(first)))
    yield* Effect.promise(first.kill)

    const second = yield* server(first.log)
    yield* Effect.gen(function* () {
      const db = yield* Db
      expect(yield* db.todos()).toEqual(todos)
      const { lsn } = yield* db.completeTodo({ id: 2 })
      expect(lsn).toBe(4)
      expect((yield* db.todoTimeline({ id: 2 }, { atLeast: lsn })).length).toBe(2)
    }).pipe(Effect.provide(layer(second)))
  }))

it.effect("errors in the HCL arrive as typed errors", () =>
  Effect.gen(function* () {
    const { url } = yield* server()
    yield* Effect.gen(function* () {
      const db = yield* Db
      yield* addAll
      const tag = <A, E extends { _tag: string }>(e: Effect.Effect<A, E>) => Effect.flip(e).pipe(Effect.map((x) => x._tag))
      expect(yield* tag(db.addTodo(todos[0]!))).toBe("TodoExists")
      expect(yield* tag(db.completeTodo({ id: 9 }))).toBe("TodoNotFound")
      expect(yield* tag(db.todoTimeline({ id: 1 }, { atLeast: 99 }))).toBe("NotYet")
      expect(yield* tag(db.completeTodo({ id: 0 }))).toBe("InvalidArgs")
    }).pipe(Effect.provide(layer({ url })))
  }))
