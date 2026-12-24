import { codeRoutesAdapter } from '../shared/code-routes'
import { ELYSIA_METHODS } from './index'

/**
 * Elysia: `app.get/post/…('/path', handler, options?)` on an `Elysia` instance,
 * and `app.route('METHOD', '/path', handler)`. A `prefix` option and `.group()`
 * are not resolved, so their routes report the path as written.
 */
export default codeRoutesAdapter({
  framework: 'elysia',
  methods: ELYSIA_METHODS,
  on: ['route'],
  handlerAt: 1,
  middleware: { source: 'evlog/elysia', register: ['use'] },
})
