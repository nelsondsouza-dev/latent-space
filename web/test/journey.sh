#!/usr/bin/env bash
# Browser check on a release build with the real word lists.
set -euo pipefail
base=${1:-http://127.0.0.1:4391}
url="${base%/}/journey.html?from=moon&to=ocean&m=mixtral-8x7b-v0.1"
browser() { agent-browser --session "journey-$$" "$@"; }
trap 'browser close >/dev/null' EXIT
# The PNG has a fixed dark sky even when the surrounding page is light.
check_postcard() {
  browser eval 'window.firstCard = document.querySelector("#postcard canvas").toDataURL(); void 0'
  browser press Escape
  browser click '#theme'
  browser click '#score'
  browser eval 'if (document.querySelector("#postcard canvas").toDataURL() !== window.firstCard) throw Error("Page theme changed the postcard")'
  browser press Escape
  browser click '#theme'
}
browser open "$url"
browser wait --fn 'document.querySelectorAll("#options button").length === 10'
for size in "1280 720" "1280 744" "1366 768" "1024 600" "844 390" "780 360" "320 568" "375 667"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser eval '(() => {
    const buttons=[...document.querySelectorAll("#options button,.actions button,#wheel")];
    for (const b of buttons) {
      const r=b.getBoundingClientRect();
      if(r.width<1||r.height<44||r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)
        throw new Error(b.textContent+" outside play area");
    }
  })()'
done
browser click '#hint'
browser press Enter
browser wait --fn 'document.querySelector("#current").textContent === "sky"'
browser eval 'if (document.querySelector("#pulse").childElementCount) throw Error("Unexpected keyboard animation")'
browser click '#undo'
browser click '#options .suggested'
browser wait --fn 'document.querySelector("#pulse.warm .heat .flame")'
browser click '#options [aria-label$=" horizon"]'
browser wait --fn 'document.querySelector("#feedback").innerText.includes("Colder") && document.querySelector("#pulse.cold .frost .needles")'
browser click '#undo'
browser eval 'if (document.querySelector("#pulse").childElementCount) throw Error("Stale effect after Undo")'
echo "PASS flames, frost, keyboard and Undo"
browser reload
browser wait --fn 'document.querySelector("#current").textContent === "sky"'
browser click '#hint'
browser click '#options .suggested'
browser click '#options .goal'
browser wait --fn 'document.querySelector("#stats").textContent.includes("3 hops · 2 hints") && document.querySelector("#contrast").textContent.includes("2 of your 3")'
browser wait --fn 'document.querySelector("#stats").textContent.includes("3 hops · 2 hints · Personal best")'
browser wait --fn 'document.querySelector("#reveal").hidden && document.querySelector("#finish.shortest.celebrate")'
browser click '#score'
browser wait --fn 'document.querySelector("#postcard").open && document.querySelector("#save").download==="journey-moon-ocean.png" && document.querySelector("#save").href.startsWith("blob:")'
check_postcard
browser eval '(() => {
  const next=new URL(document.querySelector("#rematch").href);
  const inspect=new URL(document.querySelector("#break").href);
  if(next.searchParams.get("m")!=="llama-3.1-8b"||inspect.searchParams.get("w")!=="moon")throw new Error("Wrong comparison links");
})()'
echo "PASS layouts, keyboard hint, undo, save, solve and compare"
browser network route '**/mixtral-8x7b-v0.1.nn.bin' --abort
browser reload
browser wait --fn 'document.querySelector("#loading").innerText.includes("unavailable") && document.querySelector("main").hidden'
browser network unroute '**/mixtral-8x7b-v0.1.nn.bin'
browser click '#loading a'
browser wait --fn 'document.querySelector("#result").textContent.includes("Shortest route")'
browser click '#reset'
browser wait --fn 'document.querySelector("#count").textContent === "0 hops"'
echo "PASS failed graph, retry, restored win and replay"
browser eval '(() => {
  for (const word of ["moons","moon","sky","sea","ocean"]) {
    [...document.querySelectorAll("#options button")].find(b => b.lastChild.textContent.trim() === word).click();
  }
})()'
browser wait --fn 'document.querySelector("#finish.celebrate:not(.shortest)") && !document.querySelector("#reveal").hidden'
browser click '#reveal'
browser wait --fn 'document.querySelector("#solution").open && document.querySelector("#optimal").textContent.split(" → ").length === 4'
browser press Escape
browser eval '(() => {
  document.querySelector("#score").click();
  if (!document.querySelector("#postcard").open || document.querySelector("#save").hidden ||
      !document.querySelector("#postcard canvas").getAttribute("aria-label").includes("5 hops"))
    throw Error("Postcard download must be ready when the preview opens");
})()'
check_postcard
browser click '#reset'
echo "PASS shortest and regular celebrations, postcard PNG and regular route reveal"

