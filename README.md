# Latent Space

[Visit the site](https://adaptiveweights.com/) · [Explore the map](https://adaptiveweights.com/explore) · [Compare models](https://adaptiveweights.com/compare) · [Play Journey](https://adaptiveweights.com/journey) · [Read the findings](https://adaptiveweights.com/learnings) · [Watch the four-minute film](https://youtu.be/PQtjtt-FNEM)

**What makes two words neighbours inside a language model?** We gave 28 open-weight models the same 30,000 English words. Latent Space lets you pick a word, see which other words have the most similar internal representations, and check whether a pattern survives a change of model or layer.

## Which is closer to Sicily, *Sicilian* or *sickly*?

[![Two ranked lists for Sicily. DeepSeek ranks sickly first and sicilian second. Gemma ranks sicilian first and sardinia second. Nine words on the left end in ly, compared with one on the right.](docs/sicily.svg)](https://adaptiveweights.com/compare?w=sicily&track=sickly&m=deepseek-r1-distill-llama-70b&vs=gemma-3-27b-pt&version=2ab34876a8bad00b)

[Replay this comparison](https://adaptiveweights.com/compare?w=sicily&track=sickly&m=deepseek-r1-distill-llama-70b&vs=gemma-3-27b-pt&version=2ab34876a8bad00b) and follow **sickly** across all 28 models. Only one puts it in the top ten. In that list, nine words end in **ly**. In Gemma’s list, the only one is *Italy*.

That gives us a clue about spelling. It also gives us a way to test it. [Try July and Italy](https://adaptiveweights.com/learnings) and see whether the pattern holds for other nouns with the same ending. A single list can’t tell us why a model grouped those words together.

## What we learned

**The closest word can look far away.** In Qwen2.5-72B at layer 14, the nearest word to *cat* is *cats*. Sort the same words by straight-line distance in the published 3D coordinates and *cats* comes **8,694th**. This is why selecting a dot reads a separate ranking computed before projection. You can use the picture to find a question and the list to check it.

<details>
<summary>Reproduce both ranks in Python with the published files</summary>

Save [the vocabulary](https://adaptiveweights.com/data/words.json), [the ranks](https://adaptiveweights.com/data/qwen2.5-72b.nn.bin) and [the coordinates](https://adaptiveweights.com/data/qwen2.5-72b.bin) in an empty directory. Run this there with standard Python 3. The result is specific to this fit. Rebuilding the projection can move the points.

```python
import json
import struct
from pathlib import Path

words = json.loads(Path("words.json").read_text())["words"]
cat, cats = words.index("cat"), words.index("cats")
rows = Path("qwen2.5-72b.nn.bin").read_bytes()
nearest = struct.unpack_from("<10H", rows, cat * 20)
print(1 + nearest.index(cats))  # 1

points = list(struct.iter_unpack("<3h", Path("qwen2.5-72b.bin").read_bytes()))

def distance_squared(i):
    return sum((a - b) ** 2 for a, b in zip(points[cat], points[i]))

radius = distance_squared(cats)
print(1 + sum(distance_squared(i) < radius for i in range(len(words)) if i != cat))  # 8694
```

</details>

**A short trip out can be a long trip back.** [Look up *cat*](https://adaptiveweights.com/compare?w=cat&track=car&m=qwen2.5-72b&vs=gemma-3-27b-pt&version=2ab34876a8bad00b) and 19 models put *car* in its top ten. Start from *car* and only 17 include *cat*. The similarity score is symmetric. Each word has different competition for its ten places. [Journey](https://adaptiveweights.com/journey) turns these one-way links into a puzzle. Can you get from one word to another in the fewest hops?

**The wording matters.** On Llama-3.2-1B, Gemma-3-1B and SmolLM2-1.7B, changing the sentence around a word kept an average of 5.7 to 6.0 of its ten neighbours. Removing the sentence kept just 3.3 to 4.3. Even the order of the three model pairs by overlap changed. Treat small differences cautiously.

<details>
<summary>How much did the models agree with one another?</summary>

Across all 28 models, the median pair shared 4.6 neighbours per word at the chosen layers. Pair averages ranged from 2.5 to 7.5. We repeated the comparison with one alternative sentence and with bare words for the three models above.

| Input | Range of pair averages across the three models |
| --- | --- |
| Original sentence | 4.3–4.7 shared neighbours |
| Alternative sentence | 4.6–4.8 |
| Word alone | 3.2–3.9 |

These figures describe how often two models returned the same words. They say nothing about which model would answer a question better.

</details>

## How it works

1. **Measure each word.** [Build the vocabulary](pipeline/words.py) from frequent English words in WordNet. [Run each model](pipeline/extract.py) on `The word is <word>` and save the hidden state at the word’s last token for every layer. Each state is a vector of numbers describing the word in that one context.
2. **Rank before drawing.** [Standardise each feature](pipeline/build.py) across words and rank other words by cosine similarity. For each model, choose the layer where a vote among the ten neighbours most often predicts the word’s WordNet category. This favours a particular taxonomy. A word with several meanings gets the category of its most frequent sense.
3. **Align the maps.** PCA reduces each representation to 50 dimensions. AlignedUMAP fits the 3D layouts together, using word identities to keep them aligned as you switch models. The small map compares entire models using linear CKA, a measure of how similarly they organise the vocabulary, projected into two dimensions with multidimensional scaling.
4. **Serve the question people ask.** The bespoke [WebGL2 `gl.POINTS` map](web/src/gl.ts) renders static assets hosted on Cloudflare without a map backend. [The data loader](web/src/data.ts) loads published coordinates by model and uses HTTP `Range` requests to fetch single depth layers and 20-byte single-word neighbour rows on demand (falling back to full-file reads if a host ignores `Range`). Compare needs one word across every model, so the [build step](web/scripts/build-research.ts) also groups rankings by word. Ten 16-bit IDs across 28 models take 560 bytes per word. One 128-word block is 70 KiB before compression. The browser can fetch that block and the index without loading every map or running a model.

Compare links record the word, tracked neighbour, models and data edition. The [reader](web/src/findings.ts) checks the edition before replaying a finding. “Outside the top ten” leaves the exact rank unknown. Compare and Journey use each model’s default layer. Moving the Map slider changes only the map’s sampled layer.

## Coming next

We’re turning surprising measurements into interactive experiments you can try, break and share.

### Delivered

- ~~**What feels closest to home?** Keep the first word that comes to mind to yourself. Then pick between *family* and *house* and see how Llama and Gemma rank them.~~ Delivered in [Duet](https://adaptiveweights.com/compare#duet=0) across 20 word pairs, all 28 models and private friend comparisons.
- ~~**Single-pair asymmetry, fixed layer traces and sentence tracing.**~~ Delivered across [Learnings](https://adaptiveweights.com/learnings) (*Does it go both ways?* and sampled-layer traces for *sicily*, *italy* and *july*) and the Map (sentence trace, sampled-layer slider, `Pure cloud` mode and downloadable share cards).
- ~~**Browsable static hubs for models, matchups and words.**~~ Delivered as static pages under `/models/`, `/words/`, `/compare` matchups, `llms.txt` and `sitemap.xml` with zero server-side compute.

### Planned on the current 28-model dataset

- **A little lost in Sicily.** Guided interactive opener: guess whether *Sicilian* or *sickly* sits closer to *Sicily*, reveal DeepSeek vs Gemma, check all 28 models and flip the pair to separate spelling clues from causes.
- **The Butter Problem (reinforcement learning sandbox).** Give an agent six moves to reach *sugar* from *milk* in Llama 3.1 70B at layer 13, add a bonus on *butter* to watch reward hacking appear, then cap the bonus to the first visit and compare routes side by side.
- **Daily Disagreement.** A rotating word where two models sharply disagree, with a quick guess prompt and shareable result card.
- **The vanishing neighbourhood.** Which dots around *cat* would you bet are in its top ten? Watch the cloud fade until only the neighbours measured before projection remain.
- **Can you get back?** Take a Journey route like *milk → honey → sugar* into Compare. Reverse each hop, see which models let you retrace the route and share the evidence.
- **The life of a word.** Follow any word-neighbour pair like *bank* and *banker* across a model’s sampled layers in one view. Does *banker* climb steadily through the ranks, or does it slip back down?
- **A poem made of neighbours.** Start with *rain → snow → winter → night → dawn*, a path through Qwen2.5-72B. Choose your own turns and line breaks to make a visual poem someone else can retrace.
- **Agent exploration and cross-model transfer.** Tune how often an agent tries unfamiliar moves in Journey, then move a trained agent onto another model’s graph to see how strategies transfer when moves disappear.
- **Random-walk drift and bridge removal.** Launch multiple random walks from the same word to watch local choices diverge, and remove frequent bridge words to test network robustness.
- **Opposites, outliers and model clustering.** Compare antonym pairs like *high/low* and *big/small* against controls, hunt recurring model outliers and compare clustering by shared neighbours against internal representation similarity (linear CKA).

### Later experiments requiring new measurements

- **Context and word senses.** Run matched sentences to compare the same token across contexts and layers (for example, *bat* as an animal vs sports equipment).
- **Attention inspection.** Record attention weights on real sentences, vary one clue and inspect individual heads without confusing large weights with causal importance.
- **Activation steering and knowledge editing.** Intervene on internal activations or test controlled single-fact edits against paraphrases, related facts and unrelated controls.
- **Learning from preferences.** Collect voluntary choices between routes and compare preference learning against hand-specified rewards.

## Read more

There is a [case study](https://www.nelsondsouza.dev/work/latent-space) of the project, and four articles go into the detail.

1. [Isolating tokenizer bias in a 29-model word probe](https://www.nelsondsouza.dev/writing/isolating-tokenizer-bias-in-a-29-model-word-probe)
2. [Serving 28 models and sampled layers from static files](https://www.nelsondsouza.dev/writing/serving-28-models-from-static-files)
3. [The nearest word to cat came 8,694th](https://www.nelsondsouza.dev/writing/the-nearest-word-to-cat-came-8694th)
4. [Reproducible findings without a backend](https://www.nelsondsouza.dev/writing/reproducible-findings-without-a-backend)

## Run locally

For a fresh clone, use [Bun](https://bun.sh) 1.4.4. This generates a synthetic map on a laptop without downloading model weights. Skip the three fixture commands if you have real data. The synthetic words exercise the interface and file formats only.

```sh
cd web
bun install --frozen-lockfile --ignore-scripts
bun run fake-data
cp -n public/data/fake/models.json public/data/
cp -n public/data/fake/words.json public/data/
bun run dev
```

<details>
<summary>Build real data and inspect the file formats</summary>

Use Python 3.12 and Poetry from the repository root. See the [pipeline guide](pipeline/README.md) for local extraction and [GPU workflow](pipeline/colab/README.md) for larger models. Check each model’s access terms and storage requirements before running the full lineup.

```sh
cd pipeline
poetry install --no-root
poetry run python words.py
./run_all.sh
poetry run python build.py
poetry run python depth.py
poetry run python check.py
```

All files in `web/public/data/` use the same word order. Binary values are little-endian.

| File | Contents |
| --- | --- |
| `words.json` | Vocabulary, primary category and other sense categories |
| `models.json` | Model metadata, chosen layers, filenames, model positions, similarities and shared-neighbour counts |
| `<id>.bin` | Three signed 16-bit coordinates per word, divided by 32,767 on read |
| `<id>.nn.bin` | Ten unsigned 16-bit word IDs per word, nearest first, excluding itself |
| `<id>.depth.bin` and `<id>.depth.nn.bin` | Same layouts and ranks, one block per sampled layer in ascending order, fetched per layer or per word via HTTP `Range` requests. The default step matches the original files. |

From `web/`, run `bun run build` to type-check and bundle, then `bun run preview` to serve the build. [Release packaging](scripts/artifact.sh) checks the real data and writes an allowlisted artifact and SHA-256 manifest without deploying.

</details>

## Contributing

[Run the checks and open a pull request](CONTRIBUTING.md) · [Share a finding](RESEARCH.md) · [Report a vulnerability privately](SECURITY.md)

## Data and licences

- Word frequencies: [wordfreq](https://github.com/rspeer/wordfreq) (code Apache-2.0; data CC BY-SA 4.0). Its upstream credits are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Categories: [WordNet](https://wordnet.princeton.edu/) via NLTK (WordNet licence, reproduced in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- Hidden words: the list in `pipeline/ladder.py` that the game never offers starts from the [LDNOOBW](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) English list (CC BY 4.0).
- Models: each model keeps its own licence, listed on its model card and in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Several are not under a permissive licence: Qwen2.5-72B (Qwen licence), the Llama models (Llama 2, 3.1 and 3.2 community licences; DeepSeek-R1-Distill-Llama-70B is also derived from a Llama 3.3 model) and the Gemma 2 and 3 models (Gemma Terms of Use). The activations and layouts here are derived from public model weights. Models in `pipeline/lineup.tsv` and `pipeline/colab/lineup.json` are base, code or reasoning models; some are gated and need accepting their terms on Hugging Face.
- The [GitHub mark](https://brand.github.com/foundations/logo) belongs to GitHub and links to this repository.

## Licence

The same terms as [wordfreq](https://github.com/rspeer/wordfreq), which the vocabulary comes from. Copyright 2026 [Nelson Dsouza](https://www.nelsondsouza.dev).

- **Code** (everything in this repository that is not a data file or third-party material listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)): Apache License 2.0. See [LICENSE](LICENSE).
- **Data** (the word list, layouts, neighbour lists and research files that the pipeline writes and the site serves under `/data` and `/research`): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (attribution, share-alike). You may share and adapt them, including commercially, if you credit Latent Space (adaptiveweights.com), link the licence, say what you changed, and share what you build from them under the same licence.

The sources listed under "Data and licences" keep their own terms, and so does every model: the activations and layouts are derived from public model weights, and a model's licence may add conditions of its own.
