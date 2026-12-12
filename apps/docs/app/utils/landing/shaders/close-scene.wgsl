// The close's copy of the hero's model (scene.wgsl), with two changes: the dark drawer has a lamp
// that switches on (cam.lit.x), and the drawers' routes are printed into the glass from an atlas instead of laid over it
// in HTML, so the poster carries them.
// The model: the floor and the acrylic boxes, all axis-aligned, drawn from one instanced call straight to the canvas.
// A box is a hollow shell of frosted acrylic cut into cells, one per entry point, each lit by its own lamp. The face shows
// two things mixed: the light reaching the inside of the wall, scattered through it, and the room behind it (its floor
// plate, its back wall, its lamp), seen through the frosting, sharper the closer it is to the wall. The floor is the
// page's own ground plus the light the glass throws on it (baked per cell, bake.wgsl) and nothing else.
struct Cam {
  vp: mat4x4f,
  eye: vec4f,     // xyz, time
  px: vec4f,      // dpr, -, room count, box count
  plan: vec4f,    // the bake's plan: x0 z0 x1 z1
  fade: vec4f,    // the floor light's window: centre x z, inner and outer radius
  view: vec4f,    // the target's size in device px
  sel: vec4f,     // the selected cell's footprint: x0 z0 x1 z1
  selc: vec4f,    // its pool on the floor: colour times amount, and the cell's floor height
  head: vec4f,    // the request's light on the street: xyz, intensity
  headc: vec4f,   // its colour
  job: vec4f,     // the receipts pulse: xyz, intensity
  foot: vec4f,    // every volume's footprint together: x0 z0 x1 z1
  acc: vec4f,     // the accent: colour, and how much the checkout window's Pay button shows it
  lit: vec4f,     // the task drawer's lamp (0 off, 1 on), a plate's em in world units, its inset from the drawer's left
}
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> boxes: array<vec4f>;
@group(0) @binding(2) var<storage, read> vols: array<vec4f>;
@group(0) @binding(3) var<storage, read> rooms: array<vec4f>;
@group(0) @binding(4) var bakeA: texture_2d<f32>;
@group(0) @binding(5) var bakeB: texture_2d<f32>;
@group(0) @binding(6) var bakeC: texture_2d<f32>;
@group(0) @binding(7) var samp: sampler;
@group(0) @binding(8) var<storage, read> mesh: array<vec4f>;
@group(0) @binding(9) var atlas: texture_2d<f32>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) @interpolate(flat) nrm: vec3f,
  @location(2) @interpolate(flat) id: u32,
}

@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VOut {
  let lo = boxes[i * 2u].xyz;
  let hi = boxes[i * 2u + 1u].xyz;
  let face = v / 6u;
  let k = array<u32, 6>(0u, 1u, 2u, 0u, 2u, 3u)[v % 6u];
  let uv = array<vec2f, 4>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0), vec2f(0.0, 1.0))[k];
  var n = vec3f(0.0); var ta = vec3f(0.0); var tb = vec3f(0.0);
  switch face {
    case 0u: { n = vec3f(1.0, 0.0, 0.0); ta = vec3f(0.0, 1.0, 0.0); tb = vec3f(0.0, 0.0, 1.0); }
    case 1u: { n = vec3f(-1.0, 0.0, 0.0); ta = vec3f(0.0, 0.0, 1.0); tb = vec3f(0.0, 1.0, 0.0); }
    case 2u: { n = vec3f(0.0, 1.0, 0.0); ta = vec3f(0.0, 0.0, 1.0); tb = vec3f(1.0, 0.0, 0.0); }
    case 3u: { n = vec3f(0.0, -1.0, 0.0); ta = vec3f(1.0, 0.0, 0.0); tb = vec3f(0.0, 0.0, 1.0); }
    case 4u: { n = vec3f(0.0, 0.0, 1.0); ta = vec3f(1.0, 0.0, 0.0); tb = vec3f(0.0, 1.0, 0.0); }
    default: { n = vec3f(0.0, 0.0, -1.0); ta = vec3f(0.0, 1.0, 0.0); tb = vec3f(1.0, 0.0, 0.0); }
  }
  let unit = 0.5 + n * 0.5 + (uv.x - 0.5) * ta + (uv.y - 0.5) * tb;
  let p = lo + (hi - lo) * unit;
  var o: VOut;
  o.pos = cam.vp * vec4f(p, 1.0);
  o.world = p;
  o.nrm = n;
  o.id = i;
  return o;
}

// the cylinders: a mesh of side quads and a top cap, with smooth normals
struct MOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) nrm: vec3f,
  @location(2) @interpolate(flat) id: u32,
}
@vertex fn vs_mesh(@builtin(vertex_index) v: u32) -> MOut {
  let a = mesh[v * 2u]; let b = mesh[v * 2u + 1u];
  var o: MOut;
  o.pos = cam.vp * vec4f(a.xyz, 1.0);
  o.world = a.xyz;
  o.nrm = b.xyz;
  o.id = u32(a.w);
  return o;
}

