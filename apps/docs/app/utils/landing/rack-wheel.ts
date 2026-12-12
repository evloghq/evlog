type RackWheel = Pick<WheelEvent, 'timeStamp' | 'deltaMode' | 'deltaX' | 'deltaY' | 'preventDefault'>

export function createRackWheel() {
  let travel = 0
  let lastWheel = -Infinity
  let lastDelta = 0
  let captured = false
  let lastStep: number | undefined
  let slowing = false

  return (event: RackWheel, canStep: boolean) => {
    if (!event.deltaX && !event.deltaY) return 0
    const gap = event.timeStamp - lastWheel
    const delta = event.deltaY
    const speed = Math.abs(delta)
    const vertical = speed > Math.abs(event.deltaX)
    const discrete = event.deltaMode !== 0
    const newGesture = gap > 220 || discrete
    lastWheel = event.timeStamp

    // Keep small momentum tails on their original target, even across the bezel.
    if (newGesture || (gap > 64 && speed >= 8)) {
      captured = canStep && vertical
      if (!captured || newGesture || lastStep !== undefined) travel = 0
      lastStep = undefined
      slowing = false
    }
    if (!captured) return 0
    event.preventDefault()
    if (!vertical || !canStep) return 0

    // A new swipe can reverse or accelerate before the previous one has stopped.
    if (lastStep !== undefined) {
      if (speed < lastDelta) slowing = true
      const sustained = !slowing && event.timeStamp - lastStep >= 240
      if (travel * delta < 0 || sustained || (slowing && speed >= lastDelta + 4)) {
        travel = 0
        lastStep = undefined
        slowing = false
      }
    }
    lastDelta = speed
    if (lastStep !== undefined) return 0
    if (travel * delta < 0) travel = 0
    travel += delta
    if (!discrete && Math.abs(travel) < 64) return 0
    lastStep = event.timeStamp
    return Math.sign(travel)
  }
}
