---
"evlog": minor
---

In development, the pretty output now puts an error record on the terminal tab with the Program Status Protocol (OSC 7501) when an event is at `error` or `fatal` level or has a `5xx` status: `3 errors, last: POST /api/checkout 402 PAYMENT_DECLINED: Card declined`. A terminal that reads the protocol shows it while another tab has focus, and one that does not ignores it. The record is only written when stdout is a terminal, and never under `CI`, `TERM=dumb`, or Vitest.

`evlog/toolkit` exports what writes it, for an integration that reports to the tab too: `encodeProgramStatus`, `programStatusEnabled`, `errorStatus` and `isErrorWideEvent`.
