import type { WiringInput, WiringPlan } from '../../init/wiring'
import { planMiddlewareApp } from '../../init/wiring'

export default function planFastify(input: WiringInput): WiringPlan {
  return planMiddlewareApp(input, {
    source: 'evlog/fastify',
    typeImports: [`import type { EvlogFastifyOptions } from 'evlog/fastify'`],
    declare: (options, typescript) => `/** Register once, before your routes: \`await app.register(evlog, evlogOptions)\`. */\nexport { evlog }\nexport const evlogOptions${typescript ? ': EvlogFastifyOptions' : ''} = ${options}`,
    kind: 'plugin',
    register: ({ load, commonjs }) => `${load('Fastify', 'fastify')}
${load('{ evlog, evlogOptions }')}

const app = Fastify({ logger: false })
${commonjs ? '' : 'await '}app.register(evlog, evlogOptions)`,
  })
}
