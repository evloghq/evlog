---
"evlog": patch
---

The Sentry drain now flattens nested wide event fields into dotted log attributes, so `log.set({ cart: { items: 3, coupon: { code: 'WINTER' } } })` reaches Sentry as `cart.items` and `cart.coupon.code`, each searchable and groupable in Explore > Logs. Before, a nested object was sent as one JSON string attribute (`cart`), which Sentry can only match as text. Saved searches or dashboards that filtered on the JSON string need to move to the dotted attribute. Arrays are still sent as JSON strings.
