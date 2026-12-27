// Works out every text of the list as a query and gives what it gave as JSON: {cols, rows}, or {stop} with the reason. A cell that is no text, number, true or false says its kind.
let
  Val = (x) => if x = null or x is text or x is logical then x
    else if x is number then (if Number.IsNaN(x) or Number.Abs(x) = Number.PositiveInfinity then [k = "number", v = Number.ToText(x, "G", "en-US")] else x)
    else if x is date then [k = "date", v = Date.ToText(x, "yyyy-MM-dd")]
    else if x is table then [k = "table", n = Table.RowCount(x)]
    else if x is list then [k = "list", v = List.Transform(x, @Val)]
    else if x is record then [k = "record", n = Record.FieldNames(x), v = List.Transform(Record.FieldNames(x), (f) => @Get(x, f))]
    else [k = "other", v = Text.From(x, "en-US")],
  Get = (r, f) => let t = try @Val(Record.Field(r, f)) in if t[HasError] then [k = "error", v = t[Error][Message]] else t[Value],
  Out = (x) => if x is table then [cols = Table.ColumnNames(x), rows = List.Transform(Table.ToRecords(x), (r) => List.Transform(Table.ColumnNames(x), (f) => Get(r, f)))] else [stop = "the code gives no table"],
  Json = (x) => Text.FromBinary(Json.FromValue(x)),
  Run = (q) => let t = try Json(Out(Expression.Evaluate(q, #shared))) in if t[HasError] then Json([stop = t[Error][Message]]) else t[Value]
in
  #table(type table [r = text], List.Transform({"QUERIES"}, (q) => {Run(q)}))