# The phone hub must fit the whole word, including after a rotation or a restored game.
browser set viewport 390 844
browser open "${base%/}/journey.html?from=cloud&to=lightning&m=smollm2-1.7b"
browser wait --fn 'document.querySelector("#current").textContent === "cloud"'
browser eval '(() => {
  for (const word of ["clouds","cloud","clouds","cloud","clouds","cloud","clouds","rains","rain","downpour"]) {
    const choice = [...document.querySelectorAll("#options button")].find(b => b.lastChild.textContent.trim() === word);
    if (!choice) throw Error("Missing move " + word);
    choice.click();
  }
})()'
browser reload
browser wait --fn 'document.querySelector("#current").textContent === "downpour" && document.querySelector("#count").textContent === "10 hops"'
for size in "390 844" "320 568" "844 390" "1280 720"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser eval '(() => {
    const text = document.createRange();
    text.selectNodeContents(document.querySelector("#current"));
    const hub = document.querySelector("#hub").getBoundingClientRect();
    const rect = text.getBoundingClientRect();
    if (text.getClientRects().length !== 1 || rect.left < hub.left || rect.right > hub.right)
      throw Error("downpour split or overflowed at " + innerWidth);
  })()'
done
echo "PASS downpour stays on one line after ten hops, reload and rotation"
browser focus '#path'
browser press Enter
browser wait --fn 'document.querySelector("#solution").open && document.querySelector("#taken").textContent.split(" → ").length === 11 && document.querySelector("#optimal").hidden'
browser press Escape
browser open "$url&score=4"
browser wait --fn 'document.querySelector("#edition").textContent.includes("target · 4 hops")'
browser click '#hint'
browser click '#options .suggested'
browser wait --fn 'document.querySelector("#feedback.warm") && document.querySelector("#pulse.warm")'
echo "PASS friend target and warm edge feedback"
browser network route '**/llama-3.1-8b.nn.bin' --abort
browser focus '#wheel'
browser press ArrowDown
browser wait --fn 'document.querySelector("#switch-error").textContent.includes("unavailable") && document.activeElement.id === "wheel" && !location.search.includes("&mix=1")'
for size in "320 568" "390 844" "844 390" "820 1180" "1180 820" "1440 900"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser eval '(() => {
    const status = document.querySelector("#switch-error").getBoundingClientRect();
    if (!status.height || status.top < 0 || status.bottom > innerHeight) throw Error("Missing wheel error");
    for (const control of document.querySelectorAll("button,a,#wheel")) {
      const r = control.getBoundingClientRect();
      if (r.width && r.top < status.bottom && r.bottom > status.top && r.left < status.right && r.right > status.left)
        throw Error("Wheel status covers " + control.id);
    }
  })()'
