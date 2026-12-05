import { command, form, query } from '$app/server'
import { useLogger } from 'evlog/sveltekit'

export const listOrders = query(async () => {
  const log = useLogger()
  log.set({ orders: { listed: true } })
  return []
})

export const createOrder = form('unchecked', async () => {
  return { created: true }
})

export const archiveOrder = command('unchecked', async () => {})

export const PAGE_SIZE = 20
