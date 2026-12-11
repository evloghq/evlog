const SIGNAL_RIM = {
  core: [0.95, 0.96, 1.0] as const,
  halo: [0.3, 0.45, 1.0] as const,
  end: [0.55, 0.68, 1.0] as const,
}

const BASE_DURATION_MS = 430
const TALL_EXTRA_MS = 160
const DETENT_WINDOW = 0.48
const MAX_DETENT = 0.0045

/**
 * Evaluates the inward hardware detent (`0..1`) during the opening phase of a copy pulse,
 * returning `0` once the block has settled back to rest.
 */
export function pulseDetent(progress: number): number {
  if (!(progress >= 0 && progress < DETENT_WINDOW)) return 0
  return (1 - Math.cos((progress / DETENT_WINDOW) * Math.PI * 2)) * 0.5
}

/**
 * Computes duration, detent amplitude, and vertical aspect balancing from a block's CSS box
 * so tall multi-line blocks feel as calm and crisp as single-line command blocks.
 */
export function pulseMetrics(width: number, height: number): { duration: number, detent: number, aspectY: number } {
  const safeW = Math.max(width, 1)
  const safeH = Math.max(height, 1)
  const sizeRatio = Math.min(Math.max((safeH - 90) / 300, 0), 1)
  const aspectRatio = Math.min(Math.max((safeH - 100) / 280, 0), 1)
  return {
    duration: BASE_DURATION_MS + TALL_EXTRA_MS * sizeRatio,
    detent: Math.min(MAX_DETENT, (2.7 / Math.max(safeW, safeH))),
    aspectY: 1 - aspectRatio * 0.28,
  }
}

const VERTEX_SHADER = `
attribute vec2 corner;
void main() {
  gl_Position = vec4(corner, 0.0, 1.0);
}
`

