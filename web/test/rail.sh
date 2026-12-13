#!/usr/bin/env bash
# Usage: bash web/test/rail.sh http://127.0.0.1:4173
# The model rail under sideways wheel input: it moves without jumps, turns only when the input turns, rests exactly
# on a model, and nothing else on the page moves. With reduced motion the strip lands without travel, but the same
# input reaches the same model.
set -euo pipefail
base=${1:-http://127.0.0.1:4173}
browser() { agent-browser --session "$session" "$@"; }
trap 'browser close >/dev/null 2>&1 || true' EXIT
for media in "" reduced-motion; do
session="rail-test-$$-${media:-motion}"
browser set viewport 1440 900 >/dev/null
[ -n "$media" ] && browser set media light "$media" >/dev/null
browser open "${base%/}/?m=llama-3.2-1b&webgl" >/dev/null
browser wait --fn 'document.body.classList.contains("ready") && document.querySelector("#rail button[aria-current]")' >/dev/null
# A software-rendered trace can outlast a single DevTools call. Poll the
# result without changing the frame samples or any of the gesture assertions.
browser eval 'void (async () => {
  const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (motion === ("'"$media"'" !== "")) throw Error("reduced motion was not applied as asked");
  const rail = document.querySelector("#rail");
  const canvas = document.querySelector("canvas");
  const items = [...rail.querySelectorAll("button")];
  const current = () => items.findIndex((b) => b.hasAttribute("aria-current"));
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const others = [...document.querySelectorAll("#q, .brand, #depth, #examples, .chev")].filter((e) => e.getClientRects().length);
  const boxes = () => others.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].join(); });
  const wheel = (dx) => canvas.dispatchEvent(new WheelEvent("wheel", { deltaX: dx, bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight * 0.6 }));
  // One delta per frame (null: a frame without input), then frames until the strip rests. Each frame is read before
  // the strip moves in it, so a reading shows the previous frame; input shows up to two readings later. Without input
  // the strip may only ease: a spring retargeted by half an item gains at most about 6 px a frame, a re-snap 35 px.
  // `returns`: a nudge under half an item springs back to its model, so it may turn without input.
  const run = async (name, deltas, returns = false) => {
    const before = boxes();
    const xs = [];
    const fed = [];
    for (let i = 0; i < deltas.length + 120; i++) {
      await frame();
      xs.push(-items[0].getBoundingClientRect().left);
      const d = deltas[i] ?? null;
      fed.push(d);
      if (d !== null) wheel(d);
    }
    let lastDir = 0;
    for (let i = 2; i < xs.length; i++) {
      const dx = xs[i] - xs[i - 1];
      const prev = xs[i - 1] - xs[i - 2];
      const input = [fed[i - 1], fed[i - 2], fed[i - 3]].find((d) => d !== null && d !== undefined);
      if (input) lastDir = Math.sign(input);
      if (!motion) continue;
      if (input === undefined && Math.abs(dx) - Math.abs(prev) > 6) throw Error(`${name}: jumped ${(Math.abs(dx) - Math.abs(prev)).toFixed(1)}px at frame ${i} without input`);
      if (Math.abs(dx) > 0.3 && lastDir && Math.sign(dx) !== lastDir && input === undefined && !returns) throw Error(`${name}: turned back at frame ${i} without input`);
    }
    if (rail.classList.contains("free")) throw Error(`${name}: still moving`);
    const k = current();
    if (Math.abs(rail.scrollLeft - (items[k].offsetLeft - items[0].offsetLeft)) > 0.5) throw Error(`${name}: rests off its model`);
    if (boxes().join("|") !== before.join("|")) throw Error(`${name}: another control moved`);
    return k;
  };
  const swipe = (dir, peak) => {
    const out = [];
    for (let i = 0; i < 12; i++) out.push(Math.round(Math.sin((Math.PI * (i + 1)) / 13) * peak) * dir);
    for (let v = peak * 0.6, i = 0; v >= 1; v *= 0.93, i++) {
      if (i === 18) out.push(...Array(9).fill(null)); // a 150 ms pause in the inertial tail
      out.push(Math.round(v) * dir);
    }
    return out;
  };
  const start = current();
  const a = await run("swipe with a paused tail", swipe(1, 30));
  if (a !== start + 1) throw Error(`swipe moved ${a - start} models`);
  const notch = [100, ...Array(10).fill(null)];
  const b = await run("notches", [...notch, ...notch, ...notch], true);
  if (b !== a + 1) throw Error(`three notches moved ${b - a} models`);
  const slow = [100, ...Array(15).fill(null)];
  const b2 = await run("notches 250 ms apart", [...slow, ...slow, ...slow], true);
  if (b2 !== b + 1) throw Error(`three notches 250 ms apart moved ${b2 - b} models`);
  const c = await run("reversal while settling", [...swipe(1, 40).slice(0, 30), ...Array(8).fill(null), ...swipe(-1, 40)]);
  if (c !== b2) throw Error(`a swipe and its reversal moved ${c - b2} models`);
})().then(()=>window.railResult={ok:true}, err=>window.railResult={error:String(err)})' >/dev/null
browser wait --fn 'window.railResult !== undefined' --timeout 120000 >/dev/null
browser eval 'if (!window.railResult.ok) throw Error(window.railResult.error)' >/dev/null
browser close >/dev/null
done
echo "PASS the rail follows wheel swipes, pauses, notches and reversals without jumps and rests on a model, with and without reduced motion"