const PI = 3.14159265;
const SCREEN_K = 0.5;       // a screen's white (scene.ts SCREEN_K)
const GLASS_T = 0.34;       // the frosted wall's diffuse transmission (scene.ts GLASS_T)
const GROUND = vec3f(0.0024282, 0.0024282, 0.0030353); // #08080A, linear
const FLOOR_K = 0.12;       // the floor's albedo over pi: a dark matte ground
const SHEET = 0.022;        // the acrylic's thickness
const INK = vec3f(0.0033, 0.0033, 0.0044); // #0B0B0E, linear: a plate's ink
const EM_PX = 48.0;         // the atlas's em and row, in its pixels (close.ts)
const ROW_PX = 64.0;

// the cell's lamp: a luminous panel under its ceiling (scene.ts lampOf); lo hi, and the fall-off height in w
struct Lamp { lo: vec3f, hi: vec3f, h: f32 }
fn lampOf(lo: vec3f, hi: vec3f) -> Lamp {
  let s = hi - lo;
  let ix = min(0.24 * s.x, 0.45 * s.y); let iz = min(0.24 * s.z, 0.45 * s.y);
  let y = hi.y - 0.14 * s.y;
  return Lamp(vec3f(lo.x + ix, y, lo.z + iz), vec3f(hi.x - ix, y, hi.z - iz), 0.42 * s.y);
}
// the light the lamp puts on a surface inside the cell at q, normal m (scene.ts wallE)
fn wallE(q: vec3f, m: vec3f, lo: vec3f, hi: vec3f) -> f32 {
  let L = lampOf(lo, hi);
  let P = vec3f(clamp(q.x, L.lo.x, L.hi.x), L.lo.y, clamp(q.z, L.lo.z, L.hi.z));
  let lv = P - q; let d2 = dot(lv, lv); let ld = lv * inverseSqrt(d2);
  let cosW = max(dot(m, ld), 0.0);
  let emit = 0.08 + 0.92 * clamp(ld.y, 0.0, 1.0);
  return cosW * emit * L.h * L.h / (d2 + L.h * L.h) * 3.4 + 0.14;
}

struct Cell { room: u32, lo: vec3f, hi: vec3f, bay: f32, fl: f32, llo: vec3f, lhi: vec3f }
fn cellOf(v: u32, q: vec3f) -> Cell {
  let lo = vols[v * 5u].xyz; let hi = vols[v * 5u + 1u].xyz;
  let nb = vols[v * 5u].w; let nf = vols[v * 5u + 1u].w;
  let bw = (hi.x - lo.x) / nb; let fh = (hi.y - lo.y) / nf;
  let b = clamp(floor((q.x - lo.x) / bw), 0.0, nb - 1.0);
  let f = clamp(floor((q.y - lo.y) / fh), 0.0, nf - 1.0);
  var c: Cell;
  c.room = u32(vols[v * 5u + 2u].x + f * nb + b);
  c.lo = vec3f(lo.x + b * bw, lo.y + f * fh, lo.z);
  c.hi = vec3f(lo.x + (b + 1.0) * bw, lo.y + (f + 1.0) * fh, hi.z);
  c.bay = b; c.fl = f;
  // a box can share its lamp with others (the portal); otherwise the cell is the lamp's room
  let own = vols[v * 5u + 3u].w > 0.5;
  c.llo = select(c.lo, vols[v * 5u + 3u].xyz, own);
  c.lhi = select(c.hi, vols[v * 5u + 4u].xyz, own);
  return c;
}

// Light from every lit cell of the other parts arriving at p: each cell as a glowing box seen from p.
fn outside(p: vec3f, n: vec3f, part: f32) -> vec3f {
  var sum = vec3f(0.0);
  let nv = u32(cam.px.w);
  for (var v = 0u; v < nv; v++) {
    if (vols[v * 5u + 2u].z == part) { continue; }
    let lo = vols[v * 5u].xyz; let hi = vols[v * 5u + 1u].xyz;
    let nb = u32(vols[v * 5u].w); let nf = u32(vols[v * 5u + 1u].w);
    let base = u32(vols[v * 5u + 2u].x);
    let bw = (hi.x - lo.x) / f32(nb); let fh = (hi.y - lo.y) / f32(nf);
    for (var f = 0u; f < nf; f++) {
      for (var b = 0u; b < nb; b++) {
        let col = rooms[(base + f * nb + b) * 2u].rgb;
        let c = vec3f(lo.x + (f32(b) + 0.5) * bw, lo.y + (f32(f) + 0.5) * fh, (lo.z + hi.z) * 0.5);
        let d = c - p; let d2 = dot(d, d); let dir = d * inverseSqrt(d2);
        let A = (bw + (hi.z - lo.z)) * fh * 0.6;
        // n = 0: light arriving from every side (inside a box), as if through a sphere
        let cs = select(max(dot(n, dir), 0.0), 0.5, all(n == vec3f(0.0)));
        sum += col * cs * A / (PI * d2 + A) * 0.55;
      }
    }
  }
  return sum;
}

