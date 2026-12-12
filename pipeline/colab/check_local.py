"""Run the Colab extraction path on CPU with a tiny model and compare with ../extract.py's cached activations.

usage (from pipeline/): poetry run python colab/check_local.py [--raw-words N]
Needs cache/smollm2-135m/ from extract.py. Public model, downloaded to a temp dir.
"""

import argparse
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).parent))
import core
import run

HF_ID = "HuggingFaceTB/SmolLM2-135M"
torch.set_num_threads(8)


def cka(x, y):
    x, y = x.double(), y.double()
    x, y = x - x.mean(0), y - y.mean(0)
    return float((x.T @ y).norm() ** 2 / ((x.T @ x).norm() * (y.T @ y).norm()))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw-words", type=int, default=2000)
    args = ap.parse_args()
    words = json.load(open("cache/words.json"))
    cached = np.load("cache/smollm2-135m/acts.npy", mmap_mode="r")  # [N, L, D] from extract.py
    work = Path(tempfile.mkdtemp(prefix="colab-check-"))
    spec = {"hf_id": HF_ID, "lab": "Hugging Face", "family": "SmolLM", "kind": "base"}

    # 1. raw activations: the pooled values after adding the stored offset back, against the cache
    from transformers import AutoModelForCausalLM, AutoTokenizer

    tok = AutoTokenizer.from_pretrained(HF_ID)
    model = AutoModelForCausalLM.from_pretrained(HF_ID, dtype=torch.float32).eval()
    n = args.raw_words
    ex = core.extract(model, tok, words["words"][:n], work / "raw_small.npy", torch.device("cpu"), log=lambda *_: None)
    new = np.load(work / "raw_small.npy").astype(np.float32) + ex["offset"][:, None, :]  # [L, n, D]
    old = np.transpose(np.asarray(cached[:n]), (1, 0, 2)).astype(np.float32)
    rel = np.linalg.norm(new - old, axis=2) / np.linalg.norm(old - old.mean(1, keepdims=True), axis=2)  # per layer, per word
    print(
        f"raw activations, {n} words: relative difference to the deviation from the mean, per word, median over layers "
        f"{np.median(rel):.2e}, worst layer median {np.median(rel, axis=1).max():.2e}, max {rel.max():.2e}"
    )
    print("max |diff| in fp16 units of the cached value:", float(np.abs(new - old).max()), "; cached max |value|", float(np.abs(old).max()))
    del model

    # 2. the whole path, all words: process() writes the files; compare them with reducing the cache the same way
    meta = run.process(spec, words, work / "out", work / "w", None, run.system_info(), mode="cpu")
    out = work / "out" / "smollm2-135m"
    L = cached.shape[1]
    ref = core.reduce_model(
        lambda i: torch.from_numpy(np.ascontiguousarray(cached[:, i])), L, np.array(words["category"]), torch.device("cpu")
    )
    s_new, s_ref = np.load(out / "scores.npy"), ref["scores"]
    k_new, k_ref = np.load(out / "knn10.npy"), ref["knn10"]
    ov = np.array([[len(set(a) & set(b)) / 10 for a, b in zip(k_new[i], k_ref[i], strict=True)] for i in range(L)]).mean(1)
    cs = [cka(torch.from_numpy(s_new[i]).float(), torch.from_numpy(s_ref[i]).float()) for i in range(L)]
    acc_new, acc_ref = np.array(meta["accuracy_by_layer"]), np.array(ref["accuracy_by_layer"])
    print(
        f"kNN accuracy by layer, max |new - cached-reduced| {np.abs(acc_new - acc_ref).max():.4f}; chosen layer new {meta['layer']} cached {ref['layer']}"
    )
    print(f"k=10 neighbour overlap, new vs cached-reduced: mean {ov.mean():.4f}, min over layers {ov.min():.4f}")
    print(f"CKA(new scores, cached scores) per layer: min {min(cs):.6f}, mean {np.mean(cs):.6f}")
    hi_cka = cka(torch.from_numpy(np.load(out / "chosen_scores.npy")).float(), torch.from_numpy(ref["hi"]).float())
    nb100 = np.mean([len(set(a) & set(b)) / 100 for a, b in zip(np.load(out / "knn100.npy"), ref["knn100"], strict=True)])
    print(f"chosen layer: CKA(hi scores new, cached) {hi_cka:.6f}; k=100 overlap {nb100:.4f}")
    print(
        "kept variance at d=256, mean over layers:",
        np.mean(meta["kept_variance_by_layer"]).round(3),
        "; timings",
        {k: meta[k] for k in ("download_seconds", "load_seconds", "extract_seconds", "reduce_seconds")},
    )
    print("output size MB:", round(sum(f.stat().st_size for f in out.iterdir()) / 1e6, 1))


if __name__ == "__main__":
    main()
