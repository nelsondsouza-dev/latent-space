# pipeline

Python 3.12 with Poetry (torch from the CPU wheel index). Run from this folder.

| file | role |
|---|---|
| `words.py` | builds `cache/words.json`: wordfreq top words that WordNet knows, with WordNet categories |
| `extract.py` | runs one model over the word list, writes `cache/<slug>/acts.npy` (float16, `[words, layers+1, dim]`) and `meta.json` |
| `run_all.sh` | extracts every model in `lineup.tsv` one at a time, skipping finished ones |
| `build.py` | per model picks the layer, then one joint `umap.AlignedUMAP` layout, linear CKA and the 2D model map; writes `../web/public/data/` |
| `check.py` | validates the files `build.py` wrote |
| `colab/` | GPU extraction for large models, see its README |

```
poetry install --no-root
poetry run python words.py
poetry run python extract.py <hf-model-id> --lab "<Lab>" --family <Family> --kind base|reasoning|code|instruct-only
poetry run python build.py     # --models a,b to limit to cache folders; --add-neighbours [DIR] to only add shared neighbours
poetry run python check.py
```

`build.py` reads a model folder in either form: `acts.npy` from `extract.py` (reduced at build time), or the reduced output of the Colab notebook (`meta.json`, `chosen_scores.npy`, `knn100.npy`). Copy Colab model folders into `cache/`. For a model wider than 2048 features, CKA uses a rank-2048 approximation (`kept_variance_hi` in its `meta.json`).
