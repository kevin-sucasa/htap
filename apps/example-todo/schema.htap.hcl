database todo {
  target blood {
    out      = "src/platform/generated"
    handlers = "src/module/handlers/handlers.blood"
  }
  target typescript { out = "src/platform/generated/client.ts" }
}

# ---------- Data that can be sent anywhere ----------
schema todo {
  id    = int({ min = 1 })
  title = text({ min = 1, max = 200 })
  done  = bool
}

# ---------- What's stored ----------
oltp table todo {
  schema      = schema.todo
  primary_key = [self.id]
}

# Every change, kept. Adds lsn, at and change.
olap history todo_history {
  from = oltp.table.todo
}

# ---------- The API ----------
error todo_exists    { http = 409 }
error todo_not_found { http = 404 }

mutation add_todo {
  args  = schema.todo
  fails = [error.todo_exists]
}

mutation complete_todo {
  args  = pick(schema.todo, ["id"])
  fails = [error.todo_not_found]
}

query todos {
  from    = oltp.table.todo
  returns = list(schema.todo)
}

query todo_timeline {
  from    = olap.history.todo_history
  args    = pick(schema.todo, ["id"])
  returns = list(olap.history.todo_history.schema)
}
