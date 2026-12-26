import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Db, layer } from "../generated/client.ts"
import { startServer } from "../../../packages/db-core/testing/server.ts"

it.effect("the same compiler builds a different database", () =>
  Effect.gen(function* () {
    const { url } = yield* Effect.acquireRelease(Effect.promise(() => startServer("shop")), (s) => Effect.promise(s.kill))
    yield* Effect.gen(function* () {
      const db = yield* Db
      const tag = <A, E extends { _tag: string }>(e: Effect.Effect<A, E>) => Effect.flip(e).pipe(Effect.map((x) => x._tag))
      yield* db.putItem({ id: 1, name: "tea", price: 4.5, stock: 5 })
      yield* db.putItem({ id: 2, name: "mug", price: 12, stock: 50 })

      const first = yield* db.buy({ shopper: "ada", item: 1, qty: 3, note: "gift ✓" })
      expect(first.value).toMatchObject({ shopper: "ada", number: 1, item: 1, qty: 3, note: "gift ✓" })
      expect(yield* tag(db.buy({ shopper: "ada", item: 1, qty: 3, note: null }))).toBe("SoldOut")
      expect(yield* tag(db.buy({ shopper: "ada", item: 9, qty: 1, note: null }))).toBe("NoItem")
      const last = yield* db.buy({ shopper: "ada", item: 2, qty: 10, note: null })
      expect(last.value.number).toBe(2)

      expect((yield* db.shelf()).map((i) => [i.id, i.stock]).sort()).toEqual([[1, 2], [2, 40]])
      expect(yield* db.bestSellers({ limit: 5 }, { atLeast: last.lsn })).toEqual([{ item: 2, sold: 10 }, { item: 1, sold: 3 }])
      expect((yield* db.itemHistory({ id: 1 })).map((r) => [r.change, r.stock])).toEqual([["insert", 5], ["update", 2]])

      // Rules from the HCL, checked before anything is sent.
      expect(yield* tag(db.buy({ shopper: "", item: 1, qty: 1, note: null }))).toBe("InvalidArgs")
      expect(yield* tag(db.buy({ shopper: "ada", item: 1, qty: 101, note: null }))).toBe("InvalidArgs")
    }).pipe(Effect.provide(layer({ url })))

    // The server checks them too, for callers that skip the client.
    const raw = yield* Effect.promise(() => fetch(url + "/buy", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ request: 1, args: { shopper: "ada", item: 1, qty: 101, note: null } }),
    }))
    expect(raw.status).toBe(422)
  }))
