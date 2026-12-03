---
"@evlog/cli": patch
---

`evlog map` no longer fails a Nuxt page without a `<script>` block as a file that did not parse; a template-only page now counts as a page that fetches nothing.
