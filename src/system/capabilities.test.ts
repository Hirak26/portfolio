import { describe, expect, it } from 'vitest';
import { chooseQuality, type Signals } from './capabilities';

const laptop: Signals = {
  webgpu: true,
  webgl2: true,
  gpu: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  cores: 8,
  memoryGb: 8,
  coarsePointer: false,
  shortSide: 900,
  reducedMotion: false,
  saveData: false,
};

const with_ = (over: Partial<Signals>): Signals => ({ ...laptop, ...over });

describe('chooseQuality', () => {
  it('gives a typical recruiter laptop the full scene at moderate resolution', () => {
    expect(chooseQuality(laptop).tier).toBe('torch');
    expect(
      chooseQuality(with_({ gpu: 'ANGLE (NVIDIA, NVIDIA GeForce MX330 Direct3D11 vs_5_0 ps_5_0, D3D11)' })).tier,
    ).toBe('torch');
  });

  it('turns everything on for a strong graphics card', () => {
    const q = chooseQuality(with_({ gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)' }));
    expect(q.tier).toBe('wildfire');
    expect(q.pixelRatioCap).toBe(2);
  });

  it('gives entry-level graphics and phones the lightest scene', () => {
    expect(chooseQuality(with_({ gpu: 'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11)' })).tier).toBe('candle');
    expect(chooseQuality(with_({ gpu: 'Adreno (TM) 740', coarsePointer: true, shortSide: 390 })).tier).toBe('candle');
    expect(chooseQuality(with_({ gpu: null, cores: 4, memoryGb: 4 })).tier).toBe('candle');
  });

  it('never calls a touch device wildfire, however strong its chip claims to be', () => {
    const tablet = with_({ gpu: 'Apple M4 Pro', coarsePointer: true, shortSide: 820 });
    expect(chooseQuality(tablet).tier).toBe('torch');
  });

  it('falls back to the scroll when 3D would be absent, unwanted or too slow', () => {
    expect(chooseQuality(with_({ webgpu: false, webgl2: false })).tier).toBe('scroll');
    expect(chooseQuality(with_({ saveData: true })).tier).toBe('scroll');
    expect(chooseQuality(with_({ gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))' })).tier).toBe('scroll');
    expect(chooseQuality(with_({ memoryGb: 1 })).tier).toBe('scroll');
  });

  it('keeps the 3D scene for reduced-motion visitors but swaps flights for cuts', () => {
    const q = chooseQuality(with_({ reducedMotion: true }));
    expect(q.tier).toBe('torch');
    expect(q.motion).toBe('cuts');
    expect(chooseQuality(laptop).motion).toBe('full');
  });

  it('still works when the browser hides the GPU name', () => {
    expect(chooseQuality(with_({ gpu: null })).tier).toBe('torch');
  });

  it('shows the scroll first where the 3D scene would be slow to prepare', () => {
    // Windows without WebGPU: WebGL runs through a Direct3D translation layer.
    const oldFirefox = chooseQuality(with_({ webgpu: false }));
    expect(oldFirefox.tier).toBe('torch');
    expect(oldFirefox.slowToStart).toBe(true);
    expect(oldFirefox.reason).toMatch(/scroll is shown first/);
    // The same machine with WebGPU, and a Mac without it, start straight in the realm.
    expect(chooseQuality(laptop).slowToStart).toBe(false);
    expect(chooseQuality(with_({ webgpu: false, gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)' })).slowToStart).toBe(false);
    expect(chooseQuality(with_({ webgpu: false, gpu: null })).slowToStart).toBe(false);
  });

  it('always explains itself', () => {
    expect(chooseQuality(laptop).reason.length).toBeGreaterThan(10);
  });
});
