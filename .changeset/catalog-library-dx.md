---
"evlog": minor
---

Error catalogs carry what a library needs to define its errors with evlog. An entry takes `data`, sent to the client like `createError({ data })`, and `meta`, kept on the definition for the code that throws or translates the error and never logged or sent. `defineErrorCatalog(prefix, map, { link })` sets the link of every entry that has none. `factory.is(error)` and `catalog.is(error)` narrow a caught error to the entries that built it, with `error.definition` pointing at its factory. `EvlogError#payload` returns the `data` an error was built with, and `formatError(error)` renders status, code, message, why, fix and link as plain text for a model. A templated `message` with a parameter named `data` still receives it, and that value is now also sent to the client as the error's payload.

Every catalog and `defineError` factory now registers itself when its module is evaluated, shared by every installed copy of evlog, including one on another major. `findErrorDefinition(code)` returns the factory for a code, `listErrorDefinitions()` returns all of them, and `toErrorReference()` turns them into plain objects for a docs page or an `errors.json`. In development, evlog warns when two catalogs with different keys use the same prefix.