// Rounded-rect SDF origin pulse: a radial wave from the Copy button that lights the 1px bevelled
// perimeter and header divider while dimming its interior wash on taller code blocks.
const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 size;
uniform vec2 origin;
uniform float radius;
uniform float divider_y;
uniform float progress;
uniform float max_dist;
uniform float dpr;
uniform vec3 col_core;
uniform vec3 col_halo;
uniform vec3 col_end;

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);

  vec2 half_size = size * 0.5;
  vec2 from_center = p - half_size;
  vec2 q = abs(from_center) - (half_size - radius);
  float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
  float coverage = clamp(0.5 - outside, 0.0, 1.0);
  float depth = max(-outside, 0.0);

  float aspect_y = mix(1.0, 0.72, smoothstep(100.0 * dpr, 380.0 * dpr, size.y));
  vec2 delta = p - origin;
  float dist = length(vec2(delta.x, delta.y * aspect_y));

  float ease = 1.0 - pow(1.0 - progress, 2.35);
  float rim_w = max(size.x * 0.24, 90.0 * dpr);
  float surf_w = max(size.x * 0.14, 56.0 * dpr);
  float front = mix(-surf_w * 0.35, max_dist + rim_w * 1.15, ease);
  float offset = dist - front;

  float env = smoothstep(0.0, 0.14, progress) * (1.0 - smoothstep(0.58, 1.0, progress));
  float rim_n = offset / rim_w;
  float surf_n = offset / surf_w;
  float core_n = offset / (surf_w * 0.42);
  float rim_wave = exp(-(rim_n * rim_n)) * env;
  float surf_wave = exp(-(surf_n * surf_n)) * env;
  float core_wave = exp(-(core_n * core_n)) * env;

  float tallness = smoothstep(95.0 * dpr, 360.0 * dpr, size.y);
  float calm = mix(1.0, 0.26, tallness);

  vec2 normal = q.x > 0.0 && q.y > 0.0
    ? normalize(q) * sign(from_center)
    : q.x > q.y ? vec2(sign(from_center.x), 0.0) : vec2(0.0, sign(from_center.y));
  float facing = 0.76 - 0.24 * normal.y;
  float hairline_n = depth / (1.05 * dpr);
  float hairline = exp(-(hairline_n * hairline_n));
  float bevel = exp(-depth / (3.4 * dpr));
  float rim = facing * mix(bevel, hairline, 0.68) * rim_wave;

  float div_dist = abs(p.y - divider_y);
  float div_mask = step(1.0, divider_y) * (1.0 - smoothstep(0.0, 2.0 * dpr, div_dist)) * smoothstep(0.0, 4.0 * dpr, depth);
  float divider = div_mask * rim_wave * 0.42;

  float surface = (core_wave * 0.055 + surf_wave * 0.045) * calm;

  float travel = clamp(dist / max(max_dist, 1.0), 0.0, 1.0);
  vec3 halo_col = mix(col_halo, col_end, smoothstep(0.15, 0.9, travel));

  float rim_core = hairline * rim_wave * facing * 0.58;
  float rim_halo = bevel * rim_wave * facing * 0.48;

  vec3 rgb = col_core * (rim_core + divider * 0.75 + core_wave * 0.04 * calm)
           + halo_col * (rim_halo + divider * 0.45 + surf_wave * 0.075 * calm);
  float alpha = clamp(rim * 0.92 + divider + surface, 0.0, 1.0) * coverage;

  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * coverage, alpha);
}
`

interface PulseContext {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  size: WebGLUniformLocation | null
  origin: WebGLUniformLocation | null
  radius: WebGLUniformLocation | null
  dividerY: WebGLUniformLocation | null
  progress: WebGLUniformLocation | null
  maxDist: WebGLUniformLocation | null
  dpr: WebGLUniformLocation | null
  colCore: WebGLUniformLocation | null
  colHalo: WebGLUniformLocation | null
  colEnd: WebGLUniformLocation | null
}

let cachedContext: PulseContext | null | undefined
let activeTarget: HTMLElement | undefined
let cancelActive: (() => void) | undefined

function getPulseContext(): PulseContext | null {
  if (cachedContext && !cachedContext.gl.isContextLost()) return cachedContext
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true })
  if (!gl) {
    cachedContext = null
    return null
  }

  const program = gl.createProgram()
  if (!program) {
    cachedContext = null
    return null
  }

  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, FRAGMENT_SHADER]] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      cachedContext = null
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }

  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    cachedContext = null
    return null
  }

  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)

  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position:absolute;inset:0;z-index:20;pointer-events:none'

  const uniform = (name: string) => gl.getUniformLocation(program, name)
  cachedContext = {
    canvas,
    gl,
    size: uniform('size'),
    origin: uniform('origin'),
    radius: uniform('radius'),
    dividerY: uniform('divider_y'),
    progress: uniform('progress'),
    maxDist: uniform('max_dist'),
    dpr: uniform('dpr'),
    colCore: uniform('col_core'),
    colHalo: uniform('col_halo'),
    colEnd: uniform('col_end'),
  }
  return cachedContext
}

function headerDividerY(block: HTMLElement, trigger?: HTMLElement): number {
  const row = trigger?.parentElement
  if (!row || row.parentElement !== block) return 0
  return Number.parseFloat(getComputedStyle(row).borderBottomWidth) > 0 ? row.offsetHeight : 0
}

export function stopCopySheen(target?: HTMLElement) {
  if (target && activeTarget !== target) return
  cancelActive?.()
}

export function playCopySheen(block: HTMLElement, trigger?: HTMLElement) {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  cancelActive?.()

  const width = block.offsetWidth
  const height = block.offsetHeight
  if (!width || !height) return

  const style = getComputedStyle(block)
  const dpr = window.devicePixelRatio || 1
  const blockRect = block.getBoundingClientRect()
  const triggerRect = trigger?.getBoundingClientRect()
  const ox = triggerRect ? (triggerRect.left - blockRect.left + triggerRect.width * 0.5) * dpr : (width - 32) * dpr
  const oy = triggerRect ? (triggerRect.top - blockRect.top + triggerRect.height * 0.5) * dpr : 20 * dpr
  const dividerY = headerDividerY(block, trigger) * dpr

  const { duration, detent, aspectY } = pulseMetrics(width, height)
  const maxDist = Math.hypot(Math.max(ox, width * dpr - ox), Math.max(oy, height * dpr - oy) * aspectY)

  const ctx = getPulseContext()
  if (ctx) {
    ctx.canvas.width = Math.round(width * dpr)
    ctx.canvas.height = Math.round(height * dpr)
    ctx.canvas.style.width = `${width}px`
    ctx.canvas.style.height = `${height}px`

    const radius = Math.min(Number.parseFloat(style.borderTopLeftRadius) || 0, width / 2, height / 2) * dpr
    ctx.gl.viewport(0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.gl.uniform2f(ctx.size, ctx.canvas.width, ctx.canvas.height)
    ctx.gl.uniform2f(ctx.origin, ox, oy)
    ctx.gl.uniform1f(ctx.radius, radius)
    ctx.gl.uniform1f(ctx.dividerY, dividerY)
    ctx.gl.uniform1f(ctx.maxDist, maxDist)
    ctx.gl.uniform1f(ctx.dpr, dpr)
    ctx.gl.uniform3fv(ctx.colCore, SIGNAL_RIM.core)
    ctx.gl.uniform3fv(ctx.colHalo, SIGNAL_RIM.halo)
    ctx.gl.uniform3fv(ctx.colEnd, SIGNAL_RIM.end)
    block.append(ctx.canvas)
  }

  block.style.transformOrigin = '50% 50%'
  block.style.willChange = 'transform'

  let startedAt: number | undefined
  let rafId = requestAnimationFrame(function tick(now) {
    startedAt ??= now
    const progress = (now - startedAt) / duration
    if (progress >= 1) {
      cancelActive?.()
      return
    }
    block.style.transform = `scale(${1 - detent * pulseDetent(progress)})`
    if (ctx) {
      ctx.gl.uniform1f(ctx.progress, progress)
      ctx.gl.clear(ctx.gl.COLOR_BUFFER_BIT)
      ctx.gl.drawArrays(ctx.gl.TRIANGLES, 0, 3)
    }
    rafId = requestAnimationFrame(tick)
  })

  activeTarget = block
  cancelActive = () => {
    cancelAnimationFrame(rafId)
    ctx?.canvas.remove()
    block.style.transform = ''
    block.style.transformOrigin = ''
    block.style.willChange = ''
    activeTarget = undefined
    cancelActive = undefined
  }
}