// how far a point on a cell's inside surface is from the nearest inside edge: the second-smallest of its distances to
// the six faces (the smallest is the face it lies on)
fn corner(h: vec3f, lo: vec3f, hi: vec3f) -> f32 {
  let d = vec3f(min(h.x - lo.x, hi.x - h.x), min(h.y - lo.y, hi.y - h.y), min(h.z - lo.z, hi.z - h.z));
  let mn = min(d.x, min(d.y, d.z)); let mx = max(d.x, max(d.y, d.z));
  return d.x + d.y + d.z - mn - mx;
}

// The cell behind the wall, seen through the frosting from q along rd: x the radiance of the surface the ray meets
// (per unit of lamp colour, corners softened by the blur), y how far behind the wall it is, z the lamp's blurred bar.
fn through(q: vec3f, rd: vec3f, lo: vec3f, hi: vec3f, llo: vec3f, lhi: vec3f) -> vec3f {
  let inv = 1.0 / rd;
  let tA = (select(lo, hi, rd > vec3f(0.0)) - q) * inv;
  let t1 = max(min(tA.x, min(tA.y, tA.z)), 0.0);
  let hx = q + rd * tA.x; let hy = q + rd * tA.y; let hz = q + rd * tA.z;
  let Lx = wallE(hx, vec3f(-sign(rd.x), 0.0, 0.0), llo, lhi);
  let Ly = wallE(hy, vec3f(0.0, -sign(rd.y), 0.0), llo, lhi) * select(0.8, 1.3, rd.y < 0.0);
  let Lz = wallE(hz, vec3f(0.0, 0.0, -sign(rd.z)), llo, lhi);
  let sig = 0.03 + 0.3 * t1;
  let wx = exp(-(tA.x - t1) / sig); let wy = exp(-(tA.y - t1) / sig); let wz = exp(-(tA.z - t1) / sig);
  var L = (Lx * wx + Ly * wy + Lz * wz) / (wx + wy + wz);
  // the room's inside corners, where its walls, floor and ceiling meet, hold less light
  let h = q + rd * t1;
  L *= 0.5 + 0.5 * smoothstep(0.0, 0.08 + sig, corner(h, lo, hi));
  // the lamp's panel, seen from above through the roof: its rectangle, blurred by its distance to the wall
  let lp = lampOf(llo, lhi);
  let tl = (lp.lo.y - q.y) / rd.y;
  let hp = q + rd * tl;
  let sl = 0.06 + 0.3 * max(tl, 0.0);
  let dx = max(lp.lo.x - hp.x, hp.x - lp.hi.x); let dz = max(lp.lo.z - hp.z, hp.z - lp.hi.z);
  let cov = (1.0 - smoothstep(-sl, sl, dx)) * (1.0 - smoothstep(-sl, sl, dz));
  let glow = select(0.0, cov, tl > 0.0 && tl < t1 + 0.02);
  return vec3f(L, t1, glow);
}

// how far p is from the nearest outer edge of its face on the box lo hi
fn edgeDist(p: vec3f, n: vec3f, lo: vec3f, hi: vec3f) -> f32 {
  if (abs(n.x) > 0.5) { return min(min(p.z - lo.z, hi.z - p.z), min(hi.y - p.y, p.y - lo.y)); }
  if (abs(n.z) > 0.5) { return min(min(p.x - lo.x, hi.x - p.x), min(hi.y - p.y, p.y - lo.y)); }
  return min(min(p.x - lo.x, hi.x - p.x), min(p.z - lo.z, hi.z - p.z));
}

