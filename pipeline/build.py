"""Rebuild web/public/data/ from the cached activations in cache/.

For every cached model: pick the layer with the best leave-one-out kNN category
accuracy, lay the words out in 3D (one joint AlignedUMAP fit, so a word moves between models
only as far as its neighbourhood changed), then compute linear CKA between
models and a 2D model map from it, and the mean number of nearest neighbours each pair of
models shares. Prints the evidence and writes cache/report.json.

Each model also gets DIR/<id>.nn.bin (little-endian Uint16, N * K: the K nearest other words of each
word at the chosen layer, nearest first), named in its models.json entry as "nn".

With --add-neighbours DIR it only adds the shared-neighbour matrix and the nn files to DIR (the layers
are the ones already written in DIR/models.json) and leaves the layout untouched.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path

import numpy as np
import torch
from umap.aligned_umap import AlignedUMAP
from scipy.linalg import orthogonal_procrustes
from scipy.stats import spearmanr
from sklearn.decomposition import PCA
from sklearn.manifold import MDS, trustworthiness

CACHE = Path("cache")
OUT = Path("../web/public/data")
K = 10  # neighbours for accuracy, overlap and neighbour-set change
K_WIDE = 100  # wider neighbour sets, a less noisy measure of neighbourhood change
PCA_DIMS = 50
ALIGNMENT = 1.0  # AlignedUMAP alignment_regularisation, chosen from a measured sweep
TRUST_SAMPLE = 5000


def zscore(x: np.ndarray) -> np.ndarray:
    x = x.astype(np.float32)
    x -= x.mean(0)
    sd = x.std(0)
    return x / np.where(sd > 0, sd, 1)


def unit(x: np.ndarray) -> np.ndarray:
    return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)


def knn(x: np.ndarray, k: int, cosine: bool) -> np.ndarray:
    """Indices of the k nearest other rows, by cosine similarity or Euclidean distance."""
    t = torch.from_numpy(np.ascontiguousarray(x, dtype=np.float32))
    out = []
    for s in range(0, len(t), 2000):
        q = t[s : s + 2000]
        score = q @ t.T if cosine else -torch.cdist(q, t)
        score[torch.arange(len(q)), torch.arange(s, s + len(q))] = -float("inf")
        out.append(score.topk(k, dim=1).indices)
    return torch.cat(out).numpy()


def knn_accuracy(nbrs: np.ndarray, cat: np.ndarray, ncat: int) -> float:
    votes = np.zeros((len(cat), ncat), dtype=np.int32)
    np.add.at(votes, (np.repeat(np.arange(len(cat)), nbrs.shape[1]), cat[nbrs].ravel()), 1)
    return float((votes.argmax(1) == cat).mean())


def overlap(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Per-row |a ∩ b| / k for two [N, k] neighbour index arrays."""
    return np.array([len(set(x) & set(y)) for x, y in zip(a, b, strict=True)]) / a.shape[1]


def shared_neighbours(nbrs: list) -> np.ndarray:
    """[M, M] mean over words of |a ∩ b| / K for each pair of [N, K] neighbour index arrays."""
    out = np.eye(len(nbrs))
    for a in range(len(nbrs)):
        for b in range(a + 1, len(nbrs)):
            same = (nbrs[a][:, :, None] == nbrs[b][:, None, :]).any(2).sum(1)
            out[a, b] = out[b, a] = same.mean() / K
    return out


def chosen_neighbours(m: dict) -> np.ndarray:
    """The K nearest neighbours of every word at the model's chosen layer, as the build computes them."""
    folder = CACHE / m["id"]
    if (folder / "acts.npy").exists():
        acts = np.load(folder / "acts.npy", mmap_mode="r")
        return knn(unit(zscore(acts[:, m["layer"]])), K, cosine=True)
    return np.load(folder / "knn100.npy")[:, :K].astype(np.int64)


def write_atomic(path: Path, data: bytes) -> None:
    """Write to a temporary sibling, then rename into place, so a reader never sees a half-written file."""
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def write_nn(data: Path, model_id: str, nbrs: np.ndarray) -> str:
    """Write the [N, K] neighbour indices as <id>.nn.bin and return its file name."""
    name = f"{model_id}.nn.bin"
    write_atomic(data / name, nbrs.astype("<u2").tobytes())
    return name


