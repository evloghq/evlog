---
"evlog": patch
---

The geo enricher no longer reads `x-vercel-ip-country-region-code` into `geo.regionCode`. Vercel does not document that header. On Vercel, `geo.region` already holds the region code: the documented `x-vercel-ip-country-region` header is the region part of the ISO 3166-2 code, such as `CA`. `geo.regionCode` is now set only from a `cf-region-code` header your own middleware adds.