// A page on a screen, in world units from its top left corner (X right, Y down): its tone (1 is the page's white,
// lower is ink) and where the accent shows. Rounded rectangles, antialiased over a pixel.
fn rbox(q: vec2f, lo: vec2f, hi: vec2f, r: f32) -> f32 {
  let c = (lo + hi) * 0.5; let h = (hi - lo) * 0.5 - vec2f(r);
  let d = abs(q - c) - h;
  return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - r;
}
struct Ink { t: f32, a: f32 }
fn put(k: ptr<function, Ink>, q: vec2f, lo: vec2f, hi: vec2f, r: f32, tone: f32, px: f32) {
  let cov = 1.0 - smoothstep(-0.5 * px, 0.5 * px, rbox(q, lo, hi, r));
  (*k).t = mix((*k).t, tone, cov);
}
fn pageOf(page: u32, q: vec2f, w: f32, h: f32, px: f32) -> Ink {
  var k = Ink(1.0, 0.0);
  if (page == 2u) {
    // a phone on a product page: the status bar, the photo, title, price, the add-to-cart button
    put(&k, q, vec2f(0.0), vec2f(w, 0.085), 0.0, 0.45, px);
    put(&k, q, vec2f(w * 0.5 - 0.07, 0.034), vec2f(w * 0.5 + 0.07, 0.052), 0.009, 0.2, px);
    put(&k, q, vec2f(0.06, 0.14), vec2f(w - 0.06, 0.56), 0.02, 0.6, px);
    put(&k, q, vec2f(0.06, 0.63), vec2f(0.44, 0.67), 0.01, 0.32, px);
    put(&k, q, vec2f(0.06, 0.71), vec2f(0.34, 0.735), 0.01, 0.62, px);
    put(&k, q, vec2f(0.06, 0.79), vec2f(0.22, 0.83), 0.01, 0.32, px);
    put(&k, q, vec2f(0.06, h - 0.2), vec2f(w - 0.06, h - 0.1), 0.025, 0.3, px);
    return k;
  }
  // a browser window: its tab bar with the three buttons and the address field
  put(&k, q, vec2f(0.0), vec2f(w, 0.16), 0.0, 0.42, px);
  for (var i = 0u; i < 3u; i++) {
    let c = vec2f(0.1 + 0.07 * f32(i), 0.08);
    put(&k, q, c - vec2f(0.022), c + vec2f(0.022), 0.022, 0.2, px);
  }
  put(&k, q, vec2f(0.4, 0.045), vec2f(w * 0.64, 0.115), 0.035, 0.8, px);
  // the shop's header: the logo, two links
  put(&k, q, vec2f(0.12, 0.25), vec2f(0.34, 0.29), 0.01, 0.32, px);
  put(&k, q, vec2f(w - 0.64, 0.257), vec2f(w - 0.46, 0.283), 0.01, 0.6, px);
  put(&k, q, vec2f(w - 0.38, 0.257), vec2f(w - 0.14, 0.283), 0.01, 0.6, px);
  if (page == 1u) {
    // the catalogue: a title and a grid of six products
    put(&k, q, vec2f(0.12, 0.37), vec2f(0.6, 0.42), 0.01, 0.3, px);
    let cw = (w - 0.44) / 3.0;
    for (var j = 0u; j < 2u; j++) {
      for (var i = 0u; i < 3u; i++) {
        let x0 = 0.12 + f32(i) * (cw + 0.1); let y0 = 0.5 + f32(j) * 0.45;
        put(&k, q, vec2f(x0, y0), vec2f(x0 + cw, y0 + 0.27), 0.02, 0.6, px);
        put(&k, q, vec2f(x0, y0 + 0.31), vec2f(x0 + cw * 0.72, y0 + 0.34), 0.01, 0.38, px);
      }
    }
    return k;
  }
  // the checkout: the cart's three lines, and the summary with the Pay button
  put(&k, q, vec2f(0.12, 0.37), vec2f(0.6, 0.43), 0.01, 0.3, px);
  for (var i = 0u; i < 3u; i++) {
    let y0 = 0.54 + f32(i) * 0.27;
    put(&k, q, vec2f(0.12, y0), vec2f(0.31, y0 + 0.19), 0.02, 0.6, px);
    put(&k, q, vec2f(0.39, y0 + 0.03), vec2f(0.9, y0 + 0.07), 0.01, 0.35, px);
    put(&k, q, vec2f(0.39, y0 + 0.11), vec2f(0.7, y0 + 0.135), 0.01, 0.62, px);
    put(&k, q, vec2f(1.0, y0 + 0.03), vec2f(1.18, y0 + 0.07), 0.01, 0.35, px);
  }
  put(&k, q, vec2f(1.36, 0.37), vec2f(w - 0.12, h - 0.12), 0.03, 0.86, px);
  for (var i = 0u; i < 3u; i++) {
    let y0 = 0.48 + f32(i) * 0.1;
    put(&k, q, vec2f(1.46, y0), vec2f(1.72, y0 + 0.03), 0.01, 0.58, px);
    put(&k, q, vec2f(w - 0.42, y0), vec2f(w - 0.22, y0 + 0.03), 0.01, 0.58, px);
  }
  put(&k, q, vec2f(1.46, 0.86), vec2f(1.66, 0.9), 0.01, 0.32, px);
  put(&k, q, vec2f(w - 0.46, 0.86), vec2f(w - 0.22, 0.9), 0.01, 0.32, px);
  let lo = vec2f(1.46, h - 0.36); let hi = vec2f(w - 0.22, h - 0.22);
  let pay = 1.0 - smoothstep(-0.5 * px, 0.5 * px, rbox(q, lo, hi, 0.03));
  k.t = mix(k.t, 0.3, pay);
  k.a = pay;
  return k;
}

