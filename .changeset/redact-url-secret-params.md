---
"evlog": patch
---

The `secrets` built-in now redacts URL parameters inside string values: `?access_token=`, `&password=` and `#token=` keep their name and have their value replaced, so a logged request URL or callback URL no longer carries the token in its query string or fragment.
