#!/usr/bin/env bash
# Local preview with the Qwen2.5-72B depth export. The expected lists come from its crane rows.
set -euo pipefail
base=${1:-http://127.0.0.1:4173}
browser() { agent-browser --session "layer-test-$$" "$@"; }
trap 'browser close >/dev/null' EXIT
browser set viewport 375 667
browser open "$base/?m=qwen2.5-72b"
browser wait --fn 'document.querySelector("output").textContent === "Layer 14"'
browser eval 'if (performance.getEntriesByType("resource").some(r => r.name.includes(".depth."))) throw Error("depth fetched before opt-in")'
browser click '#tune'
browser focus '#layer'
browser press Home
browser wait --fn 'document.querySelector("output").textContent === "Layer 0" && !location.search.includes("layer=") && location.hash.includes("layer=0")'
browser eval 'if (performance.getEntriesByType("resource").some(r => r.name.includes(".depth.nn."))) throw Error("depth neighbours fetched before focus")'
browser press Escape
browser fill '#q' crane
browser press Enter
browser wait --fn 'document.querySelectorAll("#word .mark").length === 8'
browser eval '(() => {
  const word = document.querySelector("#word");
  if (word.getBoundingClientRect().top < document.querySelector("#rail").getBoundingClientRect().bottom) throw Error("word covers model controls");
  if ([...word.querySelectorAll("li")].map(e => e.innerText).join(" ") !== "drone cranes crab dryer brake rope submarine chimney whale sling") throw Error(word.innerText);
})()'
echo "PASS depth files load independently on demand and layer 0 matches the exported row"
browser click '#tune'
browser focus '#layer'
browser press ArrowRight
browser wait --fn 'document.querySelector("output").textContent === "Layer 11" && document.querySelectorAll("#word .mark").length === 2 && !location.search.includes("layer=") && location.hash.includes("layer=11")'
browser reload
browser wait --fn 'document.querySelector("output").textContent === "Layer 11" && document.querySelectorAll("#word .mark").length === 2'
browser click '#tune'
browser click '#depth button'
browser wait --fn 'document.querySelector("output").textContent === "Layer 14" && !document.querySelector("#word .mark") && !location.search.includes("layer=") && !location.hash.includes("layer=")'
browser focus '#layer'
browser press End
browser wait --fn 'document.querySelector("output").textContent === "Layer 80" && document.querySelector("#word").innerText.includes("drake")'
browser select '#partner' '1'
browser wait --fn 'document.querySelector("#depth").hidden && document.querySelectorAll("#word li").length === 20 && !location.search.includes("layer=") && !location.hash.includes("layer=")'
browser eval '(() => {
  const list = [...document.querySelectorAll("#word ol")[0].querySelectorAll("li")].map(e => e.innerText).join(" ");
  if (list !== "cranes stork swan kite heron eagle drone frog helicopter owl") throw Error("Compare used the wrong layer: " + list);
})()'
echo "PASS arrow keys, shared layer, reset and Compare at default layer"
browser network route '**/qwen2.5-72b.depth.bin' --abort
browser open "$base/?m=qwen2.5-72b&w=crane&layer=11"
browser wait --fn 'document.querySelector("output").textContent.includes("Failed") && document.querySelector("#word").innerText.includes("helicopter") && !location.search.includes("layer=") && !location.hash.includes("layer=")'
browser network unroute '**/qwen2.5-72b.depth.bin'
browser click '#tune'
browser focus '#layer'
browser press Home
browser wait --fn 'document.querySelector("output").textContent === "Layer 0" && document.querySelectorAll("#word .mark").length === 8'
echo "PASS failed layer link keeps the published list and retry succeeds"

browser set viewport 320 568
browser network route '**/qwen2.5-72b.depth.bin' --abort
browser open "$base/?m=qwen2.5-72b&w=characteristically&layer=0"
browser wait --fn 'document.querySelector("output").textContent.includes("Failed") && document.querySelector(".focus.on")?.style.visibility === "visible"'
browser eval '(() => {
  const box = s => document.querySelector(s).getBoundingClientRect();

  const focus = box(".focus");
  if (focus.top < box("#word").bottom || focus.bottom > box("#map").top || focus.right > innerWidth)
    throw Error("Long focus label obscured");
  const q = document.querySelector("#q");
  q.focus();
  if (q.scrollWidth > q.clientWidth) throw Error("Focused word clipped in search");
  q.blur();
})()'
browser click '#tune'
browser eval 'if (document.querySelector("#layer").getBoundingClientRect().width < 90) throw Error("Error collapsed the slider")'
browser press Escape
echo "PASS narrow focus label, search and failed layer track"

browser set viewport 568 320
browser open "$base/?m=qwen2.5-72b&w=telecommunications"
browser wait --fn 'document.querySelector(".focus.on")?.style.visibility === "visible"'
browser eval '(async () => {
  await document.fonts.ready;
  await Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {})));
  const box = s => document.querySelector(s).getBoundingClientRect();
  const pill = box(".focus"), card = box("#word"), map = box("#map");
  if (pill.top < box("#rail").bottom || pill.left < card.right || (pill.right > map.left && pill.bottom > map.top))
    throw Error("Landscape focus label obscured");
})()'
echo "PASS landscape focus clears the model controls, word card and folded map"
