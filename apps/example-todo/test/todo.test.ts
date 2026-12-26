// Tests the generated Effect client. Run it with `bin/db-testing with-server bin/todo-server npx vitest run apps/example-todo`.
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Db, layer } from "../src/platform/generated/client.ts"

const todos = [
  { id: 1, title: "milk", done: false },
  { id: 2, title: "eggs", done: false },
  { id: 3, title: "bread", done: false },
]

it.effect("OLTP shows what's true now, OLAP shows what happened", () =>
  Effect.gen(function* () {
    const db = yield* Db
    for (const todo of todos) yield* db.addTodo(todo)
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

    // Errors in the HCL arrive as typed errors.
    const tag = <A, E extends { _tag: string }>(e: Effect.Effect<A, E>) => Effect.flip(e).pipe(Effect.map((x) => x._tag))
    expect(yield* tag(db.addTodo(todos[0]!))).toBe("TodoExists")
    expect(yield* tag(db.completeTodo({ id: 9 }))).toBe("TodoNotFound")
    expect(yield* tag(db.todoTimeline({ id: 1 }, { atLeast: 99 }))).toBe("NotYet")
    expect(yield* tag(db.completeTodo({ id: 0 }))).toBe("InvalidArgs")
  }).pipe(Effect.provide(layer({ url: process.env.HTAP_URL! }))))
