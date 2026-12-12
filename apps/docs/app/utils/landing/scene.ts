// The shop as a whiteboard drawing made in frosted acrylic: browser windows on the left with a real page on their
// screens, the server in the middle with one drawer per route, Redis and Postgres beside it inside the app's boundary,
// Stripe and the tax API outside it. World units: y is up, fronts face +z, the camera stands front left.

export type Vec2 = [number, number]
export type Vec3 = [number, number, number]
export type Field = [key: string, value: string]
export type EventSpec = [method: string, path: string, status: number, fields: Field[], own: number]
export interface Path {
  pts: Vec3[]
  acc: number[]
  len: number
}
export interface Ray {
  o: Vec3
  d: Vec3
}

export interface Cell {
  box: number
  lo: Vec3
  hi: Vec3
  lamp: [Vec3, Vec3]
  kind: number
}
export interface Room {
  id: string
  label: string
  ev: EventSpec | null
  ms?: number
  at?: string
  focus?: boolean
  store?: boolean
  ext?: boolean
  stays?: 'dark'
  cells: Cell[]
  part: number
  off: boolean
  lo: Vec3
  hi: Vec3
}
interface BoxSpec {
  lo: Vec3
  hi: Vec3
  cells: string[]
  kind: number
  page?: number
  floors?: number
}
export interface Box extends Required<BoxSpec> {
  bays: number
  part: number
  dark: boolean
}
export interface Part {
  id: string
  name: string
  dir?: string
  dark?: boolean
  quiet?: boolean
  boxes: BoxSpec[]
}

// kinds: a glass box cut into lit cells, a screen (a thin pane whose front shows a page), a cylinder
export const KIND = { box: 0, screen: 2, cyl: 3 }
// screens: which page their front shows (scene.wgsl pageOf)
const PAGE = { checkout: 0, products: 1, phone: 2 }

interface Layout {
  wcheck: [Vec3, Vec3]
  wprod?: [Vec3, Vec3]
  phone?: [Vec3, Vec3]
  server: [Vec3, Vec3]
  drawer: number
  redis: [number, number, number, number]
  postgres: [number, number, number, number]
  tax: [Vec3, Vec3]
  stripe?: [Vec3, Vec3]
  bound: [number, number, number, number]
  street: number
  trunk: number
}
const GEO: Record<'wide' | 'narrow', Layout> = {
  wide: {
    wcheck: [
      [-6.2, 0, 1.2],
      [-4.0, 1.5, 1.28],
    ],
    wprod: [
      [-7.5, 0, -0.6],
      [-5.4, 1.4, -0.52],
    ],
    phone: [
      [-3.3, 0, 0.3],
      [-2.67, 1.24, 0.38],
    ],
    server: [
      [-1.0, 0, -0.55],
      [1.75, 2.72, 0.75],
    ],
    drawer: 0.68,
    redis: [4.15, 1.55, 0.45, 0.5],
    postgres: [3.35, -1.2, 0.62, 1.55],
    tax: [
      [5.95, 0, 0.75],
      [7.0, 0.8, 1.75],
    ],
    stripe: [
      [5.95, 0, -1.95],
      [7.0, 0.8, -0.95],
    ],
    bound: [-1.85, -2.4, 4.8, 2.6],
    street: 2.2,
    trunk: 5.45,
  },
  // the phone keeps one window, the server, the two stores and the tax API, packed toward the camera's axis
  narrow: {
    wcheck: [
      [-3.2, 0, 1.9],
      [-1.55, 1.15, 1.98],
    ],
    server: [
      [-0.95, 0, -0.55],
      [1.55, 2.4, 0.7],
    ],
    drawer: 0.6,
    redis: [2.45, 1.25, 0.34, 0.4],
    postgres: [2.9, -0.6, 0.45, 1.15],
    tax: [
      [3.95, 0, -0.15],
      [4.7, 0.6, 0.55],
    ],
    bound: [-1.4, -1.5, 3.55, 2.45],
    street: 2.4,
    trunk: 3.75,
  },
}
const LIFT = 0.003
const cylBox = ([x, z, r, h]: [number, number, number, number]): { lo: Vec3; hi: Vec3 } => ({
  lo: [x - r, 0, z - r],
  hi: [x + r, h, z + r],
})
const zmid = (b: [Vec3, Vec3]) => (b[0][2] + b[1][2]) / 2

