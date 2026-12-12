# colab: large-model extraction

For models that do not fit locally. The notebook runs on a rented GPU, reduces each model there and saves a small folder per model (0.6 to 1.5 GB) that `../build.py` reads in place of `acts.npy`:

- `meta.json` (written last): exact kNN category accuracy per layer, chosen layer, kept variance, timings
- `scores.npy`: fp16 `[layers+1, 30000, 256]`, PCA of the z-scored layer
- `knn10.npy`: uint16 `[layers+1, 30000, 10]`, exact cosine neighbours at every layer
- `chosen_scores.npy`: fp16 `[30000, 2048]`, PCA of the chosen layer
- `knn100.npy`: uint16 `[30000, 100]`, exact neighbours at the chosen layer

`core.py` holds the extraction and reduction (same template and last-token pooling as `../extract.py`), `run.py` the per-model loop, `lineup.json` the models. `build_notebook.py` writes `extract_big.ipynb` from them and from `../cache/words.json`.

```
cd pipeline
poetry run python words.py                       # cache/words.json, embedded in the notebook
poetry run python colab/build_notebook.py        # writes colab/extract_big.ipynb
poetry run python colab/check_local.py           # CPU parity check against cache/smollm2-135m (needs its acts.npy)
poetry run python colab/check_build.py <slug> <slug>   # build.py on full vs reduced folders for two local models
```

Using the notebook:

1. Accept the licences of any gated models on Hugging Face and add a read token as the Colab secret `HF_TOKEN` (or the `HF_TOKEN` environment variable).
2. Upload `extract_big.ipynb` to Colab and pick a GPU runtime with enough memory for the models (see the plan table).
3. In `build_notebook.py`, `RUN` selects which models from `lineup.json` to include (all by default) and `MAX_UNITS` caps compute units per run; regenerate after changing them.
4. Run the cells in order. The smoke test must print `SMOKE OK`; the plan table shows size, load mode and disk fit per model.
5. The last cell loops over the models, skips finished ones, and releases the runtime. After an interruption, rerun the cells in order.
