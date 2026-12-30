import { defineHandler } from 'nitro/h3'

export default defineHandler(event => ({ logInAppRequestHook: event.req.context?.logInAppRequestHook }))
