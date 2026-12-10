import { definePlugin } from 'nitro'

export default definePlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    event.req.context!.logInAppRequestHook = event.req.context?.log !== undefined
  })
})
