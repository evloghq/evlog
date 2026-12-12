import type { Scene } from './scene'

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (t: number) => {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}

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
