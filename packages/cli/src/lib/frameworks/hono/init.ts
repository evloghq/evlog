import type { WiringInput, WiringPlan } from '../../init/wiring'
import { planMiddlewareApp } from '../../init/wiring'

export default function planHono(input: WiringInput): WiringPlan {
  return planMiddlewareApp(input, {
    source: 'evlog/hono',
    declare: options => `/** Register once, before your routes: \`app.use(evlogMiddleware)\`. */\nexport const evlogMiddleware = evlog(${options})`,
    kind: 'middleware',
    register: ({ load, typescript }) => `${load('{ Hono }', 'hono')}
${typescript ? `import type { EvlogVariables } from 'evlog/hono'\n` : ''}${load('{ evlogMiddleware }')}

const app = new Hono${typescript ? '<EvlogVariables>' : ''}()
app.use(evlogMiddleware)`,
  })
}
