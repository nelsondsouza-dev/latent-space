"""Parity check: build.py from full activations versus build.py from Colab-format folders.

usage (from pipeline/): OMP_NUM_THREADS=4 poetry run python colab/check_build.py <slug> <slug>
Needs cache/<slug>/acts.npy for both. Makes Colab-format folders with core.reduce_model (the same reduction the
notebook runs), then compares build.summarise on both forms, and runs build.py end to end on both in a temp tree.
"""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path.cwd()))
import build
import core

torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", "4")))
slugs = sys.argv[1:3]
words = json.load(open("cache/words.json"))
cat = np.array(words["category"])
tmp = Path(tempfile.mkdtemp(prefix="check-build-"))
for form in ("full", "colab"):
    (tmp / form / "pipeline" / "cache").mkdir(parents=True)
    (tmp / form / "pipeline" / "cache" / "words.json").symlink_to(Path("cache/words.json").resolve())
    for p in ("build.py",):
        (tmp / form / "pipeline" / p).symlink_to(Path(p).resolve())

for s in slugs:
    src = Path("cache") / s
    (tmp / "full/pipeline/cache" / s).symlink_to(src.resolve())
    acts = np.load(src / "acts.npy", mmap_mode="r")
    red = core.reduce_model(
        lambda i, acts=acts: torch.from_numpy(np.ascontiguousarray(acts[:, i])),
        acts.shape[1],
        cat,
        torch.device("cpu"),
        log=lambda *_: None,
    )
    old = json.load(open(src / "meta.json"))
    meta = {
        **old,
        "schema": core.SCHEMA,
        "words_sha": core.words_sha(words),
        "d": red["d"],
        "d_hi": red["d_hi"],
        "layer": red["layer"],
        "accuracy_by_layer": [round(a, 4) for a in red["accuracy_by_layer"]],
        "kept_variance_hi": round(red["kept_variance_hi"], 4),
    }
    core.save_result(tmp / "colab/pipeline/cache" / s, red, meta)

ncat = len(words["categories"])
sha = core.words_sha(words)
out = {}
for form in ("full", "colab"):
    build.CACHE = tmp / form / "pipeline" / "cache"
    out[form] = []
    for s in slugs:
        m = json.load(open(build.CACHE / s / "meta.json"))
        m["id"] = s
        out[form].append(build.summarise(m, cat, ncat, sha))
for i, s in enumerate(slugs):
    (cf, ff, nf), (cc, fc, nc) = out["full"][i], out["colab"][i]
    ov10 = np.mean(build.overlap(nf[:, :10], nc[:, :10]))
    ov100 = np.mean(build.overlap(nf, nc))
    print(
        f"{s}: chosen layer full {int(np.argmax(cf))} colab {int(np.argmax(cc))}; max |accuracy diff| {np.abs(np.array(cf) - np.array(cc)).max():.4f}; "
        f"feature width {ff.shape[1]} vs {fc.shape[1]}; k=10 overlap {ov10:.4f}, k=100 overlap {ov100:.4f}"
    )
c_full = build.linear_cka(out["full"][0][1], out["full"][1][1])
c_colab = build.linear_cka(out["colab"][0][1], out["colab"][1][1])
print(f"CKA between the two models: full {c_full:.5f} colab {c_colab:.5f} difference {abs(c_full - c_colab):.5f}")

for form in ("full", "colab"):
    d = tmp / form / "pipeline"
    (tmp / form / "web/public/data").mkdir(parents=True)
    subprocess.run([sys.executable, "-u", "build.py"], cwd=d, check=True, stdout=open(d / "build.log", "w"), stderr=subprocess.STDOUT)
rf, rc = (json.load(open(tmp / f / "pipeline/cache/report.json")) for f in ("full", "colab"))
for s in slugs:
    print(
        f"{s} layer: full {rf[s]['layer']} colab {rc[s]['layer']}; trustworthiness full {rf[s]['layout_quality']['umap']['trustworthiness']:.4f} colab {rc[s]['layout_quality']['umap']['trustworthiness']:.4f}; "
        f"kNN overlap full {rf[s]['layout_quality']['umap']['knn_overlap']:.4f} colab {rc[s]['layout_quality']['umap']['knn_overlap']:.4f}"
    )
print("movement vs neighbour change, full:", json.dumps(rf["movement_vs_neighbour_change"]))
print("movement vs neighbour change, colab:", json.dumps(rc["movement_vs_neighbour_change"]))
print("report cka full", rf["cka"][0][1], "colab", rc["cka"][0][1], "; tmp tree", tmp)
