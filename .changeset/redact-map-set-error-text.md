---
"evlog": patch
---

Redaction now reaches `Map` and `Set` values. A string `Map` key is matched by `paths` and the `secrets` built-in like an object key, and the value patterns run on `Map` and `Set` values. A secret key written into an error's `message` or `stack`, such as `password=hunter2` or `"token": "abc"`, has its value replaced too, on the error and on every `cause`.