// a drawer's route on its front, from the atlas row rooms[2 * room + 1].x - 1: its coverage at p, four taps across the
// pixel's footprint so the glyphs stay whole at any size
fn plate(p: vec3f, cell: Cell, px: f32) -> f32 {
  let row = rooms[cell.room * 2u + 1u].x;
  if (row < 0.5) { return 0.0; }
  let em = cam.lit.y;
  let mid = (row - 0.5) * ROW_PX;
  let a = vec2f((p.x - cell.lo.x - cam.lit.z) / em * EM_PX, mid + ((cell.lo.y + cell.hi.y) * 0.5 - p.y) / em * EM_PX);
  let size = vec2f(textureDimensions(atlas));
  if (a.x < 0.0 || a.x > size.x || abs(a.y - mid) > ROW_PX * 0.5) { return 0.0; }
  let f = px / em * EM_PX * 0.25;
  var cov = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let o = vec2f(select(-f, f, (i & 1u) == 1u), select(-f, f, (i & 2u) == 2u));
    cov += textureSampleLevel(atlas, samp, (a + o) / size, 0.0).a;
  }
  return cov * 0.25;
}

fn glass(p: vec3f, n: vec3f, v: u32, view: vec3f, px: f32) -> vec3f {
  let lo = vols[v * 5u].xyz; let hi = vols[v * 5u + 1u].xyz;
  let nb = vols[v * 5u].w; let nf = vols[v * 5u + 1u].w;
  let task = vols[v * 5u + 2u].y > 0.5;
  // the task drawer: clear dark glass while its lamp is off, lit glass once it is on, the two mixed while it warms
  let dk = select(0.0, 1.0 - cam.lit.x, task);
  let part = vols[v * 5u + 2u].z;
  let kind = u32(vols[v * 5u + 2u].w);
  let q = p - n * SHEET;
  let cell = cellOf(v, q);
  let col = rooms[cell.room * 2u].rgb;
  let cosv = max(dot(-view, n), 0.0);
  let fr = 0.04 + 0.96 * pow(1.0 - cosv, 5.0);
  // the line of sight crosses the frosted sheet over 1/cos of its thickness: at a grazing view more light is scattered
  // toward the eye and less of the room shows through
  let path = min(1.0 / max(cosv, 0.05), 4.0);
  let e = edgeDist(p, n, lo, hi);
  // the sheet carries scattered light to its edges, where two sheets meet: a soft lift, and the cut edge itself
  let pipe = exp(-e / 0.07);
  let edge = 1.0 - smoothstep(SHEET, SHEET + px, e);
  let ext = outside(p, n, part);
  var c = vec3f(0.0);

  if (kind == 2u) {
    // a screen behind a pane of clear acrylic: its page on the front, the pane's cut edges catching its light
    if (n.z > 0.5) {
      // the page is laid out for a window 2.2 wide (a phone 0.63), and scaled to this one
      let pg = u32(vols[v * 5u + 4u].w);
      let s = select(2.2, 0.63, pg == 2u) / (hi.x - lo.x);
      let ink = pageOf(pg, vec2f(p.x - lo.x, hi.y - p.y) * s, (hi.x - lo.x) * s, (hi.y - lo.y) * s, px * s);
      c = mix(col * ink.t, cam.acc.rgb * 1.4, ink.a * cam.acc.w) * SCREEN_K * GLASS_T * 2.2;
      // the bezel: a dark band the page sits in, its outer edge lit
      let bz = 1.0 - smoothstep(0.03, 0.03 + px, e);
      c = mix(c, col * 0.05 * GLASS_T, bz) + col * edge * 0.5 * GLASS_T;
    } else {
      c = col * (0.18 + 0.5 * pipe + 0.9 * edge) * GLASS_T;
    }
    c += ext * 0.03;
  } else {
  var cd = vec3f(0.0);
  if (dk > 0.001) {
    // no lamp: the box is clear dark glass. Only the neighbours' light reaches it, scattered faintly in its faces and
    // gathered at its edges, the edges facing the light brightest.
    // the light that comes in through one face leaves through all of them, so every edge carries a little of it
    let mid = outside((lo + hi) * 0.5, vec3f(0.0), part);
    cd = ext * (0.006 * path + 0.08 * pipe + 1.0 * edge) + mid * (0.008 + 0.03 * pipe + 0.1 * edge);
    // the floor inside, lit by what comes through the walls
    let tf = -q.y / min(view.y, -1e-3);
    let h = q + view * tf;
    cd += GROUND * 0.85 + floorIn(h.xz) * FLOOR_K * 0.12;
  }
  if (dk < 0.999) {
    // the cell's light: scattered through the wall, and the room behind it as far as the frosting lets it through
    let th = through(q, view, cell.lo, cell.hi, cell.llo, cell.lhi);
    let clear = 0.5 * exp(-th.y / 0.7) / path;
    var k = mix(wallE(q, -n, cell.llo, cell.lhi), th.x, clear) * (0.85 + 0.15 * path);
    // the roof: the lamp hangs under it, so the sheet glows from the light the room bounces up, brightest over the lamp
    if (n.y > 0.5) { k = 0.62 + 0.3 * th.z + 0.1 * path; }
    // a plate or partition meeting the wall shades it from the lamps on both sides: a soft dark band, and in its middle
    // the plate's polished edge, a hairline of light
    var seam = 1e3;
    if (abs(n.y) < 0.5 && nf > 1.0) {
      if (cell.fl > 0.5) { seam = min(seam, p.y - cell.lo.y); }
      if (cell.fl < nf - 1.5) { seam = min(seam, cell.hi.y - p.y); }
    }
    if (abs(n.x) < 0.5 && nb > 1.0) {
      if (cell.bay > 0.5) { seam = min(seam, p.x - cell.lo.x); }
      if (cell.bay < nb - 1.5) { seam = min(seam, cell.hi.x - p.x); }
    }
    k *= 1.0 - 0.6 * exp(-0.5 * seam * seam / (0.05 * 0.05));
    k += 0.35 * (1.0 - smoothstep(0.5 * px, 1.5 * px, seam));
    k += 0.22 * pipe + 0.55 * edge;
    c = col * k * GLASS_T;
    // a little of each neighbour's light, through the plate or partition between them
    if (nf > 1.0) {
      if (cell.fl > 0.5) { c += rooms[(cell.room - u32(nb)) * 2u].rgb * 0.16 * exp(-(q.y - cell.lo.y) / 0.12) * GLASS_T; }
      if (cell.fl < nf - 1.5) { c += rooms[(cell.room + u32(nb)) * 2u].rgb * 0.16 * exp(-(cell.hi.y - q.y) / 0.12) * GLASS_T; }
    }
    if (nb > 1.0) {
      if (cell.bay > 0.5) { c += rooms[(cell.room - 1u) * 2u].rgb * 0.16 * exp(-(q.x - cell.lo.x) / 0.12) * GLASS_T; }
      if (cell.bay < nb - 1.5) { c += rooms[(cell.room + 1u) * 2u].rgb * 0.16 * exp(-(cell.hi.x - q.x) / 0.12) * GLASS_T; }
    }
    c += ext * 0.04 + ext * edge * 0.1;
    // the route printed on a drawer's front; the task's ink comes up with its lamp
    if (n.z > 0.5) { c = mix(c, INK, plate(p, cell, px) * select(1.0, cam.lit.x, task)); }
  }
  c = mix(c, cd, dk);
  }
  // a drawer's pull: a short recessed slot on its front, right of its label, its lower lip catching the light
  if (vols[v * 5u + 3u].y > 0.5 && n.z > 0.5) {
    let ym = (cell.lo.y + cell.hi.y) * 0.5;
    let d = rbox(vec2f(p.x, p.y), vec2f(hi.x - 0.36, ym - 0.03), vec2f(hi.x - 0.14, ym + 0.03), 0.03);
    let slot = 1.0 - smoothstep(-0.5 * px, 0.5 * px, d);
    let lip = (1.0 - smoothstep(0.0, 1.2 * px, abs(d + 0.6 * px))) * smoothstep(ym + 0.01, ym - 0.03, p.y);
    let lc = mix(col * GLASS_T, outside(p, n, part) + vec3f(0.02), dk);
    c = mix(c, c * 0.18, slot) + lc * lip * mix(0.5, 2.5, dk);
  }
  c *= 1.0 - fr;
  // the night sky in the glass at grazing angles, and the other parts' light where it reflects
  c += vec3f(0.004, 0.004, 0.005) * fr + ext * fr * 0.35;
  // the foot: the shell's bottom edge sits in a fine dark joint on the floor
  let foot = 1.0 - smoothstep(0.012, 0.012 + px, p.y);
  c = mix(c, GROUND * 0.4, foot);
  return c;
}

