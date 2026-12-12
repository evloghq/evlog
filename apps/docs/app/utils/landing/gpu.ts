// The WebGPU half of the hero and the close, loaded only where it can run.
export { draw, effect, frameLoop, init, sampler, storage, surface, target, texture } from 'vgpu'
export { default as heroSceneWgsl } from './shaders/scene.wgsl'
export { default as closeSceneWgsl } from './shaders/close-scene.wgsl'
export { default as linesWgsl } from './shaders/lines.wgsl'
export { default as bakeWgsl } from './shaders/bake.wgsl'
