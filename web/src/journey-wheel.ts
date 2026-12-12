import type { Model } from './data';
import { requireEl } from './dom';

/** Scroll with native momentum. Only commit the centred model on confirmation. */
export function modelWheel(models: Model[], select: (index: number, current: () => boolean) => Promise<boolean>) {
  const dialog = requireEl<HTMLDialogElement>('#picker');
  const wheel = requireEl('#wheel');
  const confirm = requireEl<HTMLButtonElement>('#use-model');
  const sound = requireEl<HTMLButtonElement>('#ticks');
  const error = requireEl('#switch-error');
  let audio: AudioContext | undefined;
  let selected = -1;
  let active = -1;
  let busy = false;
  let session = 0;

  function tick() {
    if (!audio || sound.getAttribute('aria-pressed') !== 'true') return;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const t = audio.currentTime;
    tone.frequency.value = 850 + selected * 75;
    volume.gain.setValueAtTime(0.055, t);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    tone.connect(volume).connect(audio.destination);
    tone.start(t);
    tone.stop(t + 0.04);
  }

  sound.hidden = !window.AudioContext;
  sound.onclick = async () => {
    const on = sound.getAttribute('aria-pressed') !== 'true';
    if (on) {
      try {
        audio ??= new AudioContext();
        await audio.resume();
      } catch {
        sound.hidden = true;
        return;
      }
    }
    sound.textContent = on ? 'Sound on' : 'Sound off';
    sound.setAttribute('aria-pressed', String(on));
    tick();
  };

  const options = models.map((model, i) => {
    const option = document.createElement('div');
    option.id = `wheel-${i}`;
    option.setAttribute('role', 'option');
    const name = document.createElement('span');
    name.textContent = model.name;
    option.append(name);
    option.onclick = () => move(i);
    return option;
  });
  wheel.replaceChildren(...options);

  function align() {
    if (!dialog.open) return;
    const position = wheel.scrollTop / options[0].offsetHeight;
    const i = Math.max(0, Math.min(options.length - 1, Math.round(position)));
    if (i !== selected) {
      const initial = selected === -1;
      selected = i;
      wheel.setAttribute('aria-activedescendant', options[i].id);
      for (const [k, item] of options.entries()) item.setAttribute('aria-selected', String(k === i));
      confirm.disabled = busy || i === active;
      if (!initial) tick();
    }
  }

  function move(index: number) {
    wheel.scrollTop = index * options[0].offsetHeight;
    align();
  }
  wheel.onscroll = align;
  wheel.onkeydown = (e) => {
    const next: Record<string, number> = { ArrowUp: selected - 1, ArrowDown: selected + 1, Home: 0, End: models.length - 1 };
    if (e.key === 'Enter' || e.key === ' ') confirm.click();
    else if (e.key in next) move(next[e.key]);
    else return;
    e.preventDefault();
  };
  requireEl('#cancel-model').onclick = () => dialog.close();
  function resetLoading() {
    busy = wheel.inert = false;
    confirm.disabled = selected === active;
    confirm.textContent = 'Switch';
  }
  confirm.onclick = async () => {
    const opened = session;
    const current = () => dialog.open && session === opened;
    align();
    if (active === selected || busy) return;
    const choice = selected;
    busy = confirm.disabled = wheel.inert = true;
    confirm.textContent = 'Loading…';
    error.textContent = '';
    const ok = await select(choice, current);
    if (!current()) return;
    resetLoading();
    if (ok) dialog.close();
    else {
      error.textContent = 'Models unavailable. Try again.';
      wheel.focus();
    }
  };

  return (index: number, mixed: boolean) => {
    session++;
    resetLoading();
    active = index;
    selected = -1;
    error.textContent = '';
    requireEl('#switch-note').textContent = mixed
      ? 'Choose which model suggests your next word.'
      : requireEl('#resume').hidden
        ? 'Mix four models from this word. Your original game and best stay separate.'
        : 'Switching replaces your saved mixed route. Your best stays safe.';
    dialog.showModal();
    move(index);
    wheel.focus({ preventScroll: true });
  };
}
