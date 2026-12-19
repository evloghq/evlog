---
"@evlog/cli": patch
---

`evlog map <file>` suggests a Next.js middleware as `export async function middleware()` and a server action as the function it exports, where it used to suggest a `POST` route handler for both. An entry point the scan cannot name a method for no longer gets an invented `POST`: a Next.js route file without a method export and a TanStack Start server function get the suggested statements without a wrapper. On TanStack Start, the suggested logger is `useRequest().context.log`, the one evlog's TanStack Start setup provides.
