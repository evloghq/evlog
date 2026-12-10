---
"evlog": patch
---

The Nitro plugins (Nitro v2 and v3) now set `event.context.log` (`event.req.context.log` on Nitro v3) before the `request` hook of any plugin in your `plugins/` directory runs. Before, evlog registered its `request` hook only after loading its config, and Nitro does not wait for plugins, so a hook such as `nitroApp.hooks.hook('request', createAuthIdentifier(auth))` ran first, found no logger, and did nothing. The Nitro modules from `evlog/nitro` and `evlog/nitro/v3` also place evlog's plugin before the plugins Nitro scans from `plugins/`; Nuxt already did. A request that arrives while the config is still loading waits for it instead of getting no logger.
