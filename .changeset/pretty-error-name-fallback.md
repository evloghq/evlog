---
"evlog": patch
---

The pretty console output now names an error that has no message. An error with an empty `message`, such as a tagged error that carries only its `name`, printed `Unknown error`; it now prints the error's `name`. The wide event itself is unchanged.
