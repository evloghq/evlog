// The hero's model: the shop in frosted glass on a WebGPU canvas over a poster of its frame zero. Labels, the routes on
// the drawers, the leader and the event are HTML and SVG on top, placed by projecting the same camera. Without WebGPU,
// or until it is ready, the poster stands and the overlay still runs its loop.
import { camera, createScene, KIND, along, stretch } from './scene'
import type { Box, Camera, Part, Path, Vec2, Vec3 } from './scene'
import { heroStory, PERIOD } from './story'
import type { HeroState } from './story'
import { ACCENT, boxHit, fmtMs, hits, hull, placeAt, svgEl } from './overlay'
import type { Light, Rect } from './overlay'

const DRAWERS = ['checkout', 'items', 'products', 'orders']

// the camera: a long lens from the front left; the anchor is where the target lands, in CSS px of the hero. A hero
// shorter than 900 px scales the model by --k, and the poster with it.
const VIEW = {
  wide: {
    f: 5300,
    dist: 70,
    yaw: 0.36,
    pitch: 0.32,
    target: [-0.2, 0.9, 0.2] as Vec3,
    anchor: (w: number, k: number): Vec2 => [w / 2 + 70 * k, 630 * k],
  },
  narrow: {
    f: 3100,
    dist: 70,
    yaw: 0.34,
    pitch: 0.36,
    target: [0.5, 0.9, 0.3] as Vec3,
    anchor: (w: number): Vec2 => [w / 2 + 6, 572],
  },
}

const pad2 = (v: number, n = 2) => String(v).padStart(n, '0')
const clock = (base: string, ms: number) => {
  const [h = 0, m = 0, s = 0] = base.split(':').map(Number)
  const t = Math.round(((h * 60 + m) * 60 + s) * 1000 + ms)
  return `${pad2(Math.floor(t / 3600000))}:${pad2(Math.floor(t / 60000) % 60)}:${pad2(
    Math.floor(t / 1000) % 60,
  )}.${pad2(t % 1000, 3)}`
}
const jitter = (n: number) => {
  const s = Math.sin(n * 91.7 + 3.3) * 43758.5453
  return Math.round((s - Math.floor(s)) * 900)
}

/**
 * Runs the hero's model in `hero` (the `.hero` section): the overlay at once, the WebGPU canvas once it is ready.
 *
 * @returns Stops every loop and observer and releases the GPU device.
 */
