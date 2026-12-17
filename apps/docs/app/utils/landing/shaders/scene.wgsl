// Source for rack-satin.webp. Render at 2000 × 1800, twice the coordinates of the projected model.

const aluminum = vec3f(0.93, 0.96, 1.0);
const blue = vec3f(0.095, 0.31, 1.0);
const ice = vec3f(0.39, 0.81, 1.0);
const ground = vec3f(8, 8, 10);

fn noise(p: vec2f) -> f32 {
  let q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.11369, 0.13787));
  let v = q + dot(q, q.yzx + 19.19);
  return fract((v.x + v.y) * v.z) - 0.5;
}

fn beam(d: f32) -> f32 {
  return exp(-d * d);
}

// Orthographic projection of two perpendicular faces joined by a quarter cylinder.
// The front rises 0.16 per pixel, the side falls 0.48. The labels use the same slope in CSS.
fn rise(x: f32) -> f32 {
  let r = 48.0;
  let u = x - r * 0.3660254;
  if (x < -0.5 * r) { return -0.48 * x; }
  if (x > 0.8660254 * r) { return 0.16 * x; }
  return 0.277128 * (1.3660254 * r - sqrt(r * r - u * u));
}

fn metal(x: f32, y: f32, halfHeight: f32, grain: f32) -> vec3f {
  let rim = x + 9.0;
  let reflection = 84.0 * beam(rim / 26.0) + 22.0 * beam((rim + 9.0) / 9.0);
  let softbox = 98.0 * beam((x + 76.0) / 129.0)
    + 22.0 * beam((x - 155.0 + y * 0.4) / 233.0);
  let top = y + halfHeight;
  let bottom = halfHeight - y;
  let bevel = 87.0 * beam((top - 1.5) / 1.25) + 14.0 * beam((bottom - 1.2) / 0.85);
  var l = 17.0 + softbox + reflection + 6.0 * grain;
  l *= (0.78 + 0.22 * smoothstep(0, 11, top)) * (0.48 + 0.52 * smoothstep(0, 7, bottom));
  l += bevel * (0.24 + softbox * 0.008 + reflection * 0.005);

  // Stagger the intake holes on the receding face, where the pitch is foreshortened.
  let cell = vec2f(x / 5.5, y / 7.0);
  let hole = fract(cell + vec2f(floor(cell.y) * 0.5, 0.0)) - 0.5;
  let vent = smoothstep(99, 102, -x) * smoothstep(15, 17, halfHeight - abs(y));
  let d = length(hole);
  l = mix(l, 6.0, vent * (1.0 - smoothstep(0.18, 0.33, d)));
  l += vent * beam((d - 0.34) * 16.0) * (14.0 + 40.0 * hole.y);
  return l * aluminum;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = uv * vec2f(1000, 900);
  let x = p.x - 370.0;
  let y = p.y - 466.0 + rise(x);
  let grain = noise(floor(p * 2.0));
  let key = beam((y + 35.0) / 320.0);
  let wash = beam((x - 40.0) / 450.0);

  // A 64 px pull along the side adds 64 × (0.48 + 0.16) px to the front's projected height.
  let offset = select(-118.0, 159.0, y > 0.0);
  let v = y - offset - round((y - offset) / 78.0) * 78.0;
  let plate = metal(x, v, 34, grain);
  let edge = smoothstep(33.5, 34.5, abs(v));
  var c = mix(plate, aluminum * (2.0 + 7.0 * beam((v - 35.0) / 1.5)), edge);
  let led = length(vec2f(x - 48.0, v));
  c *= 1.0 - 0.9 * beam(led / 3.5);
  c += aluminum * 172.0 * beam(led / 1.9);
  c *= (0.42 + 0.58 * key) * (0.42 + 0.58 * wash);
  c += blue * 53.0 * exp(-abs(abs(y - 20.5) - 95.5) / 22.0) * wash;

  let u = x + 64.0;
  let h = p.y - 496.72 + rise(u);
  if (h < 75.0 && y > -75.0) {
    let face = metal(u, h, 75, grain);
    let along = beam((u - 55.0) / 275.0);
    let lip = abs(h + 74.0);
    let spill = exp(-lip / 16.0) + 0.42 * exp(-abs(h - 74.0) / 10.0);
    c = (face + aluminum * 35.0) * (0.59 + 0.49 * along) + blue * (6.0 + 55.0 * spill) * (0.34 + along);
    if (h < -75.0) {
      let depth = (-75.0 - h) / max(1.0, y - h);
      c = (blue * (56.0 + 147.0 * along) + ice * (20.0 + 78.0 * beam(depth * 6.0)) + grain * 5.0) * (1.0 - 0.95 * depth);
    }
    let panel = abs(vec2f(u - 285.0, h)) - vec2f(212.0, 52.0);
    let bezel = length(max(panel, vec2f(0))) + min(max(panel.x, panel.y), 0.0) - 14.0;
    if (bezel < 8.0) {
      // The softbox reflects twice, at the cover glass and the recessed display beneath it.
      let edgeLight = beam((bezel + 1.6) / 2.5);
      let stripe = u + h * 0.57 - 154.0 + sign(h) * edgeLight * 8.0;
      let softbox = smoothstep(-130, -18, stripe) * (1.0 - smoothstep(-6, 5, stripe));
      let reflection = softbox * 6.0 + beam((stripe - 5.0) / 2.4) * 1.5 + beam((stripe - 275.0) / 60.0) * 3.0;
      let sky = beam((h + 70.0) / 42.0) * (0.4 + 0.6 * along);
      let backlight = smoothstep(4, 10, -bezel) * (0.75 + 0.25 * beam(h / 40.0));
      let glass = vec3f(2, 3, 6) + vec3f(5, 8, 15) * backlight + vec3f(6, 12, 20) * sky + grain
        + aluminum * reflection * (0.8 - h * 0.005) + ice * 9.0 * edgeLight;
      let glint = beam((stripe + 16.0) / 50.0) + 0.6 * beam((stripe - 232.0) / 23.0);
      c *= 1.0 - 0.89 * beam(bezel / 2.5);
      c = mix(c, glass, 1.0 - smoothstep(-1, 0, bezel));
      c += aluminum * (45.0 + 62.0 * glint + 0.6 * h) * beam((bezel - 2.2) / 0.74);
      c += mix(ice, aluminum, glint) * (29.0 + 104.0 * glint - 0.32 * h) * beam((bezel + 1.15) / 0.59);
      c += ice * (4.0 + 10.0 * glint) * beam((bezel + 7.0) / 0.65);
      c *= 1.0 - 0.58 * beam((bezel + 3.6) / 1.15);
    }
    let point = length(vec2f(u - 40.0, h));
    c *= smoothstep(3.5, 5.0, point);
    c += aluminum * (42.0 + h * 9.0) * beam((point - 4.9) / 0.62);
    c += ice * beam(lip / 1.5) * (76.0 + 230.0 * along);
  }
  let fade = smoothstep(108, 328, p.x) * (1.0 - smoothstep(811, 1000, p.x))
    * smoothstep(0, 104, p.y) * (1.0 - smoothstep(810, 900, p.y));
  return vec4f(mix(ground, c, fade) / 255.0, 1.0);
}
