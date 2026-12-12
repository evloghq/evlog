// The map's tree on the model, and the requests that run along it: hairlines one CSS pixel wide at any distance,
// depth-tested against the model and added on top of it.
struct Cam {
  vp: mat4x4f,
  eye: vec4f,
  px: vec4f,   // dpr, exposure, viewport width, height (device px)
}
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> segs: array<vec4f>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) side: f32,
  @location(1) half: f32,
  @location(2) col: vec3f,
}

@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VOut {
  let a = segs[i * 3u]; let b = segs[i * 3u + 1u]; let c = segs[i * 3u + 2u];
  let k = array<u32, 6>(0u, 1u, 2u, 0u, 2u, 3u)[v];
  let end = select(0.0, 1.0, k == 1u || k == 2u);
  let side = select(-1.0, 1.0, k >= 2u);
  let ca = cam.vp * vec4f(a.xyz, 1.0); let cb = cam.vp * vec4f(b.xyz, 1.0);
  let size = cam.px.zw;
  let sa = ca.xy / ca.w * size * 0.5; let sb = cb.xy / cb.w * size * 0.5;
  let dir = normalize(sb - sa + vec2f(1e-6, 0.0));
  let nrm = vec2f(-dir.y, dir.x);
  // the drawn width is the line's own plus one pixel of antialiasing on each side
  let half = c.w * cam.px.x * 0.5;
  let pad = half + 1.0;
  let base = mix(ca, cb, end);
  let off = (nrm * side * pad + dir * (end * 2.0 - 1.0) * 0.5) * 2.0 / size * base.w;
  var o: VOut;
  o.pos = vec4f(base.xy + off, base.z - 0.0001 * base.w, base.w);
  o.side = side * pad;
  o.half = half;
  o.col = c.rgb * mix(a.w, b.w, end);
  return o;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  let cover = clamp(in.half + 0.5 - abs(in.side), 0.0, 1.0);
  return vec4f(in.col * cover, 1.0);
}