export function measure(pts: Vec3[]): Path {
  const acc = [0]
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!
    const b = pts[i]!
    acc.push(acc[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))
  }
  return { pts, acc, len: acc[acc.length - 1]! }
}
export function along(path: Path, s: number): Vec3 {
  const { pts, acc } = path
  s = Math.max(0, Math.min(path.len, s))
  let i = 1
  while (i < acc.length - 1 && acc[i]! < s) i++
  const k = (s - acc[i - 1]!) / (acc[i]! - acc[i - 1]! || 1)
  const a = pts[i - 1]!
  const b = pts[i]!
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
export function stretch(path: Path, s0: number, s1: number): Vec2[] {
  s0 = Math.max(0, s0)
  s1 = Math.min(path.len, s1)
  if (s1 <= s0) return []
  const out: Vec2[] = []
  const cuts = [s0, ...path.acc.filter(a => a > s0 && a < s1), s1]
  for (let i = 1; i < cuts.length; i++) out.push([cuts[i - 1]!, cuts[i]!])
  return out
}

// ── the lamp in a cell, shared by the shader (scene.wgsl lampOf, wallE) and the floor bake. Keep the two in step.
function lampOf(lo: Vec3, hi: Vec3) {
  const s = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] as Vec3
  const ix = Math.min(0.24 * s[0], 0.45 * s[1])
  const iz = Math.min(0.24 * s[2], 0.45 * s[1])
  return {
    lo: [lo[0] + ix, hi[1] - 0.14 * s[1], lo[2] + iz] as Vec3,
    hi: [hi[0] - ix, hi[1] - 0.14 * s[1], hi[2] - iz] as Vec3,
    h: 0.42 * s[1],
  }
}
function wallE(q: Vec3, m: Vec3, lo: Vec3, hi: Vec3) {
  const L = lampOf(lo, hi)
  const P: Vec3 = [Math.max(L.lo[0], Math.min(L.hi[0], q[0])), L.lo[1], Math.max(L.lo[2], Math.min(L.hi[2], q[2]))]
  const lv: Vec3 = [P[0] - q[0], P[1] - q[1], P[2] - q[2]]
  const d2 = lv[0] ** 2 + lv[1] ** 2 + lv[2] ** 2
  const d = Math.sqrt(d2)
  const ld = lv.map(v => v / d) as Vec3
  const cosW = Math.max(0, m[0] * ld[0] + m[1] * ld[1] + m[2] * ld[2])
  const emit = 0.08 + 0.92 * Math.max(0, Math.min(1, ld[1]))
  return ((cosW * emit * L.h * L.h) / (d2 + L.h * L.h)) * 3.4 + 0.14
}
const GLASS_T = 0.34
const SCREEN_K = 0.5 // a screen's page, at the brightness of its white (scene.wgsl SCREEN_K)

// ── camera: a long lens, three-quarter view, a fixed focal length in CSS px so the model keeps its size and the poster
// lines up at any viewport width; the target projects onto the anchor (cx, cy).
export interface CameraOptions {
  width: number
  height: number
  cx: number
  cy: number
  f: number
  yaw: number
  pitch: number
  dist: number
  target: Vec3
}
export interface Camera {
  VP: Float32Array
  eye: Vec3
  project: (p: Vec3) => Vec3
  ray: (x: number, y: number) => Ray
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a)
  return [a[0] / l, a[1] / l, a[2] / l]
}
function mul(a: Float32Array, b: Float32Array) {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!
      o[c * 4 + r] = s
    }
  return o
}
export function camera({ width, height, cx, cy, f, yaw, pitch, dist, target }: CameraOptions): Camera {
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const eye: Vec3 = [
    target[0] - Math.sin(yaw) * cp * dist,
    target[1] + sp * dist,
    target[2] + Math.cos(yaw) * cp * dist,
  ]
  const fw = norm(sub(target, eye))
  const rt = norm(cross(fw, [0, 1, 0]))
  const up = cross(rt, fw)
  const view: Vec3[] = [rt, up, [-fw[0], -fw[1], -fw[2]]]
  const near = 1
  const far = 400
  const A = far / (near - far)
  const B = (near * far) / (near - far)
  const V = new Float32Array(16)
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) V[c * 4 + r] = view[r]![c]!
  for (let r = 0; r < 3; r++) V[12 + r] = -dot(view[r]!, eye)
  V[15] = 1
  const P = new Float32Array(16)
  P[0] = (2 * f) / width
  P[8] = -((2 * cx) / width - 1)
  P[5] = (2 * f) / height
  P[9] = -(1 - (2 * cy) / height)
  P[10] = A
  P[14] = B
  P[11] = -1
  const VP = mul(P, V)
  const m = (i: number) => VP[i]!
  const project = (p: Vec3): Vec3 => {
    const x = m(0) * p[0] + m(4) * p[1] + m(8) * p[2] + m(12)
    const y = m(1) * p[0] + m(5) * p[1] + m(9) * p[2] + m(13)
    const w = m(3) * p[0] + m(7) * p[1] + m(11) * p[2] + m(15)
    return [((x / w) * 0.5 + 0.5) * width, (0.5 - (y / w) * 0.5) * height, w]
  }
  const ray = (x: number, y: number): Ray => ({
    o: eye,
    d: norm([0, 1, 2].map(k => fw[k]! + (rt[k]! * (x - cx)) / f + (up[k]! * (cy - y)) / f) as Vec3),
  })
  return { VP, eye, project, ray }
}

