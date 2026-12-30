# `evlog map` adapter skeleton

The starting point for teaching `evlog map` a new framework. Follow `.agents/skills/create-map-adapter/SKILL.md`; this directory is its Step 1.

Unlike the other community skeletons, this is not a package. `evlog map` only loads adapters registered in `@evlog/cli`, so an adapter is a pull request to this repository. Every file here sits at the path it takes once copied, and its imports resolve from there:

```
packages/cli/src/lib/frameworks/myframework/index.ts       # the framework definition
packages/cli/src/lib/frameworks/myframework/map.ts         # route discovery: one route per file under src/routes/
packages/cli/test/map/fixtures/myframework-basic/          # the fixture app: one instrumented route, two dark ones
packages/cli/test/map/myframework.test.ts                  # the entry points and verdicts the fixture must produce
```

Copy it from the repository root, then rename `myframework` to your framework's id:

```bash
cp -R examples/community-map-adapter-skeleton/packages/. packages/
```

The tests do not run from here. Once the definition is in `DEFINITIONS` (`packages/cli/src/lib/frameworks/index.ts`) and the fixture is in `FIXTURE_OF` (`packages/cli/test/map/scan.test.ts`), the CLI suite runs them, and writes and checks the committed expected map for the fixture.

Replace the fixture and the expectations in `myframework.test.ts` with your framework's layout before you change `map.ts`. The skeleton's adapter reads the skeleton's layout, so the test fails against your fixture until route discovery is right.
