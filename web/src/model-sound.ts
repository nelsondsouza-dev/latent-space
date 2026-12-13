// One short, locally synthesized cue. The two low-pass stages round off the
// air sound. A quiet pair of decaying overtones marks the arrival.
export function sweep(samples: Float32Array, rate: number) {
  let air = 0;
  let soft = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const gust = Math.exp(-(((t - 0.19) / (t < 0.19 ? 0.084 : 0.14)) ** 2));
    const cut = 1 - Math.exp(-((1900 + 6700 * t) / rate));
    air += (Math.random() * 2 - 1 - air) * cut;
    soft += (air - soft) * cut;
    const u = Math.max(0, t - 0.404);
    const tick = Math.sin(u * 5350) + 0.4 * Math.sin(u * 8110);
    samples[i] = soft * gust * 0.34 + tick * Math.exp(-u * 71) * 0.043;
  }
}

export function modelSound(toggle: HTMLInputElement) {
  let context: AudioContext | undefined;
  let sound: AudioBuffer | undefined;
  let cancel: (() => void) | undefined;
  const key = 'journey:muted';
  if (!window.AudioContext) toggle.parentElement?.remove();
  try {
    toggle.checked = !localStorage.getItem(key);
  } catch {}
  function unlock() {
    if (!toggle.checked || !window.AudioContext || context?.state === 'running') return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch {
      toggle.parentElement?.remove();
    }
  }
  // Native scrolling can settle long after the activating gesture.
  addEventListener('pointerup', unlock, true);
  addEventListener('keydown', unlock, true);
  toggle.onchange = () => {
    cancel?.();
    try {
      localStorage.setItem(key, toggle.checked ? '' : '1');
    } catch {}
    unlock();
  };
  return () => {
    const ctx = context;
    if (!toggle.checked || !ctx || ctx.state !== 'running' || document.hidden) return;
    cancel?.();
    if (!sound) {
      sound = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.6), ctx.sampleRate);
      sweep(sound.getChannelData(0), ctx.sampleRate);
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = sound;
    source.connect(gain).connect(ctx.destination);
    source.start();
    cancel = () => {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.006);
      source.stop(ctx.currentTime + 0.032);
    };
  };
}
