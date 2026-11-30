---
"evlog": minor
---

With `semanticConventions: true`, the OTLP adapter also emits the MCP attributes from the OpenTelemetry GenAI conventions when the wide event carries them as nested fields: `mcp.method.name`, `mcp.session.id`, `mcp.protocol.version`, `mcp.resource.uri`, `gen_ai.operation.name`, `gen_ai.tool.name`, `gen_ai.prompt.name`, `jsonrpc.request.id`, `rpc.status_code` and `error.type`. A field set as `{ mcp: { method: { name: 'tools/call' } } }` now reaches the `'json'` record shape as `mcp.method.name` too.