export interface Emitter {
  room: number
  box: number
  quad: [Vec3, Vec3, Vec3, Vec3]
  n: Vec3
  L: number
}
export type Scene = ReturnType<typeof createScene>

/**
 * One instance of the shop's model. The hero and the close each build their own, since a layout rebuild mutates its
 * rooms and boxes in place.
 *
 * @param receiptsMs What the receipts task adds to a checkout: nothing the hero shows (it has no logger there), 176 ms
 * in the close.
 */
export function createScene(receiptsMs: number) {
  // The latest event each part wrote: method, path, status, fields, and the index of the field it set itself. The
  // stores and the third parties write no event of their own: what they did is a field of the checkout's event.
  const USER: Field = ['user', 'id=usr_c7ee plan=free']
  const CART: Field = ['cart', 'items=3 total=95']
  const REGION: Field = ['region', 'eu-west-1']
  const TAX: Field = ['tax', 'cache=miss lookupMs=1525']
  const PAY: Field = ['payment', 'stripe status=succeeded']
  const CHECKOUT_EV: EventSpec = ['POST', '/api/checkout', 200, [USER, CART, TAX, PAY, REGION], 2]
  const withOwn = (k: number): EventSpec => [CHECKOUT_EV[0], CHECKOUT_EV[1], CHECKOUT_EV[2], CHECKOUT_EV[3], k]
  const room = (r: Omit<Room, 'cells' | 'part' | 'off' | 'lo' | 'hi'>): Room => ({
    ...r,
    cells: [],
    part: 0,
    off: true,
    lo: [0, 0, 0],
    hi: [0, 0, 0],
  })
  const ROOMS: Room[] = [
    room({
      id: 'wcheck',
      label: '/checkout',
      ms: 71,
      at: '14:02:09.402',
      ev: ['GET', '/checkout', 200, [USER, ['page', 'route=/checkout'], CART, REGION], 1],
    }),
    room({
      id: 'wprod',
      label: '/products',
      ms: 62,
      at: '14:02:08.102',
      ev: ['GET', '/products', 200, [USER, ['page', 'route=/products fetches=1'], ['render', 'ssr=true'], REGION], 1],
    }),
    room({
      id: 'phone',
      label: '/products/12',
      ms: 48,
      at: '14:02:08.640',
      ev: [
        'GET',
        '/products/12',
        200,
        [
          ['user', 'anonymous'],
          ['page', 'route=/products/[id]'],
          ['product', 'id=12 stock=4'],
          ['region', 'us-east-1'],
        ],
        1,
      ],
    }),
    room({ id: 'checkout', label: 'POST /api/checkout', ms: 1900, focus: true, at: '14:02:11.338', ev: CHECKOUT_EV }),
    room({
      id: 'items',
      label: 'POST /api/cart/items',
      ms: 44,
      at: '14:02:09.188',
      ev: ['POST', '/api/cart/items', 200, [USER, ['item', 'id=12 qty=1'], CART, REGION], 1],
    }),
    room({
      id: 'products',
      label: 'GET /api/products',
      ms: 38,
      at: '14:02:08.527',
      ev: ['GET', '/api/products', 200, [USER, ['query', 'limit=24 hits=24'], ['db', 'rows=24 ms=6'], REGION], 1],
    }),
    room({
      id: 'orders',
      label: 'GET /api/orders/[id]',
      ms: 41,
      at: '14:02:07.914',
      ev: [
        'GET',
        '/api/orders/ord_8812',
        200,
        [USER, ['order', 'id=ord_8812 status=paid'], ['db', 'rows=1 ms=4'], REGION],
        1,
      ],
    }),
    room({ id: 'redis', label: 'redis', store: true, ev: withOwn(2) }),
    room({ id: 'postgres', label: 'postgres', store: true, ev: withOwn(1) }),
    room({ id: 'stripe', label: 'Stripe', ext: true, ev: withOwn(3) }),
    room({ id: 'tax', label: 'tax API', ext: true, ev: withOwn(2) }),
    room({ id: 'receipts', label: 'receipts:send', ms: receiptsMs, stays: 'dark', ev: null }),
  ]
  const RI: Record<string, number> = Object.fromEntries(ROOMS.map((r, i) => [r.id, i]))
  const roomOf = (id: string) => ROOMS[RI[id]!]!

  const PARTS: Part[] = [
    { id: 'wcheck', name: 'shop.dev/checkout', boxes: [] },
    { id: 'wprod', name: 'shop.dev/products', boxes: [], quiet: true },
    { id: 'phone', name: '', boxes: [], quiet: true },
    { id: 'server', name: 'server', boxes: [] },
    { id: 'job', dir: 'server/tasks/', name: 'receipts:send', dark: true, boxes: [] },
    { id: 'stripe', name: 'Stripe', boxes: [] },
    { id: 'tax', name: 'tax API', boxes: [] },
    { id: 'redis', name: 'Redis', boxes: [] },
    { id: 'postgres', name: 'Postgres', boxes: [] },
  ]
  const PI: Record<string, number> = Object.fromEntries(PARTS.map((p, i) => [p.id, i]))
  const partOf = (id: string) => PARTS[PI[id]!]!

  const s = {
    ROOMS,
    RI,
    PARTS,
    PI,
    roomOf,
    partOf,
    BOXES: [] as Box[],
    // boxes drawn as boxes; the cylinders follow them in BOXES
    NBOX: 0,
    DOOR: [0, 0, 0] as Vec3,
    BOUND: [0, 0, 0, 0] as [number, number, number, number],
    CALLS: {} as Partial<Record<'redis' | 'tax' | 'postgres' | 'stripe', Path>>,
    JOB: measure([
      [0, 0, 0],
      [0, 0, 0],
    ]),
    layoutName: '',
    STREET: 2.25,
    build,
    routePath,
    emitters,
    pick,
    cylMesh,
  }

  function build(narrow: boolean) {
    const g = GEO[narrow ? 'narrow' : 'wide']
    s.layoutName = narrow ? 'narrow' : 'wide'
    s.STREET = g.street
    const [slo, shi] = g.server
    const top = g.drawer * 4
    const opt = (b: [Vec3, Vec3] | undefined, spec: Omit<BoxSpec, 'lo' | 'hi'>): BoxSpec[] =>
      b ? [{ lo: b[0], hi: b[1], ...spec }] : []
    partOf('wcheck').boxes = [{ lo: g.wcheck[0], hi: g.wcheck[1], cells: ['wcheck'], kind: KIND.screen, page: PAGE.checkout },]
    partOf('wprod').boxes = opt(g.wprod, { cells: ['wprod'], kind: KIND.screen, page: PAGE.products })
    partOf('phone').boxes = opt(g.phone, { cells: ['phone'], kind: KIND.screen, page: PAGE.phone })
    partOf('server').boxes = [
      {
        lo: slo,
        hi: [shi[0], top, shi[2]],
        floors: 4,
        cells: ['checkout', 'items', 'products', 'orders'],
        kind: KIND.box,
      },
    ]
    partOf('job').boxes = [{ lo: [slo[0], top, slo[2]], hi: [shi[0], top + g.drawer, shi[2]], cells: ['receipts'], kind: KIND.box },]
    partOf('stripe').boxes = opt(g.stripe, { cells: ['stripe'], kind: KIND.box })
    partOf('tax').boxes = [{ lo: g.tax[0], hi: g.tax[1], cells: ['tax'], kind: KIND.box }]
    partOf('redis').boxes = [{ ...cylBox(g.redis), cells: ['redis'], kind: KIND.cyl }]
    partOf('postgres').boxes = [{ ...cylBox(g.postgres), floors: 3, cells: ['postgres', 'postgres', 'postgres'], kind: KIND.cyl },]
    s.BOXES.length = 0
    const all: Box[] = []
    PARTS.forEach((p, pi) =>
      p.boxes.forEach(b => all.push({ bays: 1, floors: 1, page: 0, ...b, part: pi, dark: !!p.dark })),
    )
    for (const b of all) if (b.kind !== KIND.cyl) s.BOXES.push(b)
    s.NBOX = s.BOXES.length
    for (const b of all) if (b.kind === KIND.cyl) s.BOXES.push(b)
    for (const r of ROOMS) r.cells = []
    s.BOXES.forEach((b, bi) =>
      b.cells.forEach((id, k) => {
        const r = roomOf(id)
        const fh = (b.hi[1] - b.lo[1]) / b.floors
        r.part = b.part
        const lo: Vec3 = [b.lo[0], b.lo[1] + k * fh, b.lo[2]]
        const hi: Vec3 = [b.hi[0], b.lo[1] + (k + 1) * fh, b.hi[2]]
        r.cells.push({ box: bi, lo, hi, lamp: [lo, hi], kind: b.kind })
      }),
    )
    // a part the layout leaves out has no cells and is off
    for (const r of ROOMS) {
      r.off = !r.cells.length
      if (!r.off) {
        r.lo = r.cells[0]!.lo
        r.hi = r.cells.at(-1)!.hi
      }
    }
    s.BOUND = g.bound
    s.DOOR = [slo[0] + 0.3 * (shi[0] - slo[0]), 0, shi[2] + 0.02]
    // the calls the checkout makes, out of the server's right side along the floor: the stores turn once toward the
    // front or the back, the third parties leave the boundary side by side and fan out to theirs
    const sx = shi[0] + 0.02
    const X = g.trunk
    const [rx, rz, rr] = g.redis
    const [px, pz, pr] = g.postgres
    const tz = zmid(g.tax)
    s.CALLS = {
      redis: measure([
        [sx, LIFT, 0.5],
        [rx, LIFT, 0.5],
        [rx, LIFT, rz - rr - 0.02],
      ]),
      tax: measure([
        [sx, LIFT, 0.15],
        [X, LIFT, 0.15],
        [X, LIFT, tz],
        [g.tax[0][0] - 0.02, LIFT, tz],
      ]),
      postgres: measure([
        [sx, LIFT, -0.42],
        [px, LIFT, -0.42],
        [px, LIFT, pz + pr + 0.02],
      ]),
    }
    if (g.stripe) {
      const stz = zmid(g.stripe)
      s.CALLS.stripe = measure([
        [sx, LIFT, -0.15],
        [X, LIFT, -0.15],
        [X, LIFT, stz],
        [g.stripe[0][0] - 0.02, LIFT, stz],
      ])
    }
    // the receipts job: queued by the checkout, it climbs the server's front right edge into the dark drawer
    s.JOB = measure([
      [shi[0] - 0.12, 0.62 * g.drawer, shi[2] + 0.004],
      [shi[0] - 0.12, top + 0.04, shi[2] + 0.004],
    ])
  }

  // The request's way in: from the window's foot out to the street, along it, and up to the server's door.
  function routePath(id: string): Path | null {
    const r = roomOf(id)
    if (r.off || r.stays || r.store || r.ext) return null
    const doorIn: Vec3[] = [
      [s.DOOR[0], LIFT, s.STREET],
      [s.DOOR[0], LIFT, s.DOOR[2]],
    ]
    const w = r.cells[0]!.kind === KIND.screen ? r : roomOf('wcheck')
    const x = (w.lo[0] + w.hi[0]) / 2
    return measure([[x, LIFT, w.hi[2] + 0.02], [x, LIFT, s.STREET], ...doorIn])
  }

  // The bake's emitters, one channel per lit room (the dark drawer is last and has none). A box cell emits through its
  // exterior side faces, a screen through its front, a cylinder through the sides of a square of the same area.
  function emitters(): Emitter[] {
    const out: Emitter[] = []
    ROOMS.forEach((r, ri) => {
      if (r.stays) return
      for (const c of r.cells) {
        const b = s.BOXES[c.box]!
        const faces: { n: Vec3; a: Vec2; b: Vec2 }[] = []
        if (c.kind === KIND.screen) faces.push({ n: [0, 0, 1], a: [c.lo[0], c.hi[2]], b: [c.hi[0], c.hi[2]] })
        else if (c.kind === KIND.cyl) {
          // a cylinder through the eight sides of the octagon inscribed in it, so no floor beside it is behind them all
          const cx = (c.lo[0] + c.hi[0]) / 2
          const cz = (c.lo[2] + c.hi[2]) / 2
          const R = (c.hi[0] - c.lo[0]) / 2
          for (let k = 0; k < 8; k++) {
            const a0 = ((k + 0.5) / 8) * Math.PI * 2
            const a1 = ((k + 1.5) / 8) * Math.PI * 2
            const am = (a0 + a1) / 2
            faces.push({
              n: [Math.cos(am), 0, Math.sin(am)],
              a: [cx + R * Math.cos(a1), cz + R * Math.sin(a1)],
              b: [cx + R * Math.cos(a0), cz + R * Math.sin(a0)],
            })
          }
        } else {
          faces.push(
            { n: [-1, 0, 0], a: [c.lo[0], c.lo[2]], b: [c.lo[0], c.hi[2]] },
            { n: [0, 0, 1], a: [c.lo[0], c.hi[2]], b: [c.hi[0], c.hi[2]] },
            { n: [0, 0, -1], a: [c.hi[0], c.lo[2]], b: [c.lo[0], c.lo[2]] },
          )
          if (c.hi[0] >= b.hi[0] - 1e-4) faces.push({ n: [1, 0, 0], a: [c.hi[0], c.hi[2]], b: [c.hi[0], c.lo[2]] })
        }
        for (const f of faces) {
          const NB = 3
          for (let k = 0; k < NB; k++) {
            const y0 = c.lo[1] + ((c.hi[1] - c.lo[1]) * k) / NB
            const y1 = c.lo[1] + ((c.hi[1] - c.lo[1]) * (k + 1)) / NB
            const ym = (y0 + y1) / 2
            const quad: Emitter['quad'] = [
              [f.a[0], y0, f.a[1]],
              [f.b[0], y0, f.b[1]],
              [f.b[0], y1, f.b[1]],
              [f.a[0], y1, f.a[1]],
            ]
            let L = 0
            if (c.kind === KIND.screen) L = SCREEN_K * 0.75
            else {
              for (const u of [0.1, 0.5, 0.9]) {
                const at: Vec3 = [f.a[0] + (f.b[0] - f.a[0]) * u, ym, f.a[1] + (f.b[1] - f.a[1]) * u]
                L += ((wallE(at, [-f.n[0], -f.n[1], -f.n[2]], ...c.lamp) + 0.25) * GLASS_T) / 3
              }
            }
            out.push({ room: ri, box: c.box, quad, n: f.n, L })
          }
        }
      }
    })
    return out
  }

  // the first cell a ray meets (a cylinder by its box: close enough to pick by)
  function pick(ray: Ray) {
    let best: { t: number; room: number } | null = null
    const inv = ray.d.map(v => 1 / v)
    for (const [ri, r] of ROOMS.entries()) {
      for (const c of r.cells) {
        let tn = -Infinity
        let tf = Infinity
        for (let k = 0; k < 3; k++) {
          const a = (c.lo[k]! - ray.o[k]!) * inv[k]!
          const b = (c.hi[k]! - ray.o[k]!) * inv[k]!
          tn = Math.max(tn, Math.min(a, b))
          tf = Math.min(tf, Math.max(a, b))
        }
        if (tf > Math.max(tn, 0) && (!best || tn < best.t)) best = { t: tn, room: ri }
      }
    }
    return best ? best.room : -1
  }

  // the cylinders as a mesh: side quads and a top cap; per vertex its position (w: its box) and normal
  function cylMesh(segments = 128) {
    const out: number[] = []
    s.BOXES.forEach((b, bi) => {
      if (b.kind !== KIND.cyl) return
      const cx = (b.lo[0] + b.hi[0]) / 2
      const cz = (b.lo[2] + b.hi[2]) / 2
      const r = (b.hi[0] - b.lo[0]) / 2
      const [, y0] = b.lo
      const [, y1] = b.hi
      const at = (i: number): Vec2 => {
        const a = (-i / segments) * Math.PI * 2
        return [Math.cos(a), Math.sin(a)]
      }
      const v = (c: number, sn: number, y: number, top = false) =>
        out.push(cx + r * c, y, cz + r * sn, bi, top ? 0 : c, top ? 1 : 0, top ? 0 : sn, 0)
      for (let i = 0; i < segments; i++) {
        const [c0, s0] = at(i)
        const [c1, s1] = at(i + 1)
        v(c0, s0, y0)
        v(c1, s1, y0)
        v(c1, s1, y1)
        v(c0, s0, y0)
        v(c1, s1, y1)
        v(c0, s0, y1)
        out.push(cx, y1, cz, bi, 0, 1, 0, 0)
        v(c0, s0, y1, true)
        v(c1, s1, y1, true)
      }
    })
    return new Float32Array(out)
  }

  return s
}
