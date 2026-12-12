import type { TimedEvent } from '~/composables/useTimedSequence'

/** Every figure's timeline plays at this share of the times it lists. */
export const FIGURE_PACE = 0.75

export interface UseFigureOptions {
  steps: TimedEvent[]
  /** Puts the figure back to its first frame. */
  reset: () => void
  /** Puts the figure on its last frame, for readers who prefer reduced motion. */
  settle: () => void
}

/**
 * Plays a docs figure once, the first time it is mostly in view, then holds its last frame.
 * Bind `root` to the `DocsFigure`, pass it `playing` and `duration` for its progress line, and wire `replay`.
 */
export function useFigure(opts: UseFigureOptions) {
  const root = ref<{ frame: HTMLElement | null }>()
  const finished = ref(false)
  const still = ref(false)
  const playing = ref(false)
  const paused = ref(false)

  const steps = opts.steps.map(step => ({ ...step, at: Math.round(step.at * FIGURE_PACE) })).sort((a, b) => a.at - b.at)
  const end = (steps.at(-1)?.at ?? 0) + 400
  function finish() {
    finished.value = true
    playing.value = false
    paused.value = false
  }
  steps.push({ at: end, run: finish })

  const sequence = useTimedSequence({
    events: steps,
    totalDuration: end + 20,
    onReset: () => {
      finished.value = false
      paused.value = false
      opts.reset()
    },
  })

  let observer: IntersectionObserver | undefined

  onMounted(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      still.value = true
      opts.settle()
      finished.value = true
      return
    }
    const el = root.value?.frame
    if (!el) return
    observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        playing.value = true
        paused.value = false
        sequence.start()
        observer?.disconnect()
      }
    }, { threshold: 0.45 })
    observer.observe(el)
  })

  onBeforeUnmount(() => observer?.disconnect())

  function stop() {
    observer?.disconnect()
    sequence.stop()
    finish()
  }

  function pause() {
    if (!playing.value || paused.value) return
    sequence.pause()
    paused.value = true
  }

  function resume() {
    if (!playing.value || !paused.value) return
    sequence.resume()
    paused.value = false
  }

  function togglePlay() {
    if (still.value) return
    if (playing.value) {
      if (paused.value) resume()
      else pause()
    } else {
      replay()
    }
  }

  function replay() {
    playing.value = true
    paused.value = false
    sequence.restart()
  }

  return { root, finished, still, playing, paused, duration: end, replay, stop, pause, resume, togglePlay }
}

/** A reader can take over the timeline at any step and hold it there until replay. */
export function useFigureSteps(count: number) {
  const current = ref(0)
  const figure = useFigure({
    steps: Array.from({ length: count }, (_, index) => ({
      at: index * 720,
      run: () => {
        current.value = index
      },
    })),
    reset: () => {
      current.value = 0
    },
    settle: () => {
      current.value = count - 1
    },
  })

  function inspect(index: number) {
    figure.stop()
    current.value = Math.max(0, Math.min(count - 1, index))
  }

  function stepBy(delta: number, max = count - 1) {
    figure.stop()
    current.value = Math.max(0, Math.min(max, current.value + delta))
  }

  return { ...figure, current, inspect, stepBy }
}
