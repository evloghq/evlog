import type { WiringInput, WiringPlan } from '../../init/wiring'
import { planMiddlewareApp } from '../../init/wiring'

export default function planExpress(input: WiringInput): WiringPlan {
  return planMiddlewareApp(input, {
    source: 'evlog/express',
    declare: options => `/** Register once, before your routes: \`app.use(evlogMiddleware)\`. */\nexport const evlogMiddleware = evlog(${options})`,
    kind: 'middleware',
    register: ({ load }) => `${load('express', 'express')}
${load('{ evlogMiddleware }')}

const app = express()
app.use(evlogMiddleware)`,
  })
}