def add_neighbours(data: Path) -> None:
    """Add shared_neighbours and the nn files to data/models.json, one model in memory at a time."""
    mj = json.loads((data / "models.json").read_text())
    nbrs = []
    for m in mj["models"]:
        nbrs.append(chosen_neighbours(m))
        m["nn"] = write_nn(data, m["id"], nbrs[-1])
        print(f"{m['id']}: layer {m['layer']}", flush=True)
    mj["shared_neighbours"] = shared_neighbours(nbrs).round(4).tolist()
    write_atomic(data / "models.json", json.dumps(mj).encode())


def linear_cka(x: np.ndarray, y: np.ndarray) -> float:
    x, y = x.astype(np.float64), y.astype(np.float64)
    x -= x.mean(0)
    y -= y.mean(0)
    num = np.linalg.norm(x.T @ y) ** 2
    return float(num / (np.linalg.norm(x.T @ x) * np.linalg.norm(y.T @ y)))


def summarise(m: dict, cat: np.ndarray, ncat: int, sha: str) -> tuple:
    """What the build needs from one model: kNN accuracy per layer, the features of the chosen layer
    (for CKA, layout and trustworthiness) and its K_WIDE nearest neighbours.
    A model extracted here has acts.npy and is reduced now. A model extracted on Colab (colab/core.py)
    carries the reduction already: per-layer accuracy, PCA scores of the chosen layer, exact neighbours.
    Linear CKA and cosine neighbours of PCA scores match the z-scored layer up to the components dropped."""
    folder = CACHE / m["id"]
    if (folder / "acts.npy").exists():
        acts = np.load(folder / "acts.npy", mmap_mode="r")
        curve = [knn_accuracy(knn(unit(zscore(acts[:, i])), K, cosine=True), cat, ncat) for i in range(acts.shape[1])]
        feats = zscore(acts[:, int(np.argmax(curve))])
        return curve, feats, knn(unit(feats), K_WIDE, cosine=True)
    if m.get("words_sha") != sha:
        raise SystemExit(f"{m['id']}: extracted for another word list (words_sha {m.get('words_sha')} != {sha})")
    feats = np.load(folder / "chosen_scores.npy").astype(np.float32)
    return m["accuracy_by_layer"], feats, np.load(folder / "knn100.npy").astype(np.int64)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--models", help="comma-separated model slugs (folder names in cache/); default: every folder")
    ap.add_argument(
        "--add-neighbours",
        nargs="?",
        const=str(OUT),
        metavar="DIR",
        help="only add shared_neighbours and the nn files to DIR (default: the data folder)",
    )
    args = ap.parse_args()
    if args.add_neighbours:
        return add_neighbours(Path(args.add_neighbours))
    words = json.loads((CACHE / "words.json").read_text())
    cat = np.array(words["category"])
    ncat = len(words["categories"])
    sha = hashlib.sha256(json.dumps(words["words"], ensure_ascii=False).encode()).hexdigest()[:16]  # colab/core.words_sha
    metas = sorted((json.loads(p.read_text()) for p in CACHE.glob("*/meta.json")), key=lambda m: (-m["params"], m["id"]))
    if args.models:
        want = args.models.split(",")
        unknown = sorted(set(want) - {m["id"] for m in metas})
        if unknown:
            raise SystemExit(f"unknown model slugs (no cache/<slug>/meta.json): {', '.join(unknown)}")
        metas = [m for m in metas if m["id"] in want]
    settings = {(m.get("template"), m.get("pooling")) for m in metas}
    if len(settings) != 1 or None in next(iter(settings)):
        raise SystemExit(
            f"cached models must all share one (template, pooling), found {sorted(settings, key=str)}; re-extract the odd ones"
        )
    ref = metas[0]  # the largest model is the reference for the movement checks
    report: dict = {"reference": ref["id"], "majority_baseline": float(np.bincount(cat).max() / len(cat))}

    feats, hd_nbrs = {}, {}
    for m in metas:
        curve, feats[m["id"]], hd_nbrs[m["id"]] = summarise(m, cat, ncat, sha)
        m["layer"] = int(np.argmax(curve))
        report[m["id"]] = {"knn_accuracy_by_layer": [round(c, 4) for c in curve], "layer": m["layer"]}
        print(f"{m['id']}: kNN accuracy by layer (chance {report['majority_baseline']:.3f})")
        print("  " + " ".join(f"{c:.3f}" for c in curve), f"\n  chosen layer {m['layer']} of 0..{len(curve) - 1}")

    # 3D layouts: one joint AlignedUMAP fit over all models. Each model gets its own UMAP
    # graph; a penalty (ALIGNMENT) pulls the same word toward the same place in neighbouring
    # models in the list (alignment_window_size 3 each side), so a word moves between layouts
    # only as far as its own neighbourhood changed. Models are listed largest first.
    def align(datasets: list, seed: int = 0) -> list:
        relations = [{i: i for i in range(len(cat))}] * (len(datasets) - 1)
        fit = AlignedUMAP(
            n_components=3,
            n_neighbors=15,
            min_dist=0.1,
            metric="cosine",
            alignment_regularisation=ALIGNMENT,
            random_state=seed,
        ).fit(datasets, relations=relations)
        return fit.embeddings_

    pcs, pca3 = {}, {}
    for m in metas:
        pcs[m["id"]] = PCA(PCA_DIMS, random_state=0).fit_transform(feats[m["id"]])
        pca3[m["id"]] = pcs[m["id"]][:, :3]
    layouts = dict(zip((m["id"] for m in metas), align([pcs[m["id"]] for m in metas]), strict=True))
    # Procrustes-align the PCA baseline to the reference so its movement is comparable.
    for m in metas[1:]:
        a, b = pca3[m["id"]], pca3[ref["id"]]
        r, _ = orthogonal_procrustes(a, b)
        pca3[m["id"]] = a @ r

    # Common frame: every layout is centred on its median and scaled to the same RMS radius
    # (so the cloud does not inflate or shrink on a morph). Then one shared shift and one
    # shared scale fit all clouds together exactly into [-1, 1]^3.
    def centred(lay: np.ndarray) -> np.ndarray:
        lay = lay - np.median(lay, axis=0)
        return lay / np.sqrt((lay**2).sum(1).mean())

    equal = {k: centred(lay) for k, lay in layouts.items()}
    pooled = np.concatenate(list(equal.values()))
    shift = (pooled.min(0) + pooled.max(0)) / 2
    scale = np.abs(pooled - shift).max()
    final = {k: (lay - shift) / scale for k, lay in equal.items()}
    report["rms_radius_by_model"] = {k: float(np.sqrt((lay**2).sum(1).mean())) for k, lay in final.items()}

    # Check 4a: how well do 3D layouts keep the high-dimensional neighbours?
    sample = np.random.default_rng(0).choice(len(cat), TRUST_SAMPLE, replace=False)
    print(f"\n4a neighbour preservation (k={K}); kNN overlap on all words, trustworthiness on {TRUST_SAMPLE}")
    for m in metas:
        i = m["id"]
        row = {}
        for name, lay in (("umap", final[i]), ("pca3", pca3[i])):
            row[name] = {
                "knn_overlap": float(overlap(hd_nbrs[i][:, :K], knn(lay, K, cosine=False)).mean()),
                "trustworthiness": float(trustworthiness(unit(feats[i])[sample], lay[sample], n_neighbors=K)),
            }
        report[i]["layout_quality"] = row
        print(f"  {i}: " + "  ".join(f"{n} overlap {v['knn_overlap']:.3f} trust {v['trustworthiness']:.3f}" for n, v in row.items()))

    # Check 4b: do words that move in 3D have a changed neighbourhood?
    print("\n4b Spearman(movement in 3D, 1 - Jaccard of high-dim neighbour sets) vs reference")
    report["movement_vs_neighbour_change"] = {}
    for m in metas[1:]:
        i, r = m["id"], ref["id"]
        res = {}
        changes = {}
        for k in (K, K_WIDE):
            inter = overlap(hd_nbrs[i][:, :k], hd_nbrs[r][:, :k]) * k
            changes[k] = 1 - inter / (2 * k - inter)
            res[f"mean_neighbour_change_k{k}"] = float(changes[k].mean())
        for name, lays in (("umap", final), ("pca3", pca3)):
            move = np.linalg.norm(lays[i] - lays[r], axis=1)
            res[name] = {f"spearman_k{k}": float(spearmanr(move, changes[k])[0]) for k in changes}
        report["movement_vs_neighbour_change"][f"{i}~{r}"] = res
        print(
            f"  {i}~{r}: mean neighbour change k{K} {res[f'mean_neighbour_change_k{K}']:.3f}, k{K_WIDE} {res[f'mean_neighbour_change_k{K_WIDE}']:.3f}"
        )
        for n in ("umap", "pca3"):
            print(f"    {n}: " + "  ".join(f"rho {k} {v:.3f}" for k, v in res[n].items()))

    # Noise floor, in the same units (3D distance in the final frame): how far do words move when
    # nothing changed? The reference model's own activations fitted jointly against themselves.
    def moved(a: np.ndarray, b: np.ndarray) -> dict:
        d = np.linalg.norm(centred(a) - centred(b), axis=1) / scale
        return {"median": float(np.median(d)), "mean": float(d.mean())}

    twin = align([pcs[ref["id"]], pcs[ref["id"]]])
    report["noise_floor"] = {"self": moved(*twin)}
    report["median_movement_vs_reference"] = {
        m["id"]: float(np.median(np.linalg.norm(final[m["id"]] - final[ref["id"]], axis=1))) for m in metas[1:]
    }
    print(
        "\nnoise floor, model vs itself (3D move):",
        json.dumps(report["noise_floor"]),
        "\nmedian move vs reference:",
        report["median_movement_vs_reference"],
    )

    # Model map: linear CKA between chosen layers, 2D positions by MDS.
    M = len(metas)
    cka = np.eye(M)
    for a in range(M):
        for b in range(a + 1, M):
            cka[a, b] = cka[b, a] = linear_cka(feats[metas[a]["id"]], feats[metas[b]["id"]])
    if M > 1:
        pos = MDS(2, metric="precomputed", n_init=8, random_state=0).fit_transform(1 - cka)
        pos = PCA(2).fit_transform(pos)  # rotate to principal axes: a stable orientation
        pos = pos / max(np.abs(pos).max(), 1e-9)
    else:
        pos = np.zeros((1, 2))
    report["cka"] = cka.round(4).tolist()
    print("\nlinear CKA between chosen layers:", cka.round(4).tolist())

    OUT.mkdir(parents=True, exist_ok=True)
    write_atomic(OUT / "words.json", json.dumps(words).encode())
    models = []
    for m, p in zip(metas, pos, strict=True):
        write_atomic(OUT / f"{m['id']}.bin", np.round(final[m["id"]] * 32767).astype("<i2").tobytes())
        models.append(
            {
                "id": m["id"],
                "name": m["name"],
                "lab": m["lab"],
                "family": m["family"],
                "kind": m["kind"],
                "params": m["params"],
                "layer": m["layer"],
                "pos": [round(float(v), 4) for v in p],
                "file": f"{m['id']}.bin",
                "nn": write_nn(OUT, m["id"], hd_nbrs[m["id"]][:, :K]),
            }
        )
    shared = shared_neighbours([hd_nbrs[m["id"]][:, :K] for m in metas])
    report["shared_neighbours"] = shared.round(4).tolist()
    manifest = {"models": models, "similarity": cka.round(4).tolist(), "shared_neighbours": shared.round(4).tolist()}
    write_atomic(OUT / "models.json", json.dumps(manifest).encode())  # last: it names the files above
    stale = sorted(p.name for p in OUT.glob("*.bin") if p.name not in {e[k] for e in models for k in ("file", "nn")})
    if stale:
        print(f"\nstale files in {OUT}, not listed in models.json (delete before release): {' '.join(stale)}")
    (CACHE / "report.json").write_text(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
