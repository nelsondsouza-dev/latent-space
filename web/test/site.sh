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
for page in explore journey compare learnings; do
  browser open "${base%/}/$page.html" >/dev/null
  browser wait --fn 'document.querySelector("body.ready, #options button, #chart, #pair") !== null' >/dev/null
  browser eval 'if (document.documentElement.dataset.theme !== sessionStorage.getItem("expected")) throw Error("Theme lost")' >/dev/null
  for view in "320 568" "568 320" "320 720" "360 720" "390 844" "768 1024" "1280 850"; do
    read -r width height <<<"$view"
    browser set viewport "$width" "$height" >/dev/null
    browser eval '(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // The coverage check measures final colours after entry fades.
      await Promise.allSettled(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished));
      const brand = document.querySelector(".site-bar .brand");
      if (brand.querySelector("span").textContent.trim() !== "adaptiveweights Latent Space" || brand.getAttribute("aria-label").includes(".com"))
        throw Error("Unexpected header wordmark on "+location.pathname);
      const nav = document.querySelector(".site-bar nav");
      const links = [...nav.querySelectorAll("a")];
      const current = nav.querySelectorAll("[aria-current=page]");
      if (links.map(a=>a.textContent.trim()).join() !== "Map,Journey,Compare,Learnings" ||
          current.length !== 1 || current[0].textContent.trim() !== document.body.dataset.page)
        throw Error("Navigation changed on "+location.pathname);
      const source = document.querySelector(".site-tools .source-link");
      if (source?.href !== "https://github.com/nelsondsouza-dev/latent-space" ||
          !source.textContent.includes("View source on GitHub") || !source.querySelector("svg") ||
          source.target !== "_blank" || !source.relList.contains("noopener") || !source.relList.contains("noreferrer"))
        throw Error("Missing or unsafe repository link on "+location.pathname);
      for (const a of [...links,...document.querySelectorAll(".site-tools > button"),source, ...document.querySelectorAll(".pairs a:not([hidden])")]) {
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
  if [[ "$page" == index ]]; then
    for width in 320 390 629 630; do
      browser set viewport "$width" 844 >/dev/null
      browser focus '#q' >/dev/null
      browser press Tab >/dev/null
      browser eval 'if (!document.activeElement.matches("#rail [aria-current]")) throw Error("Tab skipped the current model at "+innerWidth)' >/dev/null
      browser press Tab >/dev/null
      browser eval 'if (document.activeElement.id!=="tune") throw Error("Tab skipped settings at "+innerWidth)' >/dev/null
      browser press Shift+Tab >/dev/null
      browser eval 'if (!document.activeElement.matches("#rail [aria-current]")) throw Error("Shift+Tab skipped the current model")' >/dev/null
    done
    echo "PASS keyboard access to the model and settings across the mobile breakpoint"
  fi
  echo "PASS $page navigation, source link, theme, rendered contrast, seven viewports"
done
