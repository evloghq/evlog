import { defineEventHandler } from 'h3'

export default defineEventHandler(event => ({ logInAppRequestHook: event.context.logInAppRequestHook }))
