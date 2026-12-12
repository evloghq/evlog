// The close's model: the hero's shop (the same scene, camera and materials), after `npx evlog init`. The labels, the
// leader and the event are HTML and SVG over a canvas, placed by projecting the same camera, as in the hero. The canvas
// lives only near the close: its device is created within a screen of it and disposed beyond, and at rest it submits
// nothing. Without WebGPU, or until it is ready, the poster is frame zero.
import { camera, createScene, KIND, along, stretch } from './scene'
import type { Camera, Part, Path, Vec2, Vec3 } from './scene'
import { closeStory, SWITCH } from './story'
import type { CloseState } from './story'
import { ACCENT, boxHit, fmtMs, hits, hull, placeAt, svgEl } from './overlay'
import type { Light, Rect } from './overlay'

// the model is anchored to the stage, scaled by k under 1264 px
const AY = 474
const AYN = 126
const VIEW = {
  // under 1264 px the anchor also moves toward the middle, so the tax API stays on the screen
  wide: {
    f: 5300,
    dist: 70,
    yaw: 0.36,
    pitch: 0.32,
    target: [-0.2, 0.9, 0.2] as Vec3,
    anchor: (w: number, k: number): Vec2 => [w / 2 + 70 * k - 300 * (1 - k), AY],
  },
  narrow: {
    f: 3100,
    dist: 70,
    yaw: 0.34,
    pitch: 0.36,
    target: [0.5, 0.9, 0.3] as Vec3,
    anchor: (w: number): Vec2 => [w / 2 - 16, AYN],
  },
}

/**
 * Runs the close's model in `root` (the `#start` section). Under motion the switch plays once, when a third of the
 * stage is in view or when the reader copies the command.
 *
 * @returns Stops every loop and observer and releases the GPU device.
 */
