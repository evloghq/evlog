import { createEvlog } from 'evlog/next'
import config from '../evlog.config.ts'

export const { withEvlog, useLogger, createError } = createEvlog(config)
