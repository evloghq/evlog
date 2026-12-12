// What happens in the hero when, as a pure function of time, so any frame renders on its own. One loop of PERIOD
// seconds; frame zero is its last state: the checkout's drawer in the accent, every call it made lit, the slow one to
// the tax API in the accent, its event open in the slot. Then the receipts job it queued climbs into the dark drawer,
// where nothing lights. The event clears, a new checkout leaves the window's Pay button, walks to the server, and the
// server calls Redis (a miss), the tax API (1.5 s), Postgres and Stripe in turn, each call adding its field.
import type { Scene } from './scene'

export const PERIOD = 10.5
const JOB_T = [0.6, 1.6] as const
const CLEAR = 2.3
const PAY = 2.85
const WALK = [3.0, 4.6] as const
type Hop = { id: 'redis' | 'tax' | 'postgres' | 'stripe'; out: number; dwell: number; back: number }
// each call: out, (dwell), back; the field it adds lands when it is back
const HOPS: Hop[] = [
  { id: 'redis', out: 4.75, dwell: 0, back: 5.2 },
  { id: 'tax', out: 5.2, dwell: 2.1, back: 7.9 },
  { id: 'postgres', out: 7.9, dwell: 0, back: 8.3 },
  { id: 'stripe', out: 8.3, dwell: 0, back: 8.75 },
]
const DONE = 8.85
// the request's own clock against the loop's: the travel is drawn slower than it was, the tax API's wait as long as
// the rest together, so the event's duration counts up the way the request spent it
const MS: [number, number][] = [
  [WALK[1], 0],
  [5.2, 9],
  [5.45, 12],
  [7.65, 1537],
  [7.9, 1540],
  [8.3, 1581],
  [8.75, 1858],
  [DONE, 1900],
]
// the rows of the checkout's event: user, cart, tax, payment, region; when each one lands
const ROW_AT = [WALK[1] + 0.1, 8.3, 7.9, 8.75, DONE]

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const smooth = (t: number) => {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}

export interface Call {
  id: Hop['id']
  s: number
  I: number
  dir: number
}
export type HeroState = ReturnType<ReturnType<typeof heroStory>>

export function heroStory(scene: Scene) {
  return (t: number) => {
    const u = ((t % PERIOD) + PERIOD) % PERIOD
    const path = scene.routePath('checkout')!
    const live = u >= CLEAR && u < DONE
    // the request's light on its way in, at constant speed, in and out over a tenth of a second
    let head = -1
    let headI = 0
    if (u >= WALK[0] && u < WALK[1] + 0.12) {
      head = path.len * clamp((u - WALK[0]) / (WALK[1] - WALK[0]))
      headI = smooth((u - WALK[0]) / 0.15) * (1 - smooth((u - WALK[1]) / 0.12))
    }
    // the way in: drawn as far as the request has come, whole once it is in
    const walked = !live || u >= WALK[1] ? 1 : u < WALK[0] ? 0 : clamp((u - WALK[0]) / (WALK[1] - WALK[0]))
    // the Pay button: in the accent at rest, eased back while the next checkout waits, a press as it leaves
    let pay = 1
    if (live)
      pay =
        u < PAY
          ? 1 - 0.75 * smooth((u - CLEAR) / 0.4)
          : 0.25 + 0.75 * smooth((u - PAY) / 0.15) * (1 - 0.5 * smooth((u - PAY - 0.25) / 0.6))
    // the drawer: eases down while it waits, comes back as the request arrives
    let acc = 1
    let pool = 1
    if (u >= CLEAR && u < WALK[1]) {
      const k = smooth((u - CLEAR) / 0.6)
      acc = 1 - 0.75 * k
      pool = 1 - 0.7 * k
    } else if (u >= WALK[1] && u < DONE + 0.6) {
      acc = 0.25 + 0.75 * smooth((u - WALK[1]) / 0.3)
      pool = 0.3 + 0.7 * smooth((u - WALK[1]) / 1.2)
    }
    const pulse = scene.ROOMS.map(() => 0)
    if (u >= WALK[1] && u < DONE + 0.6)
      pulse[scene.RI.checkout!] = 0.6 * smooth((u - WALK[1]) / 0.25) * (1 - smooth((u - DONE) / 0.6))
    // the calls: the light out and back along each, a call's line staying lit once made
    let call: Call | null = null
    const seen: Partial<Record<Hop['id'], number>> = {}
    for (const h of HOPS) {
      const p = scene.CALLS[h.id]
      if (!p) continue
      const tOut = h.dwell ? 0.3 : (h.back - h.out) / 2
      seen[h.id] = !live ? 1 : u < h.out ? 0 : smooth((u - h.out) / tOut)
      if (live && u >= h.out && u < h.back) {
        const tIn = h.dwell ? h.back - h.out - tOut - h.dwell : tOut
        let s: number
        let dir: number
        if (u < h.out + tOut) {
          s = p.len * smooth((u - h.out) / tOut)
          dir = 1
        } else if (u < h.out + tOut + h.dwell) {
          s = p.len
          dir = 0
        } else {
          s = p.len * (1 - smooth((u - h.out - tOut - h.dwell) / tIn))
          dir = -1
        }
        call = { id: h.id, s, I: 1, dir }
        // the store or service glows while the request is with it
        const k = h.dwell
          ? smooth((u - h.out - tOut + 0.1) / 0.3) * (1 - smooth((u - h.back + 0.35) / 0.3))
          : Math.max(0, 1 - Math.abs(u - h.out - tOut) / 0.25)
        const ri = scene.RI[h.id]!
        pulse[ri] = Math.max(pulse[ri]!, k)
      }
    }
    const tax = HOPS[1]!
    const cause = !live
      ? 0.6
      : u < tax.out + 0.3
        ? 0
        : u < tax.back
          ? smooth((u - tax.out - 0.3) / 0.4) * (1 - 0.4 * smooth((u - tax.back + 0.3) / 0.3))
          : 0.6
    const rows = ROW_AT.map((a, j) =>
      !live ? 1 : u < CLEAR + 0.5 ? 1 - smooth((u - CLEAR - 0.04 * j) / 0.3) : smooth((u - a) / 0.3),
    )
    let ms = 1900
    let running = false
    if (live && u >= WALK[1]) {
      running = u < DONE
      for (let i = 1; i < MS.length; i++) {
        const [a, b] = [MS[i - 1]!, MS[i]!]
        if (u <= b[0]) {
          ms = a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0])
          break
        }
      }
    }
    const pending = live && u < WALK[1]
    // the receipts pulse: it climbs to the dark drawer's floor and stops there
    let job = -1
    let jobI = 0
    if (u >= JOB_T[0] && u < JOB_T[1]) {
      const k = (u - JOB_T[0]) / (JOB_T[1] - JOB_T[0])
      job = scene.JOB.len * smooth(k)
      jobI = smooth(k / 0.15) * (1 - smooth((k - 0.8) / 0.2))
    }
    return {
      cause,
      pulse,
      head,
      headI,
      walked,
      pay,
      acc,
      pool,
      call,
      seen,
      rows,
      ms: Math.round(ms),
      running,
      pending,
      job,
      jobI,
      n: Math.floor((t - DONE) / PERIOD),
    }
  }
}

