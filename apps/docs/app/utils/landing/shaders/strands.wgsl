// xy: focal point, z: horizontal pointer position, w: device pixel ratio.
@group(0) @binding(0) var<uniform> signal: vec4f;
const size = vec2f(264, 96);
const blue = vec3f(0.19, 0.45, 1.0);
const ice = vec3f(0.64, 0.87, 1.0);

struct Strand {
  @builtin(position) position: vec4f,
  @location(0) p: vec2f,
  @location(1) side: f32,
  @location(2) gather: f32,
  @location(3) @interpolate(flat) lane: f32,
}

// Two vertices per station. Only the middle strand continues beyond the lens.
@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Strand {
  let focus = signal.xy * size;
  let u = f32(v / 2u) / 32.0;
  let side = select(-1.0, 1.0, v % 2u == 1u);
  let lane = f32(i) - 9.0;
  let x = u * select(focus.x, size.x, lane == 0.0);
  let gather = smoothstep(0.0, focus.x * 0.9, focus.x - x);
  let axis = mix(focus.y, 48.0, smoothstep(0.0, 138.0, abs(x - focus.x)));
  let bow = sin(gather * 3.14159) * sin(lane * 0.45 + focus.y * 0.1);
  var p = vec2f(x, axis + lane * 5.0 * gather + 5.5 * bow + side * 1.8);
  if (i == 19u) {
    p = focus + vec2f(2.0 * u - 1.0, side) * 44.0;
  }
  let clip = p / size * vec2f(2, -2) + vec2f(-1, 1);
  return Strand(vec4f(clip, 0, 1), p, side * 1.8, gather, lane);
}

@fragment fn fs_main(s: Strand) -> @location(0) vec4f {
  let pulse = signal.z * size.x;
  let edge = min(s.p, size - s.p);
  let fade = smoothstep(0.0, 12.0, edge.y) * smoothstep(0.0, 52.0, edge.x);
  if (s.lane == 10.0) {
    let delta = s.p - signal.xy * size;
    let d2 = dot(delta, delta);
    let halo = blue * (0.5 * exp(-0.009 * d2) + 0.14 * exp(-0.002 * d2));
    let glow = (halo + ice * exp(-0.2 * d2)) * fade;
    return vec4f(glow, glow.b);
  }
  let seed = fract(s.lane * 0.618 + 0.37);
  let head = pulse - s.p.x - 48.0 * s.gather * seed;
  let weight = select(smoothstep(0.0, 0.52, s.gather), 1.0, s.lane == 0.0);
  let radius = mix(0.5, 0.17 + 0.14 * seed, s.gather);
  let aa = 0.56 / signal.w;
  let hair = 1.0 - smoothstep(radius - aa, radius + aa, abs(s.side));
  let grain = (fract(s.p.x / 6.0 + seed) - 0.5) * 6.0;
  let particle = 1.0 - smoothstep(0.16, 1.82, grain * grain + s.side * s.side);
  let trail = exp(-abs(head) * 0.085) * smoothstep(-1.0, 1.0, head);
  let spark = exp(-0.55 * (head * head + s.side * s.side));
  let light = blue * (0.19 + 0.46 * seed + trail) * hair + ice * (spark + 0.49 * particle * seed);
  return weight * fade * vec4f(light, light.b);
}
