import type { Model } from './data';
import { requireEl } from './dom';

/** Let the browser own momentum. Only the settled row changes the graph. */
export function modelWheel(models: Model[], select: (index: number, current: () => boolean) => Promise<boolean>) {
  const wheel = requireEl('#wheel');
  const sound = requireEl<HTMLButtonElement>('#ticks');
  const status = requireEl('#switch-error');
  let audio: AudioContext | undefined;
  sound.hidden = !window.AudioContext;
  try {
    if (localStorage.getItem('journey:muted')) sound.setAttribute('aria-pressed', 'false');
  } catch {
    /* Storage is optional. */
  }

  function unlock() {
    if (sound.hidden || sound.getAttribute('aria-pressed') !== 'true') return;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume().catch(() => {});
    } catch {
      sound.hidden = true;
    }
  }
  function tick() {
    if (!audio || sound.getAttribute('aria-pressed') !== 'true') return;
    const t = audio.currentTime;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(2200, t);
    tone.frequency.exponentialRampToValueAtTime(750, t + 0.016);
    volume.gain.setValueAtTime(0.085, t);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    tone.connect(volume).connect(audio.destination);
    tone.start(t);
    tone.stop(t + 0.03);
  }
  sound.onclick = () => {
    const on = sound.getAttribute('aria-pressed') !== 'true';
    sound.setAttribute('aria-pressed', String(on));
    try {
      localStorage.setItem('journey:muted', on ? '' : '1');
    } catch {
      /* Keep the setting for this page. */
    }
    unlock();
    tick();
  };

  const n = models.length;
  let active = 0;
  let row = -1;
  let revision = 0;
  let timer: number;
  // The outer copies let the wheel roll across either end. Expose one set to assistive technology.
  const options = [...models, ...models, ...models].map((model, i) => {
    const option = document.createElement('div');
    option.id = `wheel-${i}`;
    if (i >= n && i < n * 2) {
      option.setAttribute('role', 'option');
      option.setAttribute('aria-label', `${model.name}, layer ${model.layer}`);
    } else option.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.textContent = model.name;
    option.append(name);
    option.onclick = () => move(i);
    return option;
  });
  wheel.replaceChildren(...options);
  const height = options[0].offsetHeight;
  function mark(i: number) {
    row = i;
    const selected = n + (i % n);
    wheel.setAttribute('aria-activedescendant', options[selected].id);
    for (const [k, item] of options.entries()) {
      item.classList.toggle('center', k === i);
      if (k >= n && k < 2 * n) item.setAttribute('aria-selected', String(k === selected));
    }
  }
  function sync(index: number) {
    revision++;
    clearTimeout(timer);
    active = index;
    status.textContent = '';
    mark(n + index);
    wheel.scrollTop = row * height;
  }
  function align(silent = false) {
    const i = Math.max(0, Math.min(options.length - 1, Math.round(wheel.scrollTop / height)));
    if (!wheel.offsetHeight) return;
    if (i !== row) {
      mark(i);
      if (!silent) tick();
    } else if (i === n + active) return;
    status.textContent = '';
    const id = ++revision;
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      // A finger can pause between detents. Wait for the native snap before committing.
      if (Math.abs(wheel.scrollTop - row * height) > 1) return;
      const choice = row % n;
      if (choice === active) return sync(active);
      status.textContent = 'Loading models…';
      const current = () => revision === id;
      if (!(await select(choice, current)) && current()) {
        sync(active);
        status.textContent = 'Models unavailable. Scroll to retry.';
      }
    }, 120);
  }
  function move(i: number, silent = false) {
    wheel.scrollTop = i * height;
    align(silent);
  }
  wheel.onpointerdown = wheel.onwheel = unlock;
  wheel.onscroll = () => align();
  wheel.onkeydown = (e) => {
    const next: Record<string, number> = { ArrowUp: row - 1, ArrowDown: row + 1, Home: n, End: 2 * n - 1 };
    if (!(e.key in next)) return;
    e.preventDefault();
    move(next[e.key], true);
  };
  return sync;
}
