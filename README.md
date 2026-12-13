# Latent space

An interactive 3D map of about 30,000 English words, placed by the internal activations of open-weight language models. Pick a model and every word moves to where that model puts it, so you can see which concepts different models group alike and which they do not. Live at [adaptiveweights.com](https://adaptiveweights.com).

## How it works

1. **Word list.** The 30,000 most frequent English words (wordfreq) that WordNet knows. Each word gets a category: the WordNet lexicographer file of its most frequent sense (for example `noun.animal`, `verb.motion`).
2. **Activations.** Each word is put in one template sentence, `The word is <word>`. The hidden state at the word's last token is read at every layer, embedding output included.
3. **Layer choice.** For each model, the layer whose nearest words (cosine, leave-one-out, k = 10) best share a WordNet category with the word is used.
4. **Layout.** All models are laid out together with one joint AlignedUMAP fit (3D, cosine), then scaled into one shared frame. A word moves between two models only as far as its neighbourhood changed.
5. **Model map.** Linear CKA between models' chosen layers gives a similarity matrix, and an MDS embedding of it gives a 2D map of the models.
6. **Static page.** A Vite and three.js app loads the word list and model map first and each model's coordinates lazily. There is no backend.

## Run it

### Pipeline (Python 3.12, Poetry)

```
cd pipeline
poetry install --no-root
poetry run python words.py                    # writes cache/words.json
poetry run python extract.py Qwen/Qwen3-0.6B-Base --lab Alibaba --family Qwen --kind base   # one model, writes cache/<slug>/
./run_all.sh                                  # every model in lineup.tsv, one at a time
poetry run python build.py                    # layout, CKA, model map -> ../web/public/data/
poetry run python depth.py                    # per-layer layouts for the depth slider -> ../web/public/data/ (after build.py)
poetry run python check.py                    # validates the written files
```

`extract.py` runs on CPU or a local GPU through `transformers`; it stores activations for every layer, so `cache/` grows with model size. Models too large for a local machine are extracted on a rented GPU: `pipeline/colab/build_notebook.py` writes a Colab notebook (`extract_big.ipynb`) that reduces each model on the GPU and saves a compact folder that `build.py` reads like a local one. See [pipeline/colab/README.md](pipeline/colab/README.md).

`build.py` fits all models in one UMAP run, so its time grows with the number of models.

### Web (bun)

[Bun](https://bun.sh) is required.

```
cd web
bun install
bun run dev         # dev server; needs web/public/data/ from build.py, or run `bun run fake-data` for stand-in data
bun run build       # type-check and bundle to web/dist/
bun run preview
```

## Data files

`build.py` writes `web/public/data/`:

- `words.json`: `{words, category, categories, senses}`; point order is the word order everywhere. `senses[i]` lists the category indices of word i's other WordNet senses (distinct, in sense-frequency order, primary category left out; empty when there are none).
- `models.json`: per model `{id, name, lab, family, kind, params, layer, pos, file, nn}`, the model-to-model similarity matrix, and shared-neighbour counts.
- `<model-id>.bin`: little-endian Int16, `N * 3` values, `int16 / 32767` per coordinate, all models in the same frame.
- `<model-id>.nn.bin` (`nn` in `models.json`): little-endian Uint16, `N * 10`; row i is word i's 10 nearest other words in that model at its chosen layer, nearest first.
- `depth.py` adds `depth: {layers, file, nn}` to each model in `models.json`. `layers` ascends: 8 layers evenly spaced from the first to the last, plus the chosen layer. `<model-id>.depth.bin` (`file`) is little-endian Int16, `D * N * 3`, same scale and frame as `<model-id>.bin`; the chosen layer's step is byte-identical to it. `<model-id>.depth.nn.bin` (`nn`) is little-endian Uint16, `D * N * 10`, the 10 nearest words at each step.

## Layout

```
pipeline/   Python: word list, extraction, layout and similarity build, checks
  colab/    GPU extraction for large models (notebook generator, reduction, checks)
web/        Vite + TypeScript static site (three.js)
  deploy/   Cloudflare Workers settings for the hosted site
```

## Data and licences

- Word frequencies: [wordfreq](https://github.com/rspeer/wordfreq) (code Apache-2.0; data CC BY-SA 4.0).
- Categories: [WordNet](https://wordnet.princeton.edu/) via NLTK (WordNet licence).
- Hidden words: the list in `pipeline/ladder.py` that the game never offers starts from the [LDNOOBW](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) English list (CC BY 4.0).
- Models: each model keeps its own licence, listed on its model card. The activations and layouts here are derived from public model weights. Models in `pipeline/lineup.tsv` and `pipeline/colab/lineup.json` are base, code or reasoning models; some are gated and need accepting their terms on Hugging Face.

## Limitations

- Each word is probed alone in one template sentence, so context-dependent meanings of a word are not separated.
- The template matters about as much as the model. Measured on Llama-3.2-1B, Gemma-3-1B and SmolLM2-1.7B at their chosen layers: a carrier sentence with different wording shares 5.7 to 6.0 of a word's 10 neighbours with the template used here, and the bare word shares 3.3 to 4.3. Two different models share a median of 4.6 (2.5 to 7.5 across all pairs). The overlap between two models moves with the wording too: for the three pairs among these models the mean is 4.3 to 4.7 shared neighbours with the template used here, 4.6 to 4.8 with the other sentence and 3.2 to 3.9 with the bare word, and the order of the three pairs changes between the two sentences. Differences of a few tenths of a neighbour between model pairs are not a ranking. We tested one other sentence and three models.
- The map, the similarity between models, Compare and Journey use one layer per model, chosen by WordNet-category agreement. They depend on that layer, and a different layer would give a different map. The layer slider shows one model's other sampled layers and does not change those figures.
- The 3D layout is a projection of high-dimensional neighbourhoods; distances in it are approximate. UMAP is stochastic, so a re-fit moves words slightly.
- WordNet categories are coarse and the most-frequent-sense rule mislabels some words.

## Before pushing

Enable the local gate once per clone:

```
git config core.hooksPath .githooks
```

Every push then runs `scripts/gate.sh`, which checks the push target, forbidden files, secrets, private content, dependency advisories, lint and security rules, and the build. Only `public` may be pushed, to `main`. Run it by hand with `scripts/gate.sh </dev/null`.

The gate also refuses anything that would add billed Cloudflare compute (Worker code, bindings, Pages Functions) and keeps one gzip budget per bundle entry in `scripts/bundle-budget.txt`.

To build a release artifact, run `scripts/artifact.sh <commit> <out-dir>` (add `--preview` for a disallow-all `robots.txt`). It builds that commit against the real data, checks it, writes only allowlisted files to `<out-dir>` and a sha256 manifest to `<out-dir>.manifest`. It does not deploy.

## Licence

The same terms as [wordfreq](https://github.com/rspeer/wordfreq), which the vocabulary comes from. Copyright 2026 Nelson D'souza.

- **Code** (everything in this repository that is not a data file): Apache License 2.0. See [LICENSE](LICENSE).
- **Data** (the word list, layouts, neighbour lists and research files that the pipeline writes and the site serves under `/data` and `/research`): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (attribution, share-alike). You may share and adapt them, including commercially, if you credit Latent Space (adaptiveweights.com), link the licence, say what you changed, and share what you build from them under the same licence.

The sources listed under "Data and licences" keep their own terms, and so does every model: the activations and layouts are derived from public model weights, and a model's licence may add conditions of its own.
