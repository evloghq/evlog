---
"evlog": minor
---

The Sentry drain can now send numeric wide-event fields as Sentry metrics with the new `metrics` option. `metrics: true` sends `durationMs`, and a list such as `['durationMs', 'cart.items']` sends the fields you name, each as a `distribution` in a `trace_metric` envelope after the logs. Fields whose name ends in `Ms` get the `millisecond` unit. The option is off by default because Sentry bills metrics separately, and metric failures never fail the batch.
