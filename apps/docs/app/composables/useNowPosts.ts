import type { NowPost } from '../utils/now'
import type { NuxtError } from '#app'

export interface NowList {
  posts: ComputedRef<NowPost[]>
  error: Ref<NuxtError | undefined>
}

/** The articles, newest first. A list that failed to load is an error, not an empty list, which the pages answer with a 404. */
export function useNowPosts() {
  const { posts, error } = inject<NowList>('now')!
  if (error.value) {
    throw createError({ statusCode: error.value.statusCode, statusMessage: error.value.statusMessage, fatal: true })
  }
  return posts
}