// What a face of box v shows at h, roughly: its cell's light through the wall, for the floor's reflection
fn faceGlow(v: u32, h: vec3f, n: vec3f) -> vec3f {
  if (vols[v * 5u + 2u].y > 0.5 && cam.lit.x < 0.001) { return vec3f(0.0); }
  let q = h - n * SHEET;
  let cell = cellOf(v, q);
  let col = rooms[cell.room * 2u].rgb;
  if (u32(vols[v * 5u + 2u].w) == 2u) { return col * SCREEN_K * GLASS_T * select(0.08, 1.6, n.z > 0.5); }
  // the partitions between bays shade the wall, so the cells stay apart in the reflection too
  var seam = 1e3;
  if (abs(n.x) < 0.5 && vols[v * 5u].w > 1.0) { seam = min(h.x - cell.lo.x, cell.hi.x - h.x); }
  return col * wallE(q, -n, cell.llo, cell.lhi) * GLASS_T * (1.0 - 0.7 * exp(-0.5 * seam * seam / (0.04 * 0.04)));
}

// The floor is a dark satin: it mirrors the volumes faintly, blurred, and only close to their feet. The reflection is
// gone by a height of 0.3, which the ray reaches within a length of 1, so only floor that close to a box, on the side
// the ray leaves from, is traced.
fn mirror(p: vec3f, view: vec3f) -> vec3f {
  let rd = vec3f(view.x, -view.y, view.z);
  let inv = 1.0 / rd;
  let nv = u32(cam.px.w);
  let reach = rd.xz * (0.3 / max(rd.y, 0.1));
  if (any(p.xz < cam.foot.xy - max(reach, vec2f(0.0))) || any(p.xz > cam.foot.zw - min(reach, vec2f(0.0)))) { return vec3f(0.0); }
  var best = 1.0; var bv = 0u; var bh = vec3f(0.0); var bn = vec3f(0.0); var cover = 0.0;
  for (var v = 0u; v < nv; v++) {
    if (u32(vols[v * 5u + 2u].w) == 3u) { continue; }
    let lo = vols[v * 5u].xyz; let hi = vols[v * 5u + 1u].xyz;
    if (any(p.xz < lo.xz - max(reach, vec2f(0.0))) || any(p.xz > hi.xz - min(reach, vec2f(0.0)))) { continue; }
    let ta = (lo - p) * inv; let tb = (hi - p) * inv;
    let t0 = min(ta, tb); let t1 = max(ta, tb);
    let tn = max(max(t0.x, t0.y), t0.z); let tf = min(min(t1.x, t1.y), t1.z);
    if (tn < 0.0 || tn >= best) { continue; }
    // the blur widens with the distance the ray travels: a soft coverage over the box's silhouette
    let w = 0.008 + 0.15 * tn;
    let cv = smoothstep(-w, w, tf - tn);
    if (cv <= 0.0) { continue; }
    best = tn; bv = v; cover = cv;
    bh = clamp(p + rd * tn, lo, hi);
    bn = vec3f(0.0, 1.0, 0.0);
    if (tn == t0.x) { bn = vec3f(-sign(rd.x), 0.0, 0.0); } else if (tn == t0.z) { bn = vec3f(0.0, 0.0, -sign(rd.z)); }
  }
  if (cover <= 0.0) { return vec3f(0.0); }
  let cosv = max(-view.y, 0.0);
  return faceGlow(bv, bh, bn) * cover * exp(-bh.y / 0.09) * (0.14 + 1.0 * pow(1.0 - cosv, 5.0));
}

