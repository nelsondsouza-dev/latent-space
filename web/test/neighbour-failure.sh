#!/usr/bin/env bash
# Run against a local preview of the 28-model bundle with agent-browser.
set -euo pipefail
base=${1:-http://127.0.0.1:4173}
browser() { agent-browser --session "neighbour-failure-$$" "$@"; }
trap 'browser close >/dev/null' EXIT

browser network route '**/qwen2.5-72b.nn.bin' --abort
browser open "$base/?m=qwq-32b&w=crane&vs=gemma-3-1b-pt"
browser wait --fn 'document.querySelector("#word h3")?.textContent === "QwQ-32B" && document.querySelector("#word").innerText.includes("2 of")'
browser press ArrowRight
browser wait --fn 'document.querySelector("#cmp [aria-current]")?.textContent === "Qwen2.5-72B"'
browser wait --load networkidle
browser eval '(() => {
  const rail = document.querySelector("#rail [aria-current] b").textContent;
  const card = document.querySelector("#word");
  if (rail !== "Qwen2.5-72B" || !card.innerText.includes("Neighbours unavailable for " + rail)
      || card.querySelector("li") || card.innerText.includes("QwQ-32B") || card.innerText.includes("2 of")
      || document.querySelector(".near.on")) {
    throw new Error("Stale card for " + rail + "\n" + card.innerText);
  }
})()'
echo "PASS Qwen2.5-72B unavailable, previous count, lists and labels cleared"

# A failed request must be retried on the next visit to this model.
browser network unroute '**/qwen2.5-72b.nn.bin'
browser press ArrowLeft
browser wait --fn 'document.querySelector("#word h3")?.textContent === "QwQ-32B"'
browser press ArrowRight
browser wait --fn 'document.querySelector("#word h3")?.textContent === "Qwen2.5-72B" && document.querySelector("#word").innerText.includes("3 of")'
echo "PASS Qwen2.5-72B retry shows 3 of 10 for crane"
