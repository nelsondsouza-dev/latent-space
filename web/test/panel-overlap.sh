#!/usr/bin/env bash
# Usage: bash web/test/panel-overlap.sh http://127.0.0.1:4391
# 28-model build. Check both collisions and a passing portrait control.
set -euo pipefail
base=${1:-http://127.0.0.1:4391}
browser() { agent-browser --session "compare-layout-$$" "$@"; }
trap 'browser close >/dev/null' EXIT
failed=0
check_view() {
  local width=$1 height=$2 word=$3
  echo "$width×$height $word"
  browser set viewport "$width" "$height" >/dev/null
  browser open "${base%/}/?m=llama-3.2-1b&w=$word&vs=llama-3.1-70b" >/dev/null
  browser wait --fn "document.querySelector('#word b')?.textContent === '$word' && document.querySelectorAll('#word li').length === 20 && document.querySelector('#cmp')?.classList.contains('on')" >/dev/null
  browser wait --load networkidle >/dev/null
  if ! browser eval '(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished.catch(()=>{})));
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const word = box("#word"), panel = box("#cmp"), brand = box(".brand");
    const overlap = (x,y) => Math.min(x.right,y.right) > Math.max(x.left,y.left)
      ? Math.max(0,Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)) : 0;
    const result = {width:innerWidth,height:innerHeight,wordBottom:word.bottom,panelTop:panel.top,
      wordOverlap:overlap(word,panel),brandOverlap:overlap(brand,panel)};
    const heading = document.querySelector("#word b");
    if (heading.scrollWidth > heading.clientWidth || heading.scrollHeight > heading.clientHeight)
      throw new Error("Focused word clipped");
    for (const b of document.querySelectorAll("#word li button")) {
      const range = document.createRange();
      range.selectNodeContents(b);
      const r = range.getBoundingClientRect(), pill = b.getBoundingClientRect();
      if (range.getClientRects().length !== 1 || r.left < pill.left || r.right > pill.right)
        throw new Error("Split or clipped neighbour " + b.textContent);
    }
    for (const target of document.querySelectorAll("#word li button, #word .x, #cmp .x, #q, .about summary, #partner, #rail button, .journey")) {
      const r=target.getBoundingClientRect();
      if (r.height < 44 || r.width < 44) throw new Error("Small target " + target.outerHTML);
    }
    for (const control of ["#rail", "#word", "#depth"]) {
      if (!(Number(getComputedStyle(document.querySelector(control)).zIndex) > 0)) throw new Error(control+" below graph labels");
    }
    const card = document.querySelector("#word");
    if (card.scrollHeight > card.clientHeight + 1) {
      if (!card.classList.contains("more")) throw new Error("Missing scroll cue");
      card.scrollTop = card.scrollHeight;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (card.classList.contains("more") || box("#word li:last-child").bottom > word.bottom + 1)
        throw new Error("Cannot reach end of card");
    }
    if(!word.height || !panel.height || result.wordOverlap || result.brandOverlap)
      throw new Error(JSON.stringify(result));
    const pair = box("#cmp .pair");
    document.querySelector("#word .x").click();
    const after = box("#cmp .pair");
    if (Math.abs(pair.top-after.top) > 1 || (innerHeight > 550 && Math.abs(pair.left-after.left) > 1))
      throw Error("Comparison controls moved after clearing the word");
    if (box("#cmp ol").top < box("#rail").bottom) throw Error("Movers cover the rail");
    return result;
  })()'; then
    failed=1
  fi
}
check_view 1280 720 responsibility
check_view 844 390 life
check_view 844 390 telecommunications
check_view 768 1024 telecommunications
check_view 320 568 telecommunications
check_view 568 320 telecommunication
check_view 375 667 life
exit "$failed"