export function startClose(root: HTMLElement): () => void {
  const scene = createScene(176)
  const { ROOMS, RI, PARTS, PI } = scene
  const state = closeStory(scene)
  const bk = root.querySelector<HTMLElement>('.bk')!
  const stage = bk.querySelector<HTMLElement>('.stage')!
  const ov = stage.querySelector<SVGSVGElement>('.ov')!
  const fig = bk.querySelector<HTMLElement>('.model')!
  const evEl = root.querySelector<HTMLElement>('[data-ev]')!
  const motion = document.documentElement.classList.contains('mo')
  const disposers: (() => void)[] = []
  let disposed = false

  // ── the switch's clock: s < 0 before it, s >= SWITCH at rest. Frame zero, and every frame without motion, is the rest.
  let t0: number | null = null
  let armed = false
  const clockS = () => (t0 !== null ? (performance.now() - t0) / 1000 : armed ? -1 : SWITCH)
  const playing = () => t0 !== null && (performance.now() - t0) / 1000 < SWITCH + 0.1

  let cam: Camera
  let W = 0
  let H = 0
  let narrow = false
  let k = 1
  let geo = 0
  function layout() {
    W = stage.clientWidth
    H = stage.clientHeight
    narrow = innerWidth <= 860
    if (scene.layoutName !== (narrow ? 'narrow' : 'wide')) {
      scene.build(narrow)
      geo++
    }
    const v = narrow ? VIEW.narrow : VIEW.wide
    k = narrow ? 1 : Math.min(1, W / 1264)
    const [cx, cy] = v.anchor(W, k)
    // the poster follows the same anchor and scale
    root.style.setProperty('--ck', String(k))
    root.style.setProperty('--cx', `${cx}px`)
    cam = camera({ width: W, height: H, cx, cy, f: v.f * k, yaw: v.yaw, pitch: v.pitch, dist: v.dist, target: v.target })
    placeOverlay()
  }

  // ── the overlay: a label per part, the boundary's name, the ring on the part the event points at and the leader
  const labels = PARTS.map(v => {
    const s = document.createElement('span')
    s.className = 'dir'
    s.innerHTML = v.dark ? `<span>${v.dir}${v.name}</span><span class="k">no logger</span>` : `<span>${v.name}</span>`
    s.hidden = true
    fig.append(s)
    return s
  })
  const DARK = PARTS.findIndex(v => v.dark)
  const bound = document.createElement('span')
  bound.className = 'dir bound'
  bound.innerHTML = '<span>shop</span><span>eu-west-1</span>'
  fig.append(bound)
  type Id = 'checkout' | 'receipts'
  interface Overlay {
    anchors: Partial<Record<Id, Vec2>>
    routes: Partial<Record<Id, string>>
    marks: SVGElement[][]
    ring?: SVGElement
    dot?: SVGElement
    lead?: SVGElement
    lx: number
    ly: number
    ex: number
    ey: number
    hx1: number
  }
  let G: Overlay = { anchors: {}, routes: {}, marks: [], lx: 0, ly: 0, ex: 0, ey: 0, hx1: 0 }
  let shown: string | null = null
  function placeOverlay() {
    ov.innerHTML = ''
    ov.setAttribute('viewBox', `0 0 ${W} ${H}`)
    G = { anchors: {}, routes: {}, marks: [], lx: 0, ly: 0, ex: 0, ey: 0, hx1: 0 }
    const P = (p: Vec3): Vec2 => {
      const s = cam.project(p)
      return [s[0], s[1]]
    }
    const cornersOf = (b: Part['boxes'][number]) => {
      const c: Vec2[] = []
      if (b.kind === KIND.cyl) {
        const cx = (b.lo[0] + b.hi[0]) / 2
        const cz = (b.lo[2] + b.hi[2]) / 2
        const r = (b.hi[0] - b.lo[0]) / 2
        for (let i = 0; i < 24; i++)
          for (const y of [b.lo[1], b.hi[1]])
            c.push(P([cx + r * Math.cos((i / 24) * Math.PI * 2), y, cz + r * Math.sin((i / 24) * Math.PI * 2)]))
      } else
        for (const x of [b.lo[0], b.hi[0]])
          for (const y of [b.lo[1], b.hi[1]]) for (const z of [b.lo[2], b.hi[2]]) c.push(P([x, y, z]))
      return c
    }
    const shapes = PARTS.map(v => hull(v.boxes.flatMap(cornersOf)))
    const sr = stage.getBoundingClientRect()
    const rect = (r: DOMRect, pad = 8): Rect => [
      r.left - sr.left - pad,
      r.top - sr.top - pad,
      r.right - sr.left + pad,
      r.bottom - sr.top + pad,
    ]
    const ink = (el: Element) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      return rect(r.getBoundingClientRect())
    }
    // the words of the close, in the stage's coordinates: no label or leader may touch them
    const boxes: Rect[] = [
      ...[...root.querySelectorAll('.sh h2, .sh .lede')].map(ink),
      ...[...root.querySelectorAll('.sh .do > *')].map(el => rect(el.getBoundingClientRect())),
    ]
    // the edges of the grid: a label stays inside the wrap's content box
    const ws = getComputedStyle(root)
    const rr = root.getBoundingClientRect()
    const gl = rr.left + parseFloat(ws.paddingLeft) - sr.left
    const gr = rr.right - parseFloat(ws.paddingRight) - sr.left
    const srv = PARTS[PI.job!]!.boxes[0]!
    let slotBox: Rect = [0, 0, 0, 0]
    if (!narrow) {
      const eh = parseFloat(getComputedStyle(evEl.querySelector('.eh')!).minHeight)
      // the slot hangs above the stores, its leader climbing the lane between the server and the stores
      const lane =
        (P([srv.hi[0], 0, srv.hi[2]])[0] +
          Math.min(...shapes[PI.redis!]!.concat(shapes[PI.postgres!]!).map(p => p[0]))) /
        2
      G.lx = Math.round(lane) + 0.5
      G.ly = Math.round(Math.min(...shapes[PI.job!]!.map(p => p[1]))) - 120.5
      G.ex = G.lx + 24
      G.ey = G.ly - 6 - eh
      G.hx1 = G.ex + 316
      placeAt(evEl, G.ex, G.ey)
      // the slot's room with the task's row open, whatever its type size
      const evH =
        eh +
        parseFloat(getComputedStyle(evEl.querySelector('.tree')!).marginTop) +
        6 * parseFloat(getComputedStyle(evEl).lineHeight)
      slotBox = [G.lx - 8, G.ey - 8, Math.max(G.hx1, G.ex + evEl.offsetWidth) + 8, G.ey + evH + 8]
    } else delete evEl.dataset.placed
    G.ring = svgEl(ov, 'circle', { class: 'ring', r: 7 })
    G.dot = svgEl(ov, 'circle', { class: 'dot', r: 3 })
    G.lead = svgEl(ov, 'path', { class: 'hair' })
    PARTS.forEach((v, i) => {
      const el = labels[i]!
      if (v.quiet || !v.name || v.id === 'server' || !v.boxes.length) {
        el.hidden = true
        return
      }
      el.hidden = false
      const w = el.offsetWidth
      const h = el.offsetHeight
      const b0 = v.boxes[0]!
      const top: Vec3 =
        b0.kind === KIND.cyl ? [(b0.lo[0] + b0.hi[0]) / 2, b0.hi[1], b0.lo[2]] : [b0.lo[0], b0.hi[1], b0.lo[2]]
      const foot: Vec3 = b0.kind === KIND.cyl ? [(b0.lo[0] + b0.hi[0]) / 2, 0, b0.hi[2]] : [b0.hi[0], 0, b0.hi[2]]
      let best: { rise: number; tx: number; yb: number; r: Rect } | null = null
      let x = 0
      let y0 = 0
      let down = false
      for (const dn of [false, true]) {
        const c = P(dn ? foot : top)
        const cx = Math.round(c[0]) + 0.5
        const cy = Math.round(c[1]) + 0.5
        for (const side of [1, -1]) {
          for (let rise = 16; rise <= (narrow ? 96 : 200); rise += 2) {
            const tx = side > 0 ? cx - 0.5 : cx + 0.5 - w
            const yb = dn ? cy + rise + 4 + h : cy - rise - 4
            const r: Rect = [tx, yb - h, tx + w, yb]
            if (r[0] < gl || r[2] > gr || r[1] < 8 || r[3] > H - 8) continue
            const pad: Rect = [r[0] - 6, r[1] - 6, r[2] + 6, r[3] + 6]
            const riser: Rect = [cx - 1, Math.min(cy, yb - h), cx + 1, Math.max(cy, yb)]
            if (
              shapes.some(s => hits(pad, s)) ||
              boxes.some(o => boxHit(pad, o) || boxHit(riser, o)) ||
              boxHit(pad, slotBox) ||
              boxHit(riser, slotBox)
            )
              continue
            if (!best || rise < best.rise) {
              best = { rise, tx, yb, r }
              x = cx
              y0 = cy
              down = dn
            }
            break
          }
        }
        if (best) break
      }
      el.hidden = !best
      if (!best) return
      boxes.push(best.r)
      G.marks[i] = [
        svgEl(ov, 'line', {
          class: 'riser',
          x1: x,
          x2: x,
          y1: y0 + (down ? 3 : -3),
          y2: y0 + (down ? best.rise : -best.rise),
        }),
        svgEl(ov, 'circle', { class: 'ldot', cx: x, cy: y0, r: 2 }),
      ]
      placeAt(el, best.tx, best.yb - h)
    })
    const bc = P([scene.BOUND[0], 0, scene.BOUND[3]])
    placeAt(bound, Math.round(bc[0]) + 8, Math.round(bc[1]) + 6)
    bound.hidden = narrow
    // the ring: on the checkout drawer's front right end before the switch, on the task drawer's front top corner after
    const px = (p: Vec2): Vec2 => [Math.round(p[0]) + 0.5, Math.round(p[1]) + 0.5]
    for (const id of ['checkout', 'receipts'] as const) {
      const r = scene.roomOf(id)
      G.anchors[id] = px(
        P(id === 'receipts' ? [r.hi[0], r.hi[1], r.hi[2]] : [r.hi[0], (r.lo[1] + r.hi[1]) / 2, r.hi[2]]),
      )
    }
    shown = null
    if (narrow) return
    // the leader: an orthogonal hairline from the ring to the slot, up the lane
    const clear = (pts: Vec2[], own: number) => {
      for (let j = 1; j < pts.length; j++) {
        const a = pts[j - 1]!
        const b = pts[j]!
        const r: Rect = [
          Math.min(a[0], b[0]) - 3,
          Math.min(a[1], b[1]) - 3,
          Math.max(a[0], b[0]) + 3,
          Math.max(a[1], b[1]) + 3,
        ]
        if (boxes.some(o => boxHit(r, o))) return false
        if (shapes.some((s, i) => i !== own && hits(r, s))) return false
      }
      return true
    }
    const busY = Math.round(Math.min(...shapes[PI.job!]!.map(p => p[1]))) - 23.5
    for (const id of ['checkout', 'receipts'] as const) {
      const p = G.anchors[id]!
      const own = scene.roomOf(id).part
      const tail: Vec2[] = [
        [G.lx, G.ly],
        [G.hx1, G.ly],
      ]
      const yr = Math.round(Math.min(...shapes[own]!.map(v => v[1]))) - 13.5
      const routes: Vec2[][] = [
        [p, [G.lx, p[1]], [G.lx, G.ly], ...tail.slice(1)],
        [p, [p[0], yr], [G.lx, yr], [G.lx, G.ly], ...tail.slice(1)],
        [p, [p[0], G.ly], ...tail],
        [p, [p[0], busY], [G.lx, busY], ...tail],
      ]
      const route = routes.find(rt => clear(rt.slice(0, -1), own))
      if (!route) {
        G.routes[id] = ''
        continue
      }
      const [a0, a1] = route as [Vec2, Vec2]
      const d = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1
      const s0: Vec2 = [a0[0] + ((a1[0] - a0[0]) / d) * 7, a0[1] + ((a1[1] - a0[1]) / d) * 7]
      G.routes[id] = `M${[s0, ...route.slice(1)].map(v => v.join(' ')).join('L')}`
    }
  }

  // ── the event: the hero's checkout event before the switch; after it, a later checkout with the task's field
  const tsEl = evEl.querySelector<HTMLElement>('[data-ts]')!
  const duEl = evEl.querySelector<HTMLElement>('[data-du]')!
  const newRow = evEl.querySelector<HTMLElement>('[data-new]')!
  function overlay(st: CloseState) {
    const key = st.after ? 'after' : 'before'
    if (key !== shown) {
      shown = key
      tsEl.textContent = st.after ? '14:09:42.716' : '14:02:11.338'
      duEl.textContent = fmtMs(scene.roomOf('checkout').ms! + (st.after ? scene.roomOf('receipts').ms! : 0))
      const id = st.after ? 'receipts' : 'checkout'
      const p = G.anchors[id]!
      for (const c of [G.ring!, G.dot!]) {
        c.setAttribute('cx', String(p[0]))
        c.setAttribute('cy', String(p[1]))
      }
      G.ring!.setAttribute('class', st.after ? 'ring' : 'ring off')
      G.dot!.style.display = st.after ? '' : 'none'
      G.lead!.setAttribute('d', narrow ? '' : G.routes[id] ?? '')
      labels[DARK]!.style.visibility = st.after ? 'hidden' : ''
      for (const m of G.marks[DARK] ?? []) m.style.visibility = st.after ? 'hidden' : ''
    }
    // the task's field opens its row as it lands, so nothing under the event moves
    newRow.style.display = st.row > 0 ? '' : 'none'
    newRow.style.height = st.row < 1 ? `${(24 * st.row).toFixed(2)}px` : ''
    newRow.style.opacity = st.row < 1 ? st.row.toFixed(3) : ''
  }

  // ── the switch: once, when the stage is in view under motion, or whenever the reader copies the command
  const play = () => {
    if (!motion) return
    armed = false
    t0 = performance.now()
    kick()
  }
  const copies = [...root.querySelectorAll('[data-copy]')]
  for (const b of copies) b.addEventListener('click', play)
  disposers.push(() => {
    for (const b of copies) b.removeEventListener('click', play)
  })
  let kick = () => overlay(state(clockS()))

  layout()
  const ro = new ResizeObserver(() => {
    if (stage.clientWidth !== W || stage.clientHeight !== H) {
      layout()
      kick()
    }
  })
  ro.observe(stage)
  disposers.push(() => ro.disconnect())
  document.fonts.ready.then(() => {
    if (!disposed) {
      layout()
      kick()
    }
  })
  kick()
  // the overlay's own clock while the switch plays and the canvas is not there to drive it
  let gpuOn = false
  let raf = 0
  const tick = () => {
    if (!gpuOn && playing()) kick()
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  disposers.push(() => cancelAnimationFrame(raf))

  // ── the canvas's life: within a screen of the close it exists, beyond it it is disposed and the poster stands
  if (navigator.gpu) {
    let life: Promise<(() => void) | null> | null = null
    let seen = false
    const release = () => {
      const l = life
      life = null
      l?.then(stop => stop?.())
    }
    const seenIo = new IntersectionObserver(
      ([e]) => {
        seen = (e?.intersectionRatio ?? 0) >= 0.35
        if (seen && armed) play()
      },
      { threshold: [0, 0.35] },
    )
    seenIo.observe(stage)
    const lifeIo = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && !life)
          life = startGpu(() => seen).catch((err: unknown) => {
            console.warn(err)
            life = null
            return null
          })
        else if (!e?.isIntersecting && life) release()
      },
      { rootMargin: '100% 0px 100% 0px' },
    )
    lifeIo.observe(stage)
    disposers.push(() => {
      seenIo.disconnect()
      lifeIo.disconnect()
      release()
    })
  }

  async function startGpu(seen: () => boolean): Promise<(() => void) | null> {
    const {
      init,
      surface,
      draw,
      effect,
      target,
      storage,
      sampler,
      texture,
      frameLoop,
      closeSceneWgsl,
      linesWgsl,
      bakeWgsl,
    } = await import('./gpu')
    const gpu = await init().catch(() => null)
    if (!gpu) return null
    if (disposed) {
      gpu.dispose()
      return null
    }
    const old = stage.querySelector('canvas')!
    const canvas = old.cloneNode() as HTMLCanvasElement
    old.replaceWith(canvas)
    const GROUND = [8 / 255, 8 / 255, 10 / 255, 1] as const
    const s = surface(gpu, canvas, {
      dpr: [1, Math.min(2, devicePixelRatio || 1)],
      depth: true,
      msaa: true,
      clearColor: GROUND,
    })
    const buf = (data: Float32Array<ArrayBuffer>) => {
      const b = storage(gpu, data.byteLength, 'read')
      b.write(data)
      return b
    }
    const samp = sampler(gpu, {
      minFilter: 'linear',
      magFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    })

    // the routes, printed once into an atlas row each: the drawers' and the task's
    await document.fonts.load('48px "Commit Mono"')
    const AW = 1024
    const ROW = 64
    const rows = ['checkout', 'items', 'products', 'orders', 'receipts']
    const cv = new OffscreenCanvas(AW, ROW * (rows.length + 1))
    const cx = cv.getContext('2d')!
    cx.font = '48px "Commit Mono"'
    cx.textBaseline = 'middle'
    cx.fillStyle = cx.strokeStyle = '#fff'
    cx.lineWidth = 1.6
    const text = (id: string) => (narrow && id === 'checkout' ? '/api/checkout' : scene.roomOf(id).label)
    rows.forEach((id, i) => {
      cx.fillText(text(id), 2, (i + 0.5) * ROW)
      cx.strokeText(text(id), 2, (i + 0.5) * ROW)
    })
    const atlas = texture(gpu, {
      kind: '2d',
      size: [AW, cv.height],
      format: 'rgba8unorm',
      usage: ['texture_binding', 'copy_dst', 'render_attachment'],
    })
    gpu.device.gpu.queue.copyExternalImageToTexture({ source: cv }, { texture: atlas.gpu, premultipliedAlpha: false }, [
      AW,
      cv.height,
    ])
    // a drawer's row in the atlas, plus one (0: no plate); the phone prints only the checkout's and the task's
    const rowOf = (id: string) => {
      const i = rows.indexOf(id)
      return i < 0 || (narrow && !['checkout', 'receipts'].includes(id)) ? 0 : i + 1
    }

    const plan = [-13, -9, 13, 11]
    const bakeT = target(gpu, {
      size: [1280, 1024],
      colors: [{ format: 'rgba16float' }, { format: 'rgba16float' }, { format: 'rgba16float' }],
    })
    const { BOXES } = scene
    const NB = BOXES.length
    const boxes = storage(gpu, (NB + 1) * 32, 'read')
    const vols = storage(gpu, NB * 80, 'read')
    const volBox = storage(gpu, NB * 32, 'read')
    const mesh = storage(gpu, scene.cylMesh().byteLength, 'read')
    const NV = scene.cylMesh().length / 8
    let bake: ReturnType<typeof effect> | null = null
    const U = {
      sel: [0, 0, 0, 0],
      selc: [0, 0, 0, 0],
      head: [0, 0, 0, 0],
      headc: [0, 0, 0, 0],
      job: [0, 0, 0, 0],
      foot: [0, 0, 0, 0],
      acc: [0, 0, 0, 0],
      lit: [1, 0.16, 0.16, 0],
    }
    const upload = () => {
      const ems = scene.emitters()
      const emArr = new Float32Array(ems.length * 20)
      ems.forEach((e, i) => {
        const qd = e.quad
        emArr.set([...qd[0], e.n[0], ...qd[1], e.n[1], ...qd[2], e.n[2], ...qd[3], 0, e.room, e.L, 0, e.box], i * 20)
      })
      volBox.write(new Float32Array(BOXES.flatMap(v => [...v.lo, v.kind, ...v.hi, 0])))
      const set = { bake: { plan, count: [ems.length, NB, 0, 0] }, ems: buf(emArr), vols: volBox }
      if (bake) bake.set(set)
      else bake = effect(gpu, bakeWgsl, { set })
      bake.draw(bakeT)
      boxes.write(
        new Float32Array([[-90, -0.05, -90, 0, 90, 0, 90, 0], ...BOXES.map((v, i) => [...v.lo, 1, ...v.hi, i])].flat()),
      )
      U.foot = [
        Math.min(...BOXES.map(b => b.lo[0])),
        Math.min(...BOXES.map(b => b.lo[2])),
        Math.max(...BOXES.map(b => b.hi[0])),
        Math.max(...BOXES.map(b => b.hi[2])),
      ]
      vols.write(
        new Float32Array(
          BOXES.flatMap(v => [
            ...v.lo,
            v.bays,
            ...v.hi,
            v.floors,
            RI[v.cells[0]!]!,
            v.dark ? 1 : 0,
            v.part,
            v.kind,
            0,
            !narrow && (v.part === PI.server || v.part === PI.job) ? 1 : 0,
            0,
            0,
            0,
            0,
            0,
            v.page,
          ]),
        ),
      )
      mesh.write(scene.cylMesh())
      // the plate's em: the hero's 12 px route at its scale, in world units; the phone's is larger for its closer lens
      U.lit[1] = narrow ? 0.27 : 0.16
    }
    let built = geo
    upload()
    const roomsArr = new Float32Array(ROOMS.length * 8)
    const rooms = buf(roomsArr)
    const MAXS = 160
    const segsArr = new Float32Array(MAXS * 12)
    const segs = buf(segsArr)

    const camU = () => ({
      vp: cam.VP,
      eye: [...cam.eye, 0],
      px: [s.dpr, 0, ROOMS.length, NB],
      plan,
      fade: [0, 0, 8, 13],
      view: [s.size[0], s.size[1], 0, 0],
      ...U,
    })
    const bind = () => ({
      cam: camU(),
      boxes,
      vols,
      rooms,
      bakeA: bakeT.colors[0]!,
      bakeB: bakeT.colors[1]!,
      bakeC: bakeT.colors[2]!,
      samp,
      mesh,
      atlas,
    })
    const floor = draw(gpu, {
      shader: closeSceneWgsl,
      entry: { fragment: 'fs_floor' },
      vertices: 36,
      instances: 1,
      cull: 'back',
      set: bind(),
    })
    const model = draw(gpu, {
      shader: closeSceneWgsl,
      entry: { fragment: 'fs_glass' },
      vertices: 36,
      instances: scene.NBOX,
      firstInstance: 1,
      cull: 'back',
      set: bind(),
    })
    const cyls = draw(gpu, {
      shader: closeSceneWgsl,
      entry: { vertex: 'vs_mesh', fragment: 'fs_cyl' },
      vertices: NV,
      instances: 1,
      cull: 'none',
      set: bind(),
    })
    const lineCam = () => ({ vp: cam.VP, eye: [...cam.eye, 0], px: [s.dpr, 1, s.size[0], s.size[1]] })
    const lines = draw(gpu, {
      shader: linesWgsl,
      vertices: 6,
      instances: 0,
      blend: 'additive',
      depth: { write: false, compare: 'less-equal' },
      set: { cam: lineCam(), segs },
    })
    let dirty = true
    s.onResize(() => {
      dirty = true
    })

    // the lamps, as in the hero: warm in the app, neutral outside it; the task's lamp is the accent at the warm lamps'
    // luminance, so it reads as coloured light and keeps its hue through the shoulder
    const warm: Vec3 = [1.0, 0.89, 0.77]
    const cool: Vec3 = [0.9, 0.9, 0.92]
    const lum = (c: Vec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    const tint = ACCENT.glow.map(v => (v * lum(warm) * 0.9) / lum(ACCENT.glow)) as Vec3

    let drawn = 0
    let lastS: number | null = null
    let nSeg = 0
    // the reader may already be looking at the close when the canvas is ready: then it rests lit, as the poster was
    if (motion && t0 === null && !seen()) armed = true
    kick = () => {
      dirty = true
    }
    gpuOn = true
    const loop = frameLoop(gpu, frame => {
      const sNow = clockS()
      const moving = playing() || (sNow !== lastS && sNow < SWITCH)
      if (!dirty && !moving && drawn > 2) {
        frame.cancel()
        return
      }
      dirty = false
      lastS = sNow
      if (built !== geo) {
        built = geo
        upload()
      }
      const st = state(sNow)
      write(st)
      overlay(st)
      frame.pass({ target: s }, p => {
        p.draw(floor)
        p.draw(model, { instances: scene.NBOX, firstInstance: 1 })
        p.draw(cyls)
        if (nSeg) p.draw(lines, { instances: nSeg })
      })
      if (++drawn === 2) stage.classList.add('live')
    })

    function write(st: CloseState) {
      ROOMS.forEach((r, i) => {
        if (r.off) return
        const { kind } = r.cells[0]!
        // every part lit as in the hero; the task's lamp comes on in the accent
        const base = r.stays ? 2.6 * st.lamp : kind === KIND.screen ? 1.35 : r.ext ? 1.5 : r.store ? 2.2 : 2.6
        const lamp = r.stays ? tint : r.ext ? cool : warm
        roomsArr.set([lamp[0] * base, lamp[1] * base, lamp[2] * base, 0, rowOf(r.id), 0, 0, 0], i * 8)
      })
      rooms.write(roomsArr)
      const r = scene.roomOf('receipts')
      U.lit[0] = st.lamp
      U.sel = [r.lo[0], r.lo[2], r.hi[0], r.hi[2]]
      U.selc = [...ACCENT.glow.map(v => v * 0.11 * st.lamp), r.lo[1]]
      const focus = scene.routePath('checkout')!
      U.head = [...(st.head >= 0 ? along(focus, st.head) : [0, -9, 0]), st.headI]
      U.headc = [...ACCENT.glow, 0]
      U.job = [...(st.job >= 0 ? along(scene.JOB, st.job) : [0, -9, 0]), st.jobI]
      U.acc = [...ACCENT.glow.map(v => v * 0.55), 0]

      nSeg = 0
      const seg = ([a, b]: [Vec3, Vec3], [ia, ib]: Vec2, c: readonly number[], w = 1) => {
        if (nSeg < MAXS) {
          segsArr.set([...a, ia, ...b, ib, ...c, w], nSeg * 12)
          nSeg++
        }
      }
      const path = (p: Path, c: readonly number[], upto = Infinity) => {
        for (const [a, b] of stretch(p, 0, Math.min(p.len, upto))) seg([along(p, a), along(p, b)], [1, 1], c)
      }
      const dim = [0.075, 0.075, 0.085]
      const lit = [0.3, 0.3, 0.32]
      const acc = ACCENT.glow.map(v => v * 0.55)
      const [x0, z0, x1, z1] = scene.BOUND
      const y = 0.003
      seg([[x0, y, z0], [x1, y, z0]], [1, 1], dim)
      seg([[x1, y, z0], [x1, y, z1]], [1, 1], dim)
      seg([[x1, y, z1], [x0, y, z1]], [1, 1], dim)
      seg([[x0, y, z1], [x0, y, z0]], [1, 1], dim)
      // the request in the accent, as far as it has come: the street to the server, then the task up the server's front
      // into its drawer, a line that hands over to the drawer's own light as the lamp comes on
      for (const id of ['wprod', 'phone']) {
        const p = scene.routePath(id)
        if (p) path(p, dim)
      }
      path(focus, dim)
      path(focus, acc, focus.len * st.walked)
      for (const id of ['redis', 'tax', 'postgres', 'stripe'] as const) {
        const p = scene.CALLS[id]
        if (p) {
          path(p, dim)
          path(p, lit)
        }
      }
      seg([scene.JOB.pts[0]!, scene.JOB.pts[1]!], [1, 1], [0.08, 0.08, 0.088])
      if (st.lamp < 1)
        path(
          scene.JOB,
          acc.map(v => v * (1 - st.lamp)),
          scene.JOB.len * st.climbed,
        )
      const light = (p: Path, { at, intensity, col, length }: Light) => {
        for (const [a, b] of stretch(p, at - length, at)) {
          const fa = 1 - (at - a) / length
          const fb = 1 - (at - b) / length
          seg([along(p, a), along(p, b)], [fa * fa * intensity, fb * fb * intensity], col)
        }
        for (const [a, b] of stretch(p, at - 0.05, at + 0.05)) seg([along(p, a), along(p, b)], [intensity, intensity], col, 2.5)
      }
      const headCol = ACCENT.glow.map(v => v * 0.9)
      if (st.head >= 0) light(focus, { at: st.head, intensity: st.headI, col: headCol, length: 0.7 })
      if (st.job >= 0) light(scene.JOB, { at: st.job, intensity: st.jobI, col: headCol, length: 0.35 })
      segs.write(segsArr.subarray(0, Math.max(1, nSeg) * 12))
      const cu = camU()
      floor.set({ cam: cu })
      model.set({ cam: cu })
      cyls.set({ cam: cu })
      lines.set({ cam: lineCam() })
    }

    return () => {
      loop.stop()
      gpuOn = false
      kick = () => overlay(state(clockS()))
      stage.classList.remove('live')
      gpu.dispose()
    }
  }

  return () => {
    disposed = true
    for (const d of disposers) d()
  }
}
