# health

Candidates for the repo health sweep, found by reading the code instead of hoping a reviewer notices. It lists; it does not decide. Each finding is weighed against the rules in the root `AGENTS.md` before anything changes.

```bash
pnpm health                              # every package, a summary per kind
pnpm health packages/evlog --kind tests  # one tree, one kind
pnpm health --json                       # machine-readable, for an agent
pnpm health --mutation packages/evlog/reports/mutation/mutation.json
pnpm health:test
```

| Kind | What it flags | What a reviewer decides |
| --- | --- | --- |
| `no-assertion` | A test with no `expect`, no `assert…`/`expect…` helper and no supertest `.expect()` | Usually a real gap: the test passes whatever the code does |
| `weak-assertions` | Every assertion is `toBeDefined`, `toBeTruthy`, or a negated `toBeUndefined`/`toBeNull`/`toBeFalsy` | Whether a precise value can be asserted instead |
| `duplicate-shape` | Tests in one file whose bodies match once literals are removed | Whether they become one `it.each`; deleting a case is rarely right |
| `jsdoc-internal` | JSDoc on a declaration the module does not export | Keep it only when it states a constraint the code cannot say |
| `kills-nothing`, `subsumed` | From a Stryker JSON report: a test no mutant makes fail, or whose kills another test in the same file already covers | Removal, with the mutation score unchanged as proof |

The mutation kinds need a run that records every killing test. Stryker stops at the first one by default, so the weekly job's report yields nothing here. Mutate the module under review instead, and keep only the tests written for it: a test for another module kills nothing in this one by design.

```bash
pnpm --filter evlog exec stryker run --mutate src/redact.ts --disableBail
pnpm health --kind mutation --mutation packages/evlog/reports/mutation/mutation.json --tests test/core/redact.test.ts
```

A module that every integration runs through (`utils.ts`) takes about 25 minutes this way; a narrower one takes about a minute.
