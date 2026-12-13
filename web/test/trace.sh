#!/usr/bin/env bash
# On a real-data preview, trace text never becomes a word query or a server request.
set -euo pipefail
base=${1:-http://127.0.0.1:4391}
browser() { agent-browser --session "trace-$$" "$@"; }
trap 'browser close >/dev/null' EXIT
browser set viewport 390 844
browser open "${base%/}/?m=qwen2.5-72b"
browser wait --fn 'document.body.classList.contains("ready")'
browser wait --load networkidle
browser click '#about'
browser press Escape
browser click '#start-trace'
browser wait --fn '!document.querySelector(".site-bar").getClientRects().length && !document.querySelector("#about-map").matches(":popover-open")'
browser fill '#sentence' 'mistzz'
browser wait --fn 'document.querySelector("#matches").textContent.includes("0 of 1") && document.querySelectorAll("#examples button").length === 3'
browser click '#examples button:nth-child(2)'
browser wait --fn 'document.querySelector("#matches").textContent === "4 of 4 mapped"'
browser click '#examples button:nth-child(3)'
browser wait --fn 'document.querySelector("#matches").textContent === "5 of 5 mapped" && document.querySelector("#examples [aria-pressed=true]").textContent.includes("river")'
browser click '#read-trace'
browser wait --fn 'document.querySelector("#trace-guide[open] article h2") && document.querySelector("#trace-guide article strong")'
browser press Escape
browser wait --fn '!document.querySelector("#trace-guide").open && document.activeElement.id === "read-trace" && document.querySelector("#sentence").value.includes("river")'
for size in "320 568" "390 844" "568 320" "844 390" "1280 800"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser wait --fn '(() => {
    const rect = id => document.querySelector(id).getBoundingClientRect();
    const status = rect(".trace-status");
    const left = rect("#matches").left - status.left;
    const right = status.right - rect("#read-trace").right;
    return left >= 12 && Math.abs(left - right) < 1 && rect(".trace-input label").height >= 44 &&
      rect("#end-trace").width >= 44 && rect("#read-trace").height >= 44;
  })()'
done
browser set viewport 320 568
browser fill '#sentence' 'cat sat on mat over city rain lights dog falls'
browser press Enter
browser wait --fn '(() => {
  const input = document.querySelector("#sentence");
  return document.activeElement !== input && input.value.endsWith("falls") &&
    input.scrollWidth <= input.clientWidth && input.scrollHeight <= input.clientHeight && input.clientHeight >= 40;
})()'
echo "PASS equal caption insets, touch targets, ten-word wrap and Done"
for line in 'cat sat on mat over city rain lights dog falls' 'telecommunications characteristically disproportionately misrepresentation commercialization counterproductive'; do
  browser fill '#sentence' "$line"
  for size in "844 390" "320 568" "390 844"; do
    read -r w h <<<"$size"
    browser set viewport "$w" "$h"
    browser wait --fn '(() => {
      const input = document.querySelector("#sentence");
      if (input.scrollWidth > input.clientWidth || input.scrollHeight > input.clientHeight) return false;
      const labels = [...document.querySelectorAll(".near.on")];
      if (labels.length !== document.querySelector("#sentence").value.split(" ").length) return false;
      const bounds = labels.map(el => el.getBoundingClientRect());
      return bounds.every((r,i) => getComputedStyle(labels[i]).visibility === "visible" &&
        r.left >= 0 && r.right <= innerWidth && r.top >= document.querySelector("#rail").getBoundingClientRect().bottom &&
        r.bottom <= document.querySelector("#examples").getBoundingClientRect().top &&
        !bounds.slice(0,i).some(b => r.top < b.bottom && b.top < r.bottom && r.left < b.right && b.left < r.right));
    })()'
  done
done
echo "PASS all sentence steps visible and separated after rotation, including long words"
browser fill '#sentence' 'cat aaaaazz bbbbbzz ccccczz dddddzz eeeeezz fffffzz gggggzz hhhhhzz rain'
for size in "320 568" "568 320" "844 390" "390 844"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser wait --fn '(() => {
    const status = document.querySelector("#matches");
    const rect = id => document.querySelector(id).getBoundingClientRect();
    return status.textContent.includes(innerHeight <= 400 ? "steps 2, 3, 4, 5, 6, 7, 8, 9" : "hhhhhzz") &&
      status.scrollHeight <= status.clientHeight && rect("#trace").bottom <= rect("#rail").top &&
      rect("#examples").top - rect("#rail").bottom > 60;
  })()'
done
echo "PASS long missing-word feedback fits above the map in both orientations"
browser click '#trace-example'
browser wait --fn 'document.querySelectorAll(".near.on").length === 5 && document.querySelector("#lines path").getAttribute("d").includes("L")'
browser fill '#sentence' 'rain mistzz city lights'
browser wait --fn 'document.querySelector("#matches").textContent.includes("mistzz") && document.querySelectorAll(".near.on").length === 3'
# The input event updates labels immediately. The SVG follows in the renderer's next frame.
browser eval '(async () => {
  await new Promise(resolve => requestAnimationFrame(resolve));
  const d=document.querySelector("#lines path").getAttribute("d");
  if (d.replace(/[^ML]/g,"") !== "MML") throw Error("Connected across a missing word");
  if (location.search.includes("rain") || location.search.includes("mistzz") ||
     performance.getEntriesByType("resource").some(r => /rain|mistzz|\.nn\.bin/.test(r.name)))
    throw Error("Unexpected search or text request");
})()'
browser click '#tune'
browser focus '#layer'
browser press Home
browser wait --fn 'document.querySelector("output").textContent === "Layer 0" && document.querySelectorAll(".near.on").length === 3'
browser press Escape
browser focus '#end-trace'
browser press ArrowRight
browser wait --fn 'document.querySelector("#rail [aria-current] b").textContent !== "Qwen2.5-72B" && document.querySelectorAll(".near.on").length === 3'
browser press Escape
browser wait --fn 'document.querySelector("#trace").hidden && !document.querySelector("#sentence").value && !document.querySelector(".near.on")'
browser fill '#q' crane
browser press Enter
browser wait --fn 'document.querySelector("#word b").textContent === "crane" && document.querySelectorAll("#word li").length === 10'
echo "PASS local sentence trace, unknown gaps, layer and model change, Escape and single-word search"