fn bakeAt(xz: vec2f) -> vec4f {
  let uv = (xz - cam.plan.xy) / (cam.plan.zw - cam.plan.xy);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let a = textureSampleLevel(bakeA, samp, uv, 0.0);
  let b = textureSampleLevel(bakeB, samp, uv, 0.0);
  let cc = textureSampleLevel(bakeC, samp, uv, 0.0);
  let E = rooms[0].rgb * a.x + rooms[2].rgb * a.y + rooms[4].rgb * a.z + rooms[6].rgb * a.w
        + rooms[8].rgb * b.x + rooms[10].rgb * b.y + rooms[12].rgb * b.z + rooms[14].rgb * b.w
        + rooms[16].rgb * cc.x + rooms[18].rgb * cc.y + rooms[20].rgb * cc.z;
  return vec4f(E, cc.w);
}
fn floorIn(xz: vec2f) -> vec3f { return bakeAt(xz).xyz; }

// A shoulder for the brightest glass only: below it nothing changes, so the floor far from the model is #08080A to the bit.
fn shoulder(c: vec3f) -> vec3f {
  let start = 0.66;
  let peak = max(c.r, max(c.g, c.b));
  if (peak < start) { return c; }
  let d = 1.0 - start;
  let np = 1.0 - d * d / (peak + d - start);
  let g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(c * (np / peak), vec3f(np), g);
}
fn oetf(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
fn hash21(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }

// the shoulder, then a dither below one 8-bit step where light lifts the floor, never on the bare ground
fn finish(c0: vec3f, pos: vec2f) -> vec4f {
  let c = shoulder(max(c0, vec3f(0.0)));
  let lift = max(c.r - GROUND.r, max(c.g - GROUND.g, c.b - GROUND.b));
  let dn = (hash21(pos) - 0.5) / 255.0 * smoothstep(0.0, 0.002, abs(lift));
  return vec4f(oetf(c) + dn, 1.0);
}

// The floor and the glass are two pipelines over the same instances (hero.ts): the floor's reflection would otherwise
// weigh on every glass pixel too.
@fragment fn fs_floor(in: VOut) -> @location(0) vec4f {
  let p = in.world;
  let view = normalize(p - cam.eye.xyz);
  let fl = bakeAt(p.xz);
  // the floor light stays inside a window around the model, so the hero's edges are the page's ground exactly
  let r = length(p.xz - cam.fade.xy);
  let sv = in.pos.xy / cam.view.xy;
  let edge = smoothstep(0.0, 0.07, min(sv.x, 1.0 - sv.x)) * smoothstep(0.0, 0.07, min(sv.y, 1.0 - sv.y));
  let win = (1.0 - smoothstep(cam.fade.z, cam.fade.w, r)) * edge;
  var lit = fl.xyz * FLOOR_K + mirror(p, view);
  // the selected cell's pool: its accent light reaches further than the warm cells' and holds its colour
  let sc = (cam.sel.xy + cam.sel.zw) * 0.5; let sh = (cam.sel.zw - cam.sel.xy) * 0.5;
  let sd = length(max(abs(p.xz - sc) - sh, vec2f(0.0)));
  lit += cam.selc.rgb * (exp(-sd / 0.35) + 0.1 * exp(-sd / 1.2)) / (1.0 + 1.5 * cam.selc.w) * fl.w;
  // the request's light and the receipts pulse, each a small lamp on the ground
  let dh = p - cam.head.xyz; let dj = p - cam.job.xyz;
  lit += cam.headc.rgb * cam.head.w * 0.04 / (dot(dh, dh) + 0.04);
  lit += vec3f(0.5, 0.47, 0.44) * cam.job.w * 0.02 / (dot(dj, dj) + 0.03);
  return finish(GROUND * mix(0.2, 1.0, fl.w) + lit * win, in.pos.xy);
}

@fragment fn fs_glass(in: VOut) -> @location(0) vec4f {
  let b1 = boxes[in.id * 2u + 1u];
  let p = in.world;
  let px = length(fwidth(p));
  return finish(glass(p, in.nrm, u32(b1.w), normalize(p - cam.eye.xyz), px), in.pos.xy);
}

// A cylinder of the same frosted acrylic, cut into stacked segments like the drawing of a database: each segment lit by
// its own lamp, a plate between them, the lid glowing from below.
fn cyl(p: vec3f, n: vec3f, v: u32, view: vec3f, px: f32) -> vec3f {
  let lo = vols[v * 5u].xyz; let hi = vols[v * 5u + 1u].xyz;
  let nf = vols[v * 5u + 1u].w;
  let part = vols[v * 5u + 2u].z;
  let col = rooms[u32(vols[v * 5u + 2u].x) * 2u].rgb;
  let ctr = (lo.xz + hi.xz) * 0.5; let r = (hi.x - lo.x) * 0.5;
  let cosv = max(dot(-view, n), 0.0);
  let fr = 0.04 + 0.96 * pow(1.0 - cosv, 5.0);
  let path = min(1.0 / max(cosv, 0.05), 4.0);
  let q = p - n * SHEET;
  let fh = (hi.y - lo.y) / nf;
  let f = clamp(floor((q.y - lo.y) / fh), 0.0, nf - 1.0);
  let slo = vec3f(lo.x, lo.y + f * fh, lo.z); let shi = vec3f(hi.x, lo.y + (f + 1.0) * fh, hi.z);
  let ext = outside(p, n, part);
  var k = 0.0;
  if (n.y > 0.5) {
    let e = r - length(p.xz - ctr);
    let pipe = exp(-e / 0.07); let edge = 1.0 - smoothstep(SHEET, SHEET + px, e);
    // the lamp under the lid, a soft disc
    let lamp = 1.0 - smoothstep(0.1 * r, 0.9 * r, length(p.xz - ctr));
    k = 0.6 + 0.2 * lamp + 0.1 * path + 0.06 * pipe + 0.55 * edge;
  } else {
    // the segment's lamp is a disc on its axis, so the wall's light only changes with height and the view
    let ly = shi.y - 0.14 * (shi.y - slo.y); let lh = 0.42 * (shi.y - slo.y);
    let d = q.xz - ctr; let rl = 0.5 * r;
    let P = vec3f(ctr.x, ly, ctr.y) + vec3f(d.x, 0.0, d.y) * min(1.0, rl / max(length(d), 1e-4));
    let lv = P - q; let d2 = dot(lv, lv); let ld = lv * inverseSqrt(d2);
    let wall = max(dot(-n, ld), 0.0) * (0.08 + 0.92 * clamp(ld.y, 0.0, 1.0)) * lh * lh / (d2 + lh * lh) * 3.4 + 0.14;
    k = wall * (0.85 + 0.15 * path);
    var seam = 1e3;
    if (f > 0.5) { seam = min(seam, p.y - slo.y); }
    if (f < nf - 1.5) { seam = min(seam, shi.y - p.y); }
    k *= 1.0 - 0.6 * exp(-0.5 * seam * seam / (0.05 * 0.05));
    k += 0.35 * (1.0 - smoothstep(0.5 * px, 1.5 * px, seam));
    let e = hi.y - p.y;
    k += 0.22 * exp(-e / 0.07) + 0.55 * (1.0 - smoothstep(SHEET, SHEET + px, e));
  }
  var c = col * k * GLASS_T + ext * 0.04;
  c *= 1.0 - fr;
  c += vec3f(0.004, 0.004, 0.005) * fr + ext * fr * 0.35;
  let foot = 1.0 - smoothstep(0.012, 0.012 + px, p.y);
  return mix(c, GROUND * 0.4, foot);
}

@fragment fn fs_cyl(in: MOut) -> @location(0) vec4f {
  let p = in.world;
  let px = length(fwidth(p));
  return finish(cyl(p, normalize(in.nrm), in.id, normalize(p - cam.eye.xyz), px), in.pos.xy);
}
