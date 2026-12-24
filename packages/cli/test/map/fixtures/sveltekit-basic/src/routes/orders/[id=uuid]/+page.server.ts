import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ params, locals }) => {
  locals.log.set({ order: { id: params.id } })
  return { order: { id: params.id } }
}

export const actions = {
  default: async ({ locals }) => {
    locals.log.set({ order: { updated: true } })
  },
  cancel: async () => {
    return { cancelled: true }
  },
} satisfies Actions
