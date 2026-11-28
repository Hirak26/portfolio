// Decides how much of the realm a device can carry.
//
// The world is progressive: everyone gets the scroll (plain, fast, complete),
// and capable devices get the clockwork realm on top of it at one of three
// levels of detail. `chooseQuality` is a pure function so the policy can be
// unit-tested; `readSignals` is the only part that touches the browser.
//
// This is a first guess from what the device reports about itself. Once the
// world is running, measured frame times get the final say.

/** Level of detail, lowest to highest. `scroll` means no 3D at all. */
export type Tier = 'scroll' | 'candle' | 'torch' | 'wildfire';

export interface Signals {
  webgpu: boolean;
  webgl2: boolean;
  /** Unmasked GPU name as the browser reports it, when it will say. */
  gpu: string | null;
  cores: number | null;
  memoryGb: number | null;
  /** Touch-first device. */
  coarsePointer: boolean;
  /** Narrowest viewport side, in CSS pixels. */
  shortSide: number;
  reducedMotion: boolean;
  saveData: boolean;
}

export interface Quality {
  tier: Tier;
  /** Upper bound on devicePixelRatio the renderer will honour. */
  pixelRatioCap: number;
  shadows: boolean;
  postProcessing: boolean;
  /** Budget for particles such as snow, embers and ravens. */
  particles: number;
  /** `cuts` swaps camera flights for cross-fades. */
  motion: 'full' | 'cuts';
  /**
   * The realm would take a long time to prepare here, so the visitor should
   * be shown the scroll first and offered the realm, not made to wait for it.
   */
  slowToStart: boolean;
  /** Why this tier was chosen, in plain words. */
  reason: string;
}

const PRESETS: Record<Tier, Omit<Quality, 'tier' | 'motion' | 'reason' | 'slowToStart'>> = {
  scroll: { pixelRatioCap: 1, shadows: false, postProcessing: false, particles: 0 },
  candle: { pixelRatioCap: 1, shadows: false, postProcessing: false, particles: 1_500 },
  torch: { pixelRatioCap: 1.5, shadows: true, postProcessing: true, particles: 8_000 },
  wildfire: { pixelRatioCap: 2, shadows: true, postProcessing: true, particles: 40_000 },
};

const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|basic render/i;

// Discrete or high-end integrated graphics that can afford everything.
const STRONG_GPUS =
  /\b(rtx|gtx\s?(1[06]|9[78])\d{2}|radeon\s?(rx|pro)|arc\s?[ab]\d|apple\s?m\d+\s?(pro|max|ultra)|quadro|titan)\b/i;

// Older or entry-level integrated graphics that need the lightest scene.
const WEAK_GPUS = /(intel.*\bu?hd graphics|mali-(4|t)|adreno.*\b[2-5]\d{2}\b|powervr|\bgma\b)/i;

// Without WebGPU, a Windows browser runs WebGL through a Direct3D translation
// layer, and compiling this scene's shaders through it was measured at
// anywhere from seven seconds to most of a minute on the same machine.
const TRANSLATED_GL = /direct3d|d3d\d/i;

function build(tier: Tier, reducedMotion: boolean, reason: string, slowToStart = false): Quality {
  return { tier, ...PRESETS[tier], motion: reducedMotion ? 'cuts' : 'full', reason, slowToStart };
}

/** The settings for a given tier, without consulting the device: for testing and for overrides. */
export function qualityFor(tier: Tier, reducedMotion = false): Quality {
  return build(tier, reducedMotion, 'Chosen by hand.');
}

export function chooseQuality(s: Signals): Quality {
  if (!s.webgpu && !s.webgl2) {
    return build('scroll', s.reducedMotion, 'This browser has no 3D graphics support.');
  }
  if (s.saveData) {
    return build('scroll', s.reducedMotion, 'Data saver is on, so the heavy scene stays unloaded.');
  }
  if (s.gpu && SOFTWARE_RENDERERS.test(s.gpu)) {
    return build('scroll', s.reducedMotion, 'Graphics are being drawn in software, without a GPU.');
  }
  if (s.memoryGb !== null && s.memoryGb < 2) {
    return build('scroll', s.reducedMotion, 'Too little memory for the 3D scene.');
  }

  const phone = s.coarsePointer && s.shortSide < 600;
  const fewCores = s.cores !== null && s.cores <= 4;
  const lowMemory = s.memoryGb !== null && s.memoryGb <= 4;
  const slow = !s.webgpu && s.gpu !== null && TRANSLATED_GL.test(s.gpu);
  const caveat = slow ? ' This browser lacks WebGPU, so the scene is slow to prepare; the scroll is shown first.' : '';

  if (s.gpu && WEAK_GPUS.test(s.gpu)) {
    return build('candle', s.reducedMotion, `Entry-level graphics: the lightest scene.${caveat}`, slow);
  }
  if (phone || (fewCores && lowMemory)) {
    return build('candle', s.reducedMotion, `Small or modest device: the lightest scene.${caveat}`, slow);
  }
  if (s.gpu && STRONG_GPUS.test(s.gpu) && !s.coarsePointer) {
    return build('wildfire', s.reducedMotion, `Strong graphics card: everything on.${caveat}`, slow);
  }
  return build('torch', s.reducedMotion, `Mid-range graphics: the full scene at moderate resolution.${caveat}`, slow);
}

/** Ask the browser what it can do. Safe to call anywhere; never throws. */
export async function readSignals(): Promise<Signals> {
  const nav = navigator as Navigator & {
    gpu?: { requestAdapter(): Promise<unknown> };
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };

  let webgpu = false;
  try {
    webgpu = nav.gpu !== undefined && (await nav.gpu.requestAdapter()) !== null;
  } catch {
    webgpu = false;
  }

  let webgl2 = false;
  let gpu: string | null = null;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      webgl2 = true;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const name: unknown = info
        ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER);
      gpu = typeof name === 'string' && name.length > 0 ? name : null;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    webgl2 = false;
  }

  return {
    webgpu,
    webgl2,
    gpu,
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    shortSide: Math.min(window.innerWidth, window.innerHeight),
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    saveData: nav.connection?.saveData === true,
  };
}
