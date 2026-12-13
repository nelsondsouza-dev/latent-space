import { expect, test } from 'bun:test';
import { sweep } from '../src/model-sound';

test('model cue has a quiet attack and release, a single swell and a short arrival tick', () => {
  for (const rate of [32000, 44100, 48000, 96000]) {
    const samples = new Float32Array(rate * 0.6);
    sweep(samples, rate);
    const rms = (start: number, end: number) => {
      const segment = samples.subarray(Math.floor(start * rate), Math.floor(end * rate));
      return Math.sqrt(segment.reduce((sum, v) => sum + v * v, 0) / segment.length);
    };
    expect(samples.every((x) => Math.abs(x) < 0.41)).toBeTrue();
    expect(rms(0, 0.02)).toBeLessThan(0.002);
    expect(rms(0.15, 0.23)).toBeGreaterThan(rms(0.31, 0.37));
    expect(rms(0.404, 0.42)).toBeGreaterThan(0.01);
    expect(rms(0.57, 0.6)).toBeLessThan(0.0005);
  }
});
