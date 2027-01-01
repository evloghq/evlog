---
"evlog": minor
---

`createLogger()`, `createRequestLogger()` and `child()` accept options for one logger: `drain`, `minLevel`, `sampling`, `service`, `environment`, `env`, `clock`, `idGenerator` and `silent`. A logger with its own `drain` sends its events there only, audit events included, not to the `initLogger()` drain or plugins, so two tests in one process can record events separately:

```ts
const log = createLogger({ jobId: 42 }, { drain: ({ event }) => { events.push(event) }, silent: true })
```

Options you leave out keep their `initLogger()` value.