// The close's switch, as a pure function of the seconds since it started. Before it (s < 0) the model is the hero's
// last state with no accent: every part lit but the receipts task. Then a checkout leaves the window, walks to the
// server, the task it runs climbs into the top drawer, and the drawer's lamp comes on; its field lands on the event.
// From SWITCH on, and whenever motion is off, the model rests lit: frame zero.
export const SWITCH = 3.4
const C_WALK = [0.3, 1.6] as const
const C_CLIMB = [1.6, 2.3] as const
const C_LAMP = [2.1, 3.3] as const
const C_ROW = [2.5, 2.9] as const
const span = (s: number, [a, b]: readonly [number, number]) => smooth((s - a) / (b - a))

export type CloseState = ReturnType<ReturnType<typeof closeStory>>

export function closeStory(scene: Scene) {
  return (s: number) => {
    if (s >= SWITCH)
      return { lamp: 1, walked: 1, climbed: 1, row: 1, head: -1, headI: 0, job: -1, jobI: 0, after: true }
    const path = scene.routePath('checkout')!
    let head = -1
    let headI = 0
    let job = -1
    let jobI = 0
    // the request's light, at constant speed, in and out over a tenth of a second
    if (s >= C_WALK[0] && s < C_WALK[1] + 0.12) {
      head = path.len * clamp((s - C_WALK[0]) / (C_WALK[1] - C_WALK[0]))
      headI = smooth((s - C_WALK[0]) / 0.15) * (1 - smooth((s - C_WALK[1]) / 0.12))
    }
    if (s >= C_CLIMB[0] && s < C_CLIMB[1] + 0.12) {
      job = scene.JOB.len * clamp((s - C_CLIMB[0]) / (C_CLIMB[1] - C_CLIMB[0]))
      jobI = smooth((s - C_CLIMB[0]) / 0.1) * (1 - smooth((s - C_CLIMB[1]) / 0.12))
    }
    return {
      lamp: span(s, C_LAMP),
      walked: clamp((s - C_WALK[0]) / (C_WALK[1] - C_WALK[0])),
      climbed: clamp((s - C_CLIMB[0]) / (C_CLIMB[1] - C_CLIMB[0])),
      row: span(s, C_ROW),
      head,
      headI,
      job,
      jobI,
      after: s >= C_ROW[0],
    }
  }
}
