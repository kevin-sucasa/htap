database shop {
  target blood {
    out      = "src/platform/generated"
    handlers = "src/module/handlers/handlers.blood"
  }
  target typescript { out = "src/platform/generated/client.ts" }
}

schema item {
  id    = int({ min = 1 })
  name  = text({ min = 1, max = 80 })
  price = float
  stock = int({ min = 0 }) # the database refuses a commit that would break this
}

schema order {
  shopper = text({ min = 1 })
  number  = int({ min = 1 })
  item    = int
  qty     = int({ min = 1, max = 100 })
  placed  = time
  note    = optional(text({ max = 200 }))
}

oltp table items {
  schema      = schema.item
  primary_key = [self.id]
}

# Two fields make the key
oltp table orders {
  schema      = schema.order
  primary_key = [self.shopper, self.number]
}

olap history stock_changes { from = oltp.table.items }
olap history order_log { from = oltp.table.orders }

error no_item  { http = 404 }
error sold_out { http = 409 }

mutation put_item { args = schema.item }

mutation remove_item {
  args  = pick(schema.item, ["id"])
  fails = [error.no_item]
}

# Touches two tables in one commit
mutation buy {
  args    = omit(schema.order, ["number", "placed"])
  returns = schema.order
  fails   = [error.no_item, error.sold_out]
}

query shelf {
  from    = oltp.table.items
  returns = list(schema.item)
}

query best_sellers {
  from    = olap.history.order_log
  args    = { limit = int({ min = 1, max = 50 }) }
  returns = list({ item = int, sold = int })
}

query item_history {
  from    = olap.history.stock_changes
  args    = pick(schema.item, ["id"])
  returns = list(olap.history.stock_changes.schema)
}