export function startHero(hero: HTMLElement): () => void {
  const scene = createScene(1200)
  const { ROOMS, RI, PARTS, PI, BOXES } = scene
  const state = heroStory(scene)
  const still = document.documentElement.classList.contains('still')
  const canvas = hero.querySelector('canvas')!
  const ov = hero.querySelector<SVGSVGElement>('.ov')!
  const fig = hero.querySelector<HTMLElement>('.model')!
  const evEl = fig.querySelector<HTMLElement>('[data-ev]')!
  const disposers: (() => void)[] = []
  let disposed = false

  let cam: Camera
  let W = 0
  let H = 0
  let narrow = false
  let geo = 0
  function layout() {
    W = hero.clientWidth
    H = hero.clientHeight
    narrow = W <= 860
    if (scene.layoutName !== (narrow ? 'narrow' : 'wide')) {
      scene.build(narrow)
      geo++
    }
    const v = narrow ? VIEW.narrow : VIEW.wide
    const k = narrow ? 1 : Math.min(1, H / 900)
    document.documentElement.style.setProperty('--k', String(k))
    const [cx, cy] = v.anchor(W, k)
    cam = camera({ width: W, height: H, cx, cy, f: v.f * k, yaw: v.yaw, pitch: v.pitch, dist: v.dist, target: v.target })
    placeOverlay()
  }

  // ── the overlay: a label per part, the routes on the drawers, the boundary's name, the ring on the selected part and
  // its leader to the event slot
  const labels = PARTS.map(v => {
    const s = document.createElement('span')
    s.className = 'dir'
    s.innerHTML = v.dark ? `<span>${v.dir}${v.name}</span><span class="k">no logger</span>` : `<span>${v.name}</span>`
    if (v.quiet || !v.name) s.hidden = true
    fig.append(s)
    return s
  })
  const DARK = PARTS.findIndex(v => v.dark)
  const plates = DRAWERS.map(id => {
    const s = document.createElement('span')
    s.className = 'route'
    s.textContent = scene.roomOf(id).label
    fig.append(s)
    return s
  })
  const bound = document.createElement('span')
  bound.className = 'dir bound'
  bound.innerHTML = '<span>shop</span><span>eu-west-1</span>'
  fig.append(bound)
  for (const el of [evEl, ...labels, ...plates, bound]) el.dataset.at = ''

  interface Overlay {
    anchors: Vec2[]
    routes: string[]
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
  let G: Overlay = { anchors: [], routes: [], marks: [], lx: 0, ly: 0, ex: 0, ey: 0, hx1: 0 }
  let shown: string | null = null
  function placeOverlay() {
    ov.innerHTML = ''
    ov.setAttribute('viewBox', `0 0 ${W} ${H}`)
    G = { anchors: [], routes: [], marks: [], lx: 0, ly: 0, ex: 0, ey: 0, hx1: 0 }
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
    const hr = hero.getBoundingClientRect()
    const rect = (r: DOMRect, pad = 8): Rect => [
      r.left - hr.left - pad,
      r.top - hr.top - pad,
      r.right - hr.left + pad,
      r.bottom - hr.top + pad,
    ]
    const ink = (el: Element) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      return rect(r.getBoundingClientRect())
    }
    const boxes: Rect[] = [
      ...[...hero.querySelectorAll('.copy h1, .copy .sub')].map(ink),
      ...[...hero.querySelectorAll('.actions > *, .nav')].map(el => rect(el.getBoundingClientRect())),
    ]
    // the slot: above the stores, its header level with the server's roof
    const srv = PARTS[PI.job!]!.boxes[0]!
    if (!narrow) {
      // the lane between the server and the stores: the leader climbs it to the slot, which hangs above the stores
      const lane =
        (P([srv.hi[0], 0, srv.hi[2]])[0] +
          Math.min(...shapes[PI.redis!]!.concat(shapes[PI.postgres!]!).map(p => p[0]))) /
        2
      G.lx = Math.round(lane) + 0.5
      G.ly = Math.round(Math.min(...shapes[PI.job!]!.map(p => p[1]))) - 96.5
      G.ex = G.lx + 24
      G.ey = G.ly - 54
      G.hx1 = G.ex + 316
    } else {
      G.ex = 20
      G.ey = 676
    }
    placeAt(evEl, G.ex, G.ey)
    G.ring = svgEl(ov, 'circle', { class: 'ring', r: 7 })
    G.dot = svgEl(ov, 'circle', { class: 'dot', r: 3 })
    G.lead = svgEl(ov, 'path', { class: 'hair' })
    const evH = 48 + 12 + 5 * (narrow ? 20 : 24)
    const slotBox: Rect = !narrow ? [G.lx - 8, G.ey - 8, G.hx1 + 8, G.ey + evH + 8] : [0, G.ey - 12, W, G.ey + evH + 12]
    // the routes, written on the drawers' fronts in the ink of a label printed on the glass
    DRAWERS.forEach((id, i) => {
      const r = scene.roomOf(id)
      const ym = (r.lo[1] + r.hi[1]) / 2
      const [, , z] = r.hi
      const o = P([r.lo[0] + 0.16, ym, z])
      const ex = P([r.lo[0] + 1.16, ym, z])
      const ey = P([r.lo[0] + 0.16, ym - 1, z])
      const ax: Vec2 = [ex[0] - o[0], ex[1] - o[1]]
      const ay: Vec2 = [ey[0] - o[0], ey[1] - o[1]]
      const la = Math.hypot(...ax)
      const lb = Math.hypot(...ay)
      const el = plates[i]!
      const h = 12
      // the phone's drawers are too narrow for a route: only the checkout's, its path alone
      el.textContent = narrow ? r.label.split(' ')[1]! : r.label
      el.style.visibility = narrow && id !== 'checkout' ? 'hidden' : ''
      el.style.transform = `matrix(${ax[0] / la}, ${ax[1] / la}, ${ay[0] / lb}, ${ay[1] / lb}, ${
        o[0] - ((ay[0] / lb) * h) / 2
      }, ${o[1] - ((ay[1] / lb) * h) / 2})`
      el.dataset.placed = ''
    })
    // labels, one grammar: a dot on a corner, a riser, the name at its end. Up from the top's back-left corner where
    // there is room, else down from the foot's front-right corner.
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
            if (r[0] < (narrow ? 16 : 20) || r[2] > W - (narrow ? 16 : 20) || r[1] < 72 || r[3] > H - 16) continue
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
    // the boundary's name, on the floor at its front left corner
    const bc = P([scene.BOUND[0], 0, scene.BOUND[3]])
    placeAt(bound, Math.round(bc[0]) + 8, Math.round(bc[1]) + 6)
    bound.hidden = narrow
    // each part's ring: a drawer at the right end of its front, a window at the top of its front, a store or a service
    // at the front of its top edge, the dark drawer at its front top corner
    const px = (p: Vec2): Vec2 => [Math.round(p[0]) + 0.5, Math.round(p[1]) + 0.5]
    ROOMS.forEach((r, i) => {
      if (r.off) return
      const b: Box = BOXES[r.cells[0]!.box]!
      const mid: Vec3 = [(r.lo[0] + r.hi[0]) / 2, (r.lo[1] + r.hi[1]) / 2, r.hi[2]]
      let p: Vec3
      if (b.part === PI.server) p = [r.hi[0], mid[1], r.hi[2]]
      else if (r.stays) p = [r.hi[0], r.hi[1], r.hi[2]]
      else p = [mid[0], r.hi[1], r.hi[2]]
      G.anchors[i] = px(P(p))
    })
    shown = null
    if (narrow) return
    // the leaders: orthogonal hairlines to the slot: straight across, or up and across over the parts in the way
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
        if (shapes.some((s, k) => k !== own && hits(r, s))) return false
      }
      return true
    }
    const busY = Math.round(Math.min(...shapes[PI.job!]!.map(p => p[1]))) - 23.5
    ROOMS.forEach((r, i) => {
      if (r.off) return
      const p = G.anchors[i]!
      const own = r.part
      const tail: Vec2[] = [
        [G.lx, G.ly],
        [G.hx1, G.ly],
      ]
      const yr = Math.round(Math.min(...shapes[own]!.map(q => q[1]))) - 13.5
      const routes: Vec2[][] = [
        [p, [G.lx, p[1]], [G.lx, G.ly], ...tail.slice(1)],
        [p, [p[0], yr], [G.lx, yr], [G.lx, G.ly], ...tail.slice(1)],
        [p, [p[0], G.ly], ...tail],
        [p, [p[0], busY], [G.lx, busY], ...tail],
      ]
      const route = routes.find(rt => clear(rt.slice(0, -1), own))
      if (!route) {
        G.routes[i] = ''
        return
      }
      const [a0, a1] = route as [Vec2, Vec2]
      const d = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1
      const start: Vec2 = [a0[0] + ((a1[0] - a0[0]) / d) * 7, a0[1] + ((a1[1] - a0[1]) / d) * 7]
      G.routes[i] = `M${[start, ...route.slice(1)].map(q => q.join(' ')).join('L')}`
    })
  }

  // ── the slot: one event at a time, the selected part's
  const focusRoom = scene.roomOf('checkout')
  function slotHtml(i: number, n: number) {
    const r = ROOMS[i]!
    if (!r.ev) {
      return (
        `<p class="eh"><span class="d">server/tasks/</span> <span class="rq"><span class="v">${r.label}</span> <span class="d">scheduled task</span></span></p>` +
        '<ul class="tree"><li><span class="k">event:</span> <span class="v">none</span></li><li><span class="k">logger:</span> <span class="m">not set up</span></li></ul>'
      )
    }
    const [method, path, status, fields, own] = r.ev
    const isFocus = r.ev === focusRoom.ev
    const src = isFocus ? focusRoom : r
    const ts = isFocus && n >= 0 ? clock(src.at!, (n + 1) * PERIOD * 1000 + jitter(n) - 450) : src.at!
    const rows = fields
      .map(([k, v], j) =>
        j === own
          ? `<li class="f"><span class="a">${k}:</span> <span class="v">${v}</span></li>`
          : `<li><span class="k">${k}:</span> <span class="m">${v}</span></li>`,
      )
      .join('')
    return `<p class="eh"><span class="d">${ts}</span> <span class="v">INFO</span> <span class="d">[shop]</span> <span class="rq"><span class="v">${method} ${path}</span> <span class="v st">${status}</span> <span class="d">in <span class="du">${fmtMs(
      src.ms!,
    )}</span></span></span></p><ul class="tree">${rows}</ul>`
  }
  function overlay(st: HeroState, sel: number) {
    const r = ROOMS[sel]!
    const live = r.ev === focusRoom.ev
    const key = `${sel}:${live ? st.n : 0}`
    if (key !== shown) {
      const first = shown === null
      shown = key
      evEl.innerHTML = slotHtml(sel, st.n)
      if (!first && !still) {
        evEl.classList.add('swap')
        void evEl.offsetWidth
        evEl.classList.remove('swap')
      }
      const p = G.anchors[sel]!
      const dark = !r.ev
      G.ring!.setAttribute('cx', String(p[0]))
      G.ring!.setAttribute('cy', String(p[1]))
      G.dot!.setAttribute('cx', String(p[0]))
      G.dot!.setAttribute('cy', String(p[1]))
      G.ring!.setAttribute('class', dark ? 'ring off' : 'ring')
      G.dot!.style.display = dark ? 'none' : ''
      G.lead!.setAttribute('d', narrow ? '' : G.routes[sel] ?? '')
      const off = sel === RI.receipts
      labels[DARK]!.style.visibility = off ? 'hidden' : ''
      for (const m of G.marks[DARK] ?? []) m.style.visibility = off ? 'hidden' : ''
    }
    // the checkout's event fills in as its calls come back, its duration counting while it runs
    evEl.querySelectorAll<HTMLElement>('.tree li').forEach((li, j) => {
      li.style.opacity = live ? String(st.rows[j]) : ''
    })
    const du = evEl.querySelector('.du')
    if (live && du) {
      du.textContent = st.pending ? '…' : fmtMs(st.ms)
      evEl.classList.toggle('run', st.running || st.pending)
    } else evEl.classList.remove('run')
  }

  // ── hover: the part under the cursor takes the slot, the ring and the accent
  let hover = -1
  let leaveT = 0
  const pickAt = (e: PointerEvent) => {
    const r = hero.getBoundingClientRect()
    return scene.pick(cam.ray(e.clientX - r.left, e.clientY - r.top))
  }
  const setHover = (i: number) => {
    clearTimeout(leaveT)
    if (i < 0 && hover >= 0) {
      leaveT = window.setTimeout(() => {
        hover = -1
        kick()
      }, 160)
      return
    }
    if (i !== hover) {
      hover = i
      kick()
    }
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') setHover(pickAt(e))
  }
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') setHover(-1)
  }
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') {
      clearTimeout(leaveT)
      hover = pickAt(e)
      kick()
    }
  }
  hero.addEventListener('pointermove', onMove)
  hero.addEventListener('pointerleave', onLeave)
  hero.addEventListener('pointerdown', onDown)
  disposers.push(() => {
    hero.removeEventListener('pointermove', onMove)
    hero.removeEventListener('pointerleave', onLeave)
    hero.removeEventListener('pointerdown', onDown)
    clearTimeout(leaveT)
  })
  const selected = () => (hover >= 0 ? hover : RI.checkout!)

  // reduced motion holds frame zero
  const start = performance.now()
  const clockT = () => (still ? 0 : (performance.now() - start) / 1000)
  let kick = () => {
    overlay(state(clockT()), selected())
  }

  layout()
  const ro = new ResizeObserver(() => {
    if (hero.clientWidth !== W || hero.clientHeight !== H) {
      layout()
      kick()
    }
  })
  ro.observe(hero)
  disposers.push(() => ro.disconnect())
  document.fonts.ready.then(() => {
    if (!disposed) {
      layout()
      kick()
    }
  })
  let overlayOnly = true
  let raf = 0
  const tick = () => {
    if (overlayOnly) overlay(state(clockT()), selected())
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  disposers.push(() => cancelAnimationFrame(raf))
  overlay(state(clockT()), selected())

  if (navigator.gpu) {
    startGpu()
      .then(stop => {
        if (stop) {
          if (disposed) stop()
          else disposers.push(stop)
        }
      })
      .catch((e: unknown) => console.warn(e))
  }

  async function startGpu() {
    const { init, surface, draw, effect, target, storage, sampler, frameLoop, heroSceneWgsl, linesWgsl, bakeWgsl } =
      await import('./gpu')
    const gpu = await init().catch(() => null)
    if (!gpu) return null
    if (disposed) {
      gpu.dispose()
      return null
    }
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

    const plan = [-13, -9, 13, 11]
    const bakeT = target(gpu, {
      size: [1280, 1024],
      colors: [{ format: 'rgba16float' }, { format: 'rgba16float' }, { format: 'rgba16float' }],
    })
    const NB = BOXES.length
    const boxes = storage(gpu, (NB + 1) * 32, 'read')
    const vols = storage(gpu, NB * 80, 'read')
    const volBox = storage(gpu, NB * 32, 'read')
    const meshData = scene.cylMesh()
    const mesh = storage(gpu, meshData.byteLength, 'read')
    const NV = meshData.length / 8
    let bake: ReturnType<typeof effect> | null = null
    const U = {
      sel: [0, 0, 0, 0],
      selc: [0, 0, 0, 0],
      head: [0, 0, 0, 0],
      headc: [0, 0, 0, 0],
      job: [0, 0, 0, 0],
      foot: [0, 0, 0, 0],
      acc: [0, 0, 0, 0],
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
    }
    let built = geo
    upload()
    const roomsArr = new Float32Array(ROOMS.length * 8)
    const rooms = buf(roomsArr)
    const MAXS = 160
    const segsArr = new Float32Array(MAXS * 12)
    const segs = buf(segsArr)

    const camU = (t = 0) => ({
      vp: cam.VP,
      eye: [...cam.eye, t],
      px: [s.dpr, 0, ROOMS.length, NB],
      plan,
      fade: [0, 0, 8, 13],
      view: [s.size[0], s.size[1], 0, 0],
      ...U,
    })
    const lineCam = () => ({ vp: cam.VP, eye: [...cam.eye, 0], px: [s.dpr, 1, s.size[0], s.size[1]] })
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
    })
    const floor = draw(gpu, {
      shader: heroSceneWgsl,
      entry: { fragment: 'fs_floor' },
      vertices: 36,
      instances: 1,
      cull: 'back',
      set: bind(),
    })
    const model = draw(gpu, {
      shader: heroSceneWgsl,
      entry: { fragment: 'fs_glass' },
      vertices: 36,
      instances: scene.NBOX,
      firstInstance: 1,
      cull: 'back',
      set: bind(),
    })
    const cyls = draw(gpu, {
      shader: heroSceneWgsl,
      entry: { vertex: 'vs_mesh', fragment: 'fs_cyl' },
      vertices: NV,
      instances: 1,
      cull: 'none',
      set: bind(),
    })
    const lines = draw(gpu, {
      shader: linesWgsl,
      vertices: 6,
      instances: 0,
      blend: 'additive',
      depth: { write: false, compare: 'less-equal' },
      set: { cam: lineCam(), segs },
    })
    s.onResize(() => {
      floor.set({ cam: camU() })
      model.set({ cam: camU() })
      cyls.set({ cam: camU() })
      lines.set({ cam: lineCam() })
    })

    // the lamps: a warm white in the app's parts, a neutral white in the services outside it; the selected part's the
    // accent at a lower luminance, so it reads as coloured light and keeps its hue through the shoulder
    const warm: Vec3 = [1.0, 0.89, 0.77]
    const cool: Vec3 = [0.9, 0.9, 0.92]
    const lum = (c: Vec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    const tint = ACCENT.glow.map(v => (v * lum(warm) * 0.9) / lum(ACCENT.glow)) as Vec3

    let visible = true
    let dirty = true
    let drawn = 0
    let last = performance.now()
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting
    })
    io.observe(hero)
    const blue = ROOMS.map(() => 0)
    let easing = false
    kick = () => {
      dirty = true
    }
    overlayOnly = false
    let nSeg = 0
    const loop = frameLoop(gpu, frame => {
      if (!visible && drawn > 2) return
      if (still && !dirty && !easing && drawn > 24) return
      dirty = false
      if (built !== geo) {
        built = geo
        upload()
      }
      const now = performance.now()
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const t = clockT()
      const sel = selected()
      easing = false
      blue.forEach((v, i) => {
        const goal = i === sel && ROOMS[i]!.ev ? 1 : 0
        const k = still && drawn === 0 ? 1 : Math.min(1, dt / 0.14)
        blue[i] = v + (goal - v) * k
        if (Math.abs(blue[i]! - goal) > 0.002) easing = true
        else blue[i] = goal
      })
      const st = state(t)
      write(st, t, sel)
      overlay(st, sel)
      frame.pass({ target: s }, p => {
        p.draw(floor)
        p.draw(model, { instances: scene.NBOX, firstInstance: 1 })
        p.draw(cyls)
        if (nSeg) p.draw(lines, { instances: nSeg })
      })
      if (++drawn === 2) hero.classList.add('live')
    })

    function write(st: HeroState, t: number, sel: number) {
      const focusSel = ROOMS[sel]!.ev === focusRoom.ev
      ROOMS.forEach((r, i) => {
        // the checkout's accent eases down while it waits for the next request and comes back as it lands; a store or a
        // service shows it only while hovered. The tax API is the cause: it takes the accent while the request waits on
        // it, and keeps some of it
        const a = r.id === 'tax' && focusSel ? Math.max(blue[i]!, st.cause) : blue[i]! * (r.focus ? st.acc : 1)
        if (r.off) return
        const { kind } = r.cells[0]!
        const base = r.stays ? 0 : kind === KIND.screen ? 1.35 : r.ext ? 1.5 : r.store ? 2.2 : 2.6
        const I = base * (1 + 0.35 * st.pulse[i]!)
        const lamp = r.ext ? cool : warm
        const c = lamp.map((w, k) => (w + (tint[k]! - w) * a) * I)
        roomsArr.set([c[0]!, c[1]!, c[2]!, 0, 0, 0, 0, 0], i * 8)
      })
      rooms.write(roomsArr)
      const r = ROOMS[sel]!
      const amt = r.ev ? blue[sel]! * (r.focus ? st.pool : 1) : 0
      U.sel = [r.lo[0], r.lo[2], r.hi[0], r.hi[2]]
      U.selc = [...ACCENT.glow.map(v => v * 0.11 * amt * (r.focus ? 1 : 0.6)), r.lo[1]]
      const focus = scene.routePath('checkout')!
      const hp = st.head >= 0 ? along(focus, st.head) : [0, -9, 0]
      U.head = [...hp, st.headI * (focusSel ? 1 : 0.5)]
      U.headc = focusSel ? [...ACCENT.glow, 0] : [0.5, 0.48, 0.46, 0]
      U.job = [...(st.job >= 0 ? along(scene.JOB, st.job) : [0, -9, 0]), st.jobI]
      U.acc = [...ACCENT.glow.map(v => v * 0.55), focusSel ? st.pay : 0.25]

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
      // the boundary of the app, a single hairline on the floor
      const [x0, z0, x1, z1] = scene.BOUND
      const y = 0.003
      seg([[x0, y, z0], [x1, y, z0]], [1, 1], dim)
      seg([[x1, y, z0], [x1, y, z1]], [1, 1], dim)
      seg([[x1, y, z1], [x0, y, z1]], [1, 1], dim)
      seg([[x0, y, z1], [x0, y, z0]], [1, 1], dim)
      // the street: every window's way to the server, the checkout's in the accent as far as its request has come
      for (const id of ['wprod', 'phone']) {
        const p = scene.routePath(id)
        if (p) path(p, dim)
      }
      path(focus, dim)
      path(focus, focusSel ? acc : lit, focus.len * st.walked)
      // the calls, lit once made; the slow one is the cause, in the accent
      for (const id of ['redis', 'tax', 'postgres', 'stripe'] as const) {
        const p = scene.CALLS[id]
        const k = st.seen[id] ?? 0
        if (!p) continue
        path(p, dim)
        if (k > 0)
          path(
            p,
            (id === 'tax' && focusSel ? acc : lit).map(v => v * k),
          )
      }
      seg([scene.JOB.pts[0]!, scene.JOB.pts[1]!], [1, 1], [0.08, 0.08, 0.088])
      const light = (p: Path, { at, intensity, col, length, dir = 1 }: Light) => {
        const a0 = dir >= 0 ? at - length : at
        const a1 = dir >= 0 ? at : at + length
        for (const [a, b] of stretch(p, a0, a1)) {
          const fa = dir >= 0 ? 1 - (at - a) / length : 1 - (a - at) / length
          const fb = dir >= 0 ? 1 - (at - b) / length : 1 - (b - at) / length
          seg([along(p, a), along(p, b)], [fa * fa * intensity, fb * fb * intensity], col)
        }
        for (const [a, b] of stretch(p, at - 0.05, at + 0.05)) seg([along(p, a), along(p, b)], [intensity, intensity], col, 2.5)
      }
      const headCol = focusSel ? ACCENT.glow.map(v => v * 0.9) : [0.5, 0.5, 0.52]
      if (st.head >= 0) light(focus, { at: st.head, intensity: st.headI, col: headCol, length: 0.7 })
      if (st.call)
        light(scene.CALLS[st.call.id]!, { at: st.call.s, intensity: st.call.I, col: st.call.id === 'tax' && focusSel ? headCol : [0.55, 0.55, 0.57], length: 0.45, dir: st.call.dir < 0 ? -1 : 1 })
      if (st.job >= 0) light(scene.JOB, { at: st.job, intensity: st.jobI, col: [0.42, 0.41, 0.4], length: 0.35 })
      segs.write(segsArr.subarray(0, Math.max(1, nSeg) * 12))
      const cu = camU(t)
      floor.set({ cam: cu })
      model.set({ cam: cu })
      cyls.set({ cam: cu })
    }

    return () => {
      loop.stop()
      io.disconnect()
      gpu.dispose()
    }
  }

  return () => {
    disposed = true
    for (const d of disposers) d()
  }
}
