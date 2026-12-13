#!/usr/bin/env bash
# Run against a built preview. The same navigation must stay usable while the map and game load.
set -euo pipefail
base=${1:-http://127.0.0.1:4173}
browser() { agent-browser --session "site-$$" "$@"; }
trap 'browser close >/dev/null' EXIT

audit=$(cat "$(dirname "$0")/rendered-contrast.js")
browser set viewport 390 844 >/dev/null
browser open "${base%/}/learnings.html" >/dev/null
browser click '#theme' >/dev/null
browser eval 'sessionStorage.setItem("expected", document.documentElement.dataset.theme)' >/dev/null
for page in index journey compare learnings; do
  browser open "${base%/}/$page.html" >/dev/null
  browser wait --fn 'document.querySelector("body.ready, #options button, #chart, #pair") !== null' >/dev/null
  browser eval 'if (document.documentElement.dataset.theme !== sessionStorage.getItem("expected")) throw Error("Theme lost")' >/dev/null
  for view in "320 568" "568 320" "360 720" "390 844" "1280 850"; do
    read -r width height <<<"$view"
    browser set viewport "$width" "$height" >/dev/null
    browser eval '(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // The coverage check measures final colours after entry fades.
      await Promise.allSettled(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished));
      const brand = document.querySelector(".site-bar .brand");
      if (brand.querySelector("span").textContent !== "adaptiveweightsLatent Space" || brand.getAttribute("aria-label").includes(".com"))
        throw Error("Unexpected header wordmark on "+location.pathname);
      const nav = document.querySelector(".site-bar nav");
      const links = [...nav.querySelectorAll("a")];
      const current = nav.querySelectorAll("[aria-current=page]");
      if (links.map(a=>a.textContent.trim()).join() !== "Map,Journey,Compare,Learnings" ||
          current.length !== 1 || current[0].textContent.trim() !== document.body.dataset.page)
        throw Error("Navigation changed on "+location.pathname);
      for (const a of [...links,document.querySelector("#theme")]) {
        const r = a.getBoundingClientRect();
        if (r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth ||
            !a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) throw Error("Unreachable "+a.outerHTML);
      }
      const bar = nav.getBoundingClientRect();
      if(document.body.dataset.page==="Map"){
        const model=document.querySelector("#rail").getBoundingClientRect(),q=document.querySelector("#q").getBoundingClientRect();
        if(model.left<q.right || model.top!==q.top) throw Error("Model strip overlaps search or occupies another row");
      }
      if (innerWidth === 390 && bar.top < innerHeight/2) throw Error("Missing bottom bar");
      for (const el of document.querySelectorAll("#wheel, #ticks, #next, #map, #rail, #q, #tune, #start-trace")) {
        const r = el.getBoundingClientRect();
        if (Math.min(r.bottom,bar.bottom)>Math.max(r.top,bar.top) && Math.min(r.right,bar.right)>Math.max(r.left,bar.left))
          throw Error("Navigation obscures "+el.id+" at "+innerWidth+"x"+innerHeight);
      }
    })()' >/dev/null
    browser eval "$audit" >/dev/null
    browser click '#theme' >/dev/null
    browser eval "$audit" >/dev/null
    browser click '#theme' >/dev/null
  done
  echo "PASS $page navigation, theme, rendered contrast, five viewports"
done
