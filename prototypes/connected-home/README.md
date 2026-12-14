# The way home

One question follows you around the five tabs. If a model lets you walk from home to kitchen, can you retrace your steps?

## Run the prototype

Use the normal locked web dependencies and Chromium from [Contributing](../../CONTRIBUTING.md). This preview also needs a matching **real** dataset and research index in `web/public/data` and `web/public/research`. The small fixtures cannot answer the question. If those files and dependencies live in another checkout, set `WEB_ROOT` to that checkout’s absolute web directory.

From the repository root run `bash prototypes/connected-home/build.sh`. The script exports the web source at `fa29116` into a temporary directory, applies the preview changes there and checks the rankings and TypeScript. The fixed base keeps the experiment reproducible as Journey evolves. If you have a shallow clone, fetch the history through that commit first. Change to the printed preview workspace. Serve only its dist directory.

```sh
python3 -m http.server 14793 --bind 127.0.0.1 --directory dist
```

Open [Home](http://127.0.0.1:14793/?trail=home). The regular Map and Experiments index also have entry points. To run the browser checks, open a second terminal in that preview workspace.

```sh
node test/ui-gate.mjs --full-map
node test/continuity.mjs
```

The first check starts its own temporary server. The second uses the server above or the origin supplied through `BASE_URL`. Both use the existing browser dependencies. The normal site build, deployment and tests are unchanged.

## Try to break the investigation

1. Rotate the 30,000-word Map. Open a label to inspect its actual neighbours. The projection approximates distance. The stored lists decide which steps are allowed.
2. In Journey choose **house**, then **kitchen**. Try pulling kitchen back in Experiments. A prediction button gives the same test without dragging.
3. Follow the break into Compare. For edition `2ab34876a8bad00b`, Phi-4 Mini at layer 6 omits home from house’s ten nearest neighbours. Gemma 3 27B at layer 19 puts it fourth. Reverse the arrow. Phi ranks house second for home.
4. In Learnings check all 28 models, reduce the list to eight, then try to come home. Allow nine. Kitchen can now reach household at rank nine, and household lists home at rank eight. Choose it to see the loop on Map.
5. Open the saved link in a fresh tab. Try Back, reload and any order of tabs. Use the title menu to open the corresponding full tool and the brand link to return. Start over and take **household** on the outward trip for a counterexample.

## Scope and review

- `public/trail.js` owns the investigation, including the step, current direction, comparison model, cutoff and camera. The URL restores a view. Session storage offers a return link in this tab. Only deliberate navigation adds history entries.
- `trail-build.cjs` derives the compact list data and enables the investigation on the five existing page paths. The guided views use the same navigation shell. Full tools retain their own rules. The investigation fixes Phi and its layer so the comparison stays reproducible.
- `shell.patch` adds the preview’s five-tab navigation, Journey links and extended browser checks to a disposable export. The collection and `public/lab` files supply the companion experiments, including the earlier standalone Way Home. These are included to reproduce the integrated preview.
- `check.cjs` verifies the chapter samples. `test/continuity.mjs` checks the investigation against original neighbour files, then exercises browser state and responsive layouts. Model counts describe this collection. A missing entry says only that a word falls outside the stored ten.
- Newsreader Italic is distributed under the [SIL Open Font License](public/lab/newsreader-LICENSE). The preview introduces no new runtime service or package. Generated lists, model exports and build outputs stay local.
