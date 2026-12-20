// Renderer and the post-processing chain.
//
//   scene -> [GTAO] -> [volumetric lantern/lightning haze] -> [bloom]
//         -> filmic tone map (AgX) and the house's colour grade
//         -> [TRAA | FXAA] -> grain and vignette
//
// WebGPU where the browser has it, WebGL2 otherwise (same code: Three's
// node materials compile to both).

import * as THREE from 'three/webgpu';
import {
  pass, mrt, output, normalView, velocity, packNormalToRGB, unpackRGBToNormal, sample, vec2, vec3, vec4, float, uniform,
  renderOutput, uv, mix, smoothstep, length, screenUV, time, hash, clamp, dot, pow, luminance, max,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import type { Quality } from './quality';

type N = any;

// Uniform nodes (have .value, and are usable in node maths).
type U = N & { value: number };
export interface Grade {
  exposure: U;
  flash: U;        // lightning: cold lift to the whole frame for an instant
  dread: U;        // 0..1: desaturates and cools as fear rises
  vignette: U;
  grain: U;
}

export interface RenderStack {
  renderer: THREE.WebGPURenderer;
  pipeline: THREE.RenderPipeline;
  grade: Grade;
  volumetricLayer: number;
  backend: 'webgpu' | 'webgl2';
  resize(): void;
  render(): void;
}

export const VOLUMETRIC_LAYER = 10;

export async function createRenderStack(canvasHost: HTMLElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera, q: Quality, opts: { forceWebGL?: boolean; noPost?: boolean } = {}): Promise<RenderStack> {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: !!opts.forceWebGL, powerPreference: 'high-performance' });
  await renderer.init();
  renderer.setPixelRatio(q.pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvasHost.appendChild(renderer.domElement);
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';

  const grade: Grade = {
    exposure: uniform(1.15), flash: uniform(0), dread: uniform(0), vignette: uniform(0.62), grain: uniform(q.grain),
  };

  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;

  const scenePass = pass(scene, camera);
  const wantsVelocity = q.traa;
  scenePass.setMRT(mrt(wantsVelocity
    ? { output, normal: packNormalToRGB(normalView), velocity }
    : { output, normal: packNormalToRGB(normalView) }));
  const color: N = scenePass.getTextureNode('output');
  const depth: N = scenePass.getTextureNode('depth');
  const normalTex: N = scenePass.getTextureNode('normal');
  const sceneNormal = sample((u: N) => unpackRGBToNormal(normalTex.sample(u)));

  let lit: N = color;
  if (q.ao) {
    const aoPass: N = ao(depth, sceneNormal, camera);
    aoPass.resolutionScale = q.aoScale;
    aoPass.samples.value = q.tier === 'ultra' ? 16 : 10;
    aoPass.radius.value = 0.6;
    aoPass.thickness.value = 0.6;
    // keep the darkness detailed: AO deepens contact, never crushes to black
    const occ: N = aoPass.getTextureNode().sample(screenUV).r;
    lit = vec4(color.rgb.mul(mix(float(0.35), float(1), occ)), color.a);
  }

  // Volumetric haze: a second, quarter-resolution pass of only the
  // volumetric fog volumes (layer VOLUMETRIC_LAYER), lit by lights that
  // enable that layer, depth-tested against the scene, blurred and added.
  if (q.volumetric) {
    const layers = new THREE.Layers();
    layers.disableAll();
    layers.enable(VOLUMETRIC_LAYER);
    const volPass: N = pass(scene, camera, { depthBuffer: false });
    volPass.name = 'Volumetric';
    volPass.setLayers(layers);
    volPass.setResolutionScale(q.volumetricScale);
    (scene.userData as { sceneDepth?: N }).sceneDepth = depth;
    const vol: N = gaussianBlur(volPass, float(0.7));
    lit = lit.add(vol.mul(1.0));
  }

  if (q.bloom) {
    // restrained: only genuinely bright things (flames, lightning, spectral glow)
    const b: N = bloom(lit, 0.22, 0.45, 1.6);
    lit = lit.add(b);
  }

  // exposure and lightning flash before the tone curve
  lit = vec4(lit.rgb.mul(grade.exposure).add(grade.flash.mul(vec3(0.05, 0.065, 0.09))), float(1));
  let out: N = renderOutput(lit);   // AgX + sRGB

  // Grade: cold storm blues into the shadows, keep warm highlights warm,
  // bruised purple-green in the deep darks. Dread drains colour.
  const l: N = luminance(out.rgb);
  const shadowTint = vec3(0.86, 0.9, 1.06);           // blue-violet lows
  const midTint = vec3(1.0, 0.985, 0.95);
  const hiTint = vec3(1.05, 0.98, 0.88);               // amber highs
  const wLow = smoothstep(0.35, 0.0, l), wHi = smoothstep(0.35, 0.85, l);
  let graded: N = out.rgb.mul(mix(mix(midTint, shadowTint, wLow), hiTint, wHi));
  graded = graded.add(vec3(0.004, 0.006, 0.002).mul(smoothstep(0.12, 0.0, l)));   // sickly green floor in the blacks
  graded = mix(graded, vec3(dot(graded, vec3(0.3, 0.59, 0.11))), grade.dread.mul(0.55));
  // lift the very bottom so blacks keep detail
  graded = max(graded, vec3(0.006, 0.006, 0.009)).add(vec3(0.004, 0.004, 0.007));
  out = vec4(graded, float(1));

  // antialiasing (after tone mapping, on display values)
  if (q.traa && wantsVelocity) {
    const vel: N = scenePass.getTextureNode('velocity');
    out = traa(out, depth, vel, camera);
  } else {
    out = fxaa(out);
  }

  // vignette and grain last
  const d: N = length(uv().sub(0.5).mul(vec2(1.25, 1)));
  const vig: N = smoothstep(0.85, 0.25, d.mul(grade.vignette.add(0.6)));
  const g: N = hash(screenUV.mul(vec2(1931.0, 1277.0)).dot(vec2(1.0, 57.0)).add(time.mul(37.0).fract().mul(113.0))).sub(0.5);
  const grained: N = (out as N).rgb.mul(mix(float(0.45), float(1), vig)).add(g.mul(grade.grain).mul(pow(clamp(float(1).sub(luminance((out as N).rgb)), 0, 1), float(0.5))));
  pipeline.outputNode = opts.noPost ? renderOutput(pass(scene, camera)) : vec4(grained, float(1));
  if (opts.noPost) pipeline.outputColorTransform = false;

  const resize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  return { renderer, pipeline, grade, volumetricLayer: VOLUMETRIC_LAYER, backend, resize, render: () => pipeline.render() };
}