done
browser network unroute '**/llama-3.1-8b.nn.bin'
browser press ArrowDown
browser wait --fn 'location.search.endsWith("&mix=1") && document.querySelector("#wheel [aria-selected=true]").textContent.includes("Llama") && document.querySelector("#current").textContent === "sky"'
browser click '#previous'
browser wait --fn 'document.querySelector("#wheel [aria-selected=true]").textContent.includes("Mixtral")'
browser click '#previous'
browser click '#options button:first-child'
browser click '#previous'
browser reload
browser wait --fn 'document.querySelector("#count").textContent === "2 hops"'
browser click '#undo'
browser wait --fn 'document.querySelector("#wheel [aria-selected=true]").textContent.includes("Llama") && document.querySelector("#current").textContent === "sky"'
browser click '#options .goal'
browser wait --fn 'document.querySelector("#stats").textContent.includes("2 hops · 1 hint · Mixed personal best")'
browser click '#path'
browser wait --fn 'document.querySelector("#reveal").hidden && document.querySelector("#taken").textContent.includes("Mixtral") && document.querySelector("#taken").textContent.includes("Llama")'
browser press Escape
browser click '#today'
browser wait --fn 'document.querySelector("#current").textContent === "sky" && document.querySelector("#wheel [aria-selected=true]").textContent.includes("Mixtral")'
browser click '#resume'
browser wait --fn 'document.querySelector("#stats").textContent.includes("2 hops · 1 hint · Mixed personal best")'
echo "PASS route history, wheel retry, quick return, restore, Undo and independent mixed optimum"

browser open "${base%/}/journey.html?from=robot&to=human&m=llama-3.1-70b"
browser wait --fn 'document.querySelector("#current").textContent === "robot"'
browser click '#options button[aria-label~="robotics"]'
browser click '#options button[aria-label~="electronics"]'
for size in "320 568" "390 844" "568 320" "640 360" "844 390" "820 1180" "1180 820" "1440 900"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser eval '(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (!document.querySelector("#options [aria-label~=telecommunications]")) throw Error("Missing long option");
    for (const b of document.querySelectorAll("#options button")) {
      for (const node of b.childNodes) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect(), pill = b.getBoundingClientRect();
        if (range.getClientRects().length !== 1 || rect.left < pill.left || rect.right > pill.right)
          throw Error("Split rank or option " + b.innerText);
      }
    }
    for (const b of document.querySelectorAll("button, a")) {
      if (b.offsetWidth && Math.min(b.offsetWidth, b.offsetHeight) < 44) throw Error("Small control " + b.id);
    }
    const route = document.querySelector("#path");
    if (route.scrollWidth > route.clientWidth) throw Error("Route text clipped");
  })()'
done
echo "PASS long options and ranks, route summary and touch targets at eight sizes"

browser set viewport 320 568
browser open "${base%/}/journey.html"
for tier in Easy Medium Hard; do
  browser wait --fn "document.querySelector('#edition').textContent.includes('Daily · $tier')"
  browser eval '(() => {
    const find = s => document.querySelector(s);
    for (let step = 0; step < 8 && !find("#board").hidden; step++) {
      find("#hint").click();
      find("#options .goal, #options .suggested").click();
    }
    const advance = find("#advance"), next = new URL(advance.href);
    if (advance.hidden || !advance.offsetWidth || advance.getBoundingClientRect().bottom > innerHeight ||
        !next.searchParams.has("m") || next.searchParams.has("mix") || next.searchParams.has("score"))
      throw Error("Missing or incorrect next level");
    const pair = find("#advance + #next");
    const a = advance.getBoundingClientRect(), b = pair.getBoundingClientRect();
    if (b.left < a.right || b.top !== a.top || b.right > innerWidth || b.width < 44 || b.height < 44 ||
        new URL(pair.href).searchParams.get("from") === find("#from").textContent)
      throw Error("Next pair is missing, misplaced or unchanged");
  })()'
  browser click '#advance'
done
browser wait --fn 'document.querySelector("#edition").textContent.includes("Easy")'
echo "PASS daily ladder and next pair after Hard"

# Without the ladder there is no hidden-word list, so the game must not start.
browser network route '**/ladder-*.json' --abort
browser open "$url"
browser wait --fn 'document.querySelector("#loading").innerText.includes("unavailable") && document.querySelector("main").hidden'
browser eval 'if (document.querySelector("#options button")) throw Error("Played without the ladder")'
browser network unroute '**/ladder-*.json'
echo "PASS ladder unavailable shows retry and no options"

