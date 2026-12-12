// Baked once at start over the floor's plan: how much light each cell's glass throws on the floor, per unit of its lamp's
// colour, and the floor's contact occlusion. The model never moves and a lamp only changes colour, so the floor is the sum
// of these channels times the lamps' colours (scene.wgsl). Each emitter is a band of a cell's outer face at the radiance
// its middle shows; its irradiance is exact for the band (Lambert's polygon formula), its shadow from four rays.
struct Bake { plan: vec4f, count: vec4f } // plan x0 z0 x1 z1; emitters, volumes
@group(0) @binding(0) var<uniform> bake: Bake;
@group(0) @binding(1) var<storage, read> ems: array<vec4f>;
@group(0) @binding(2) var<storage, read> vols: array<vec4f>;

struct Out { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f }

// where a ray enters and leaves volume k: a box, or (kind 3) the upright cylinder inscribed in it
fn span(ro: vec3f, rd: vec3f, k: u32) -> vec2f {
  let lo = vols[k * 2u].xyz; let hi = vols[k * 2u + 1u].xyz;
  let inv = 1.0 / rd;
  let a = (lo - ro) * inv; let b = (hi - ro) * inv;
  if (u32(vols[k * 2u].w) != 3u) {
    return vec2f(max(max(min(a.x, b.x), min(a.y, b.y)), min(a.z, b.z)), min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z)));
  }
  let c = (lo.xz + hi.xz) * 0.5; let r = (hi.x - lo.x) * 0.5;
  let o = ro.xz - c;
  let qa = dot(rd.xz, rd.xz); let qb = dot(o, rd.xz); let qc = dot(o, o) - r * r;
  var t0 = -1e9; var t1 = 1e9;
  if (qa > 1e-8) {
    let disc = qb * qb - qa * qc;
    if (disc < 0.0) { return vec2f(1e9, -1e9); }
    let sq = sqrt(disc);
    t0 = (-qb - sq) / qa; t1 = (-qb + sq) / qa;
  } else if (qc > 0.0) { return vec2f(1e9, -1e9); }
  return vec2f(max(t0, min(a.y, b.y)), min(t1, max(a.y, b.y)));
}
fn segHit(ro: vec3f, rd: vec3f, k: u32, tmax: f32) -> bool {
  let t = span(ro, rd, k);
  return t.y > max(t.x, 0.0) && t.x < tmax;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> Out {
  let xz = mix(bake.plan.xy, bake.plan.zw, uv);
  let x = vec3f(xz.x, 0.0, xz.y);
  let ne = u32(bake.count.x); let nv = u32(bake.count.y);
  var E = array<f32, 12>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  // inside a volume's footprint the floor is never seen
  var inside = false;
  for (var k = 0u; k < nv; k++) {
    let lo = vols[k * 2u].xyz; let hi = vols[k * 2u + 1u].xyz;
    if (u32(vols[k * 2u].w) == 3u) {
      if (length(xz - (lo.xz + hi.xz) * 0.5) < (hi.x - lo.x) * 0.5) { inside = true; }
    } else if (all(xz > lo.xz) && all(xz < hi.xz)) { inside = true; }
  }
  for (var i = 0u; i < ne; i++) {
    let m = ems[i * 5u + 4u];
    let room = u32(m.x); let own = u32(m.w);
    let n = vec3f(ems[i * 5u].w, ems[i * 5u + 1u].w, ems[i * 5u + 2u].w);
    let v0 = ems[i * 5u].xyz; let v1 = ems[i * 5u + 1u].xyz; let v2 = ems[i * 5u + 2u].xyz; let v3 = ems[i * 5u + 3u].xyz;
    if (dot(x - v0, n) <= 0.0) { continue; }
    let u0 = normalize(v0 - x); let u1 = normalize(v1 - x); let u2 = normalize(v2 - x); let u3 = normalize(v3 - x);
    var s = 0.0;
    s += acos(clamp(dot(u0, u1), -1.0, 1.0)) * normalize(cross(u0, u1)).y;
    s += acos(clamp(dot(u1, u2), -1.0, 1.0)) * normalize(cross(u1, u2)).y;
    s += acos(clamp(dot(u2, u3), -1.0, 1.0)) * normalize(cross(u2, u3)).y;
    s += acos(clamp(dot(u3, u0), -1.0, 1.0)) * normalize(cross(u3, u0)).y;
    // the pool keeps to the volume that throws it: a fall-off faster than the square law, so the floor between the
    // volumes and around the model goes back to the page's ground instead of a grey haze
    let mid = (v0 + v1 + v2 + v3) * 0.25;
    let e = abs(s) * 0.5 * m.y * exp(-length(mid.xz - xz) / 2.2);
    if (e < 1e-6) { continue; }
    // visibility, from four points on the band
    var vis = 0.0;
    for (var j = 0u; j < 4u; j++) {
      let fu = select(0.2, 0.8, (j & 1u) == 1u); let fv = select(0.25, 0.75, (j & 2u) == 2u);
      let p = mix(mix(v0, v1, fu), mix(v3, v2, fu), fv);
      let ro = x + vec3f(0.0, 0.002, 0.0);
      let d = p - ro; let L = length(d); let rd = d / L;
      var hit = false;
      for (var k = 0u; k < nv; k++) {
        if (k == own) { continue; }
        if (segHit(ro, rd, k, L)) { hit = true; break; }
      }
      vis += select(0.25, 0.0, hit);
    }
    E[room] += e * vis;
  }
  // contact occlusion: a short-range cosine hemisphere against the volumes, so only the floor next to them darkens
  var occ = 0.0;
  let R = 0.7;
  for (var i = 0u; i < 64u; i++) {
    let fi = f32(i) + 0.5;
    let r = sqrt(fi / 64.0); let a = fi * 2.39996323;
    let d = vec3f(r * cos(a), sqrt(1.0 - r * r), r * sin(a));
    var best = R;
    for (var k = 0u; k < nv; k++) {
      let t = span(x, d, k);
      if (t.y > max(t.x, 0.0)) { best = min(best, max(t.x, 0.0)); }
    }
    let k = 1.0 - best / R;
    occ += k * k;
  }
  var ao = 1.0 - occ / 64.0;
  if (inside) { ao = 0.0; }
  return Out(vec4f(E[0], E[1], E[2], E[3]), vec4f(E[4], E[5], E[6], E[7]), vec4f(E[8], E[9], E[10], ao));
}
