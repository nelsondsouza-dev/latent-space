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
browser click '#start-trace'
browser click '#trace-example'
browser wait --fn 'document.querySelectorAll(".near.on").length === 5 && document.querySelector("#lines path").getAttribute("d").includes("L")'
browser fill '#sentence' 'rain mistzz city lights'
browser wait --fn 'document.querySelector("#matches").textContent.includes("mistzz") && document.querySelectorAll(".near.on").length === 3'
browser eval '(() => {
  const d=document.querySelector("#lines path").getAttribute("d");
  if (d.replace(/[^ML]/g,"") !== "MML") throw Error("Connected across a missing word");
  if (location.search.includes("rain") || location.search.includes("mistzz") ||
     performance.getEntriesByType("resource").some(r => /rain|mistzz|\.nn\.bin/.test(r.name)))
    throw Error("Unexpected search or text request");
})()'
browser focus '#layer'
browser press Home
browser wait --fn 'document.querySelector("output").textContent === "Layer 0" && document.querySelectorAll(".near.on").length === 3'
browser focus '#end-trace'
browser press ArrowRight
browser wait --fn 'document.querySelector("#rail [aria-current] b").textContent !== "Qwen2.5-72B" && document.querySelectorAll(".near.on").length === 3'
browser press Escape
browser wait --fn 'document.querySelector("#trace").hidden && !document.querySelector("#sentence").value && !document.querySelector(".near.on")'
browser fill '#q' crane
browser press Enter
browser wait --fn 'document.querySelector("#word b").textContent === "crane" && document.querySelectorAll("#word li").length === 10'
echo "PASS local sentence trace, unknown gaps, layer and model change, Escape and single-word search"