# Compare the controls that exist before and after a switch, including Daily → Original.
check_model_switch() {
  browser open "${base%/}/journey.html?$1"
  browser wait --fn 'document.querySelectorAll("#options button").length === 10'
  if [[ ${2:-} == saved ]]; then
    browser wait --fn 'document.querySelector("#resume").offsetWidth > 0'
  fi
  browser eval 'const selector = "#options button,#hub,.actions button,#ticks,#wheel,#next" + (document.querySelector("#today").hidden ? "" : ",#today");
  window.boxes = () => [...document.querySelectorAll(selector)].map(b => {
    const {x,y,width,height} = b.getBoundingClientRect();
    return [b.id,x,y,width,height];
  }); window.before = JSON.stringify(window.boxes())'
  browser focus '#wheel'
  browser press ArrowDown
  browser wait --fn 'location.search.endsWith("&mix=1")'
  browser eval 'if (window.before !== JSON.stringify(window.boxes())) throw Error("Model switch moved a control at " + innerWidth)'
  if [[ ${2:-} == saved ]]; then
    browser wait --fn 'document.querySelector("#resume").hidden'
  fi
}
for size in "390 844" "844 390" "820 1180" "1180 820" "1440 900" "320 568"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser eval 'localStorage.clear()'
  check_model_switch 'from=weather&to=snow&m=deepseek-r1-distill-llama-70b'
  # Switching without taking a hop saves a mix that no longer needs Resume on re-entry.
  check_model_switch 'from=oil&to=plastic&m=gpt-oss-20b'
  check_model_switch 'from=oil&to=plastic&m=gpt-oss-20b' saved
done
echo "PASS stationary game controls on fresh and saved model switches at six sizes"

# Hidden words make some boards shorter, so a switch on the same word can change how many options there are.
# The board keeps the ten-option layout either way.
check_option_count() {
  browser open "${base%/}/journey.html?from=trash&to=crystal&m=llama-3.1-70b"
  browser wait --fn 'document.querySelectorAll("#options button").length > 0'
  browser click '#options [aria-label~="rubbish"]'
  browser wait --fn 'document.querySelector("#current").textContent === "rubbish"'
  browser eval 'window.spots = () => JSON.stringify(["#hub","#options button","#feedback",".actions","#wheel","#ticks","#next"].map(s => {
    const {x,y} = document.querySelector(s).getBoundingClientRect();
    return [s,x,y];
  })); window.before = window.spots(); window.count = document.querySelectorAll("#options button").length'
  browser focus '#wheel'
  browser press ArrowDown
  browser wait --fn 'location.search.endsWith("&mix=1") && document.querySelectorAll("#options button").length !== window.count && document.querySelector("#current").textContent === "rubbish"'
  browser eval 'if (window.before !== window.spots()) throw Error("More options moved the board at " + innerWidth + ": " + window.spots())'
  browser press ArrowUp
  browser wait --fn 'document.querySelectorAll("#options button").length === window.count'
  browser eval 'if (window.before !== window.spots()) throw Error("Fewer options moved the board at " + innerWidth + ": " + window.spots())'
}
for size in "390 844" "320 568" "844 390" "1280 744"; do
  read -r w h <<<"$size"
  browser set viewport "$w" "$h"
  browser eval 'localStorage.clear()'
  check_option_count
done
echo "PASS board stays put when a switch changes the number of options"

# The wheel has ends: a notch past the first model springs back, one notch moves one model, keys stop at the ends.
browser set viewport 1280 744
browser open "$url"
browser wait --fn 'document.querySelectorAll("#options button").length === 10'
read -r x y < <(browser eval '(() => { const r = document.querySelector("#wheel").getBoundingClientRect(); return `${r.x + r.width / 2} ${r.y + r.height / 2}`; })()' | grep -v -e '---' | tr -d '"')
browser mouse move "$x" "$y"
browser mouse wheel -100
browser wait 800
browser eval 'if (document.querySelector("#wheel [aria-selected=true]").id !== "wheel-0" || location.search.includes("mix=1")) throw Error("Scrolled past the first model")'
browser mouse wheel 100
browser wait --fn 'location.search.endsWith("&mix=1") && document.querySelector("#wheel [aria-selected=true]").id === "wheel-1"'
browser focus '#wheel'
browser press End
browser press ArrowDown
browser wait --fn 'document.querySelector("#wheel [aria-selected=true]") === document.querySelector("#wheel [role=option]:last-child") && !document.querySelector("#switch-error").textContent'
echo "PASS wheel ends, one notch per model and keys at the ends"
