"""Lay out every depth step of a model in the published frame, for the depth slider.

For each model in DIR/models.json: depth steps are 8 layers evenly spaced from the first to the last layer plus
the model's chosen layer. One AlignedUMAP fit over the steps (same settings as build.py) keeps a word close to
where it was in the adjacent step unless its neighbourhood changed. That layout is mapped onto the published
<id>.bin by a similarity transform of the chosen step, and every word then gets the constant offset that puts
its chosen-step position exactly on the published one, so the chosen step is <id>.bin and each word moves
between steps exactly as AlignedUMAP moved it. The joint layout of build.py is not re-run.

Writes DIR/<id>.depth.bin (little-endian Int16, [D, N, 3], same scale as <id>.bin), DIR/<id>.depth.nn.bin
(little-endian Uint16, [D, N, K]: true K nearest words per step) and a "depth" entry in models.json.
"""

import argparse
import fcntl
import hashlib
import json

import numpy as np
from scipy.linalg import orthogonal_procrustes
from sklearn.decomposition import PCA

from build import ALIGNMENT, CACHE, K, OUT, PCA_DIMS, knn, unit, zscore
import umap
import umap.aligned_umap as aligned_umap
from umap.aligned_umap import AlignedUMAP

STEPS = 8  # evenly spaced layers, first to last, before the chosen layer is added


class GraphOnlyUMAP(umap.UMAP):
    """AlignedUMAP.fit builds a full UMAP per step and keeps only graph_ and the raw data; skip the discarded
    embedding. simplicial_set_embedding zeroes weak edges (< max / n_epochs) of graph_ in place and AlignedUMAP
    reads that graph, so the same pruning is applied here (graphs and embeddings_ verified bit-identical)."""

    def _fit_embed_data(self, X, n_epochs, init, random_state, **kwargs):
        g = self.graph_
        g.data[g.data < g.data.max() / float(n_epochs)] = 0.0
        return np.zeros((X.shape[0], self.n_components), dtype=np.float32), {}


_spectral_layout = aligned_umap.spectral_layout


def _fast_spectral_layout(*args, **kwargs):
    """AlignedUMAP asks for the 0.5.x ARPACK which="SM" solve, which takes minutes to hours on a graph with many
    connected components (gpt2 layer 0, 27 components: 236 s at 22,500 words vs 0.3 s with the 0.6 formulation)."""
    return _spectral_layout(*args, **{**kwargs, "compatibility_layout": False})


def depth_layers(n_layers: int, chosen: int) -> list[int]:
    return sorted({int(i) for i in np.round(np.linspace(0, n_layers - 1, STEPS))} | {chosen})


def step_inputs(m: dict, layers: list[int], sha: str) -> tuple[list, list]:
    """Per step: UMAP input (PCA_DIMS features) and the K nearest other words, as build.py computes them."""
    folder = CACHE / m["id"]
    feats, nbrs = [], []
    if (folder / "acts.npy").exists():
        acts = np.load(folder / "acts.npy", mmap_mode="r")
        if layers[-1] >= acts.shape[1]:
            raise SystemExit(f"{m['id']}: layer {layers[-1]} is not in acts.npy")
        for layer in layers:
            z = zscore(acts[:, layer])
            feats.append(PCA(PCA_DIMS, random_state=0).fit_transform(z))
            nbrs.append(knn(unit(z), K, cosine=True))
        return feats, nbrs
    meta = json.load(open(folder / "meta.json"))
    if meta["words_sha"] != sha:
        raise SystemExit(f"{m['id']}: extracted for another word list")
    scores = np.load(folder / "scores.npy", mmap_mode="r")  # [layers, N, 256], components in variance order
    knn10 = np.load(folder / "knn10.npy", mmap_mode="r")  # [layers, N, K]
    if layers[-1] >= scores.shape[0] or knn10.shape[2] != K:
        raise SystemExit(f"{m['id']}: scores.npy or knn10.npy does not cover layer {layers[-1]} with {K} neighbours")
    for layer in layers:
        feats.append(np.asarray(scores[layer, :, :PCA_DIMS], dtype=np.float32))
        nbrs.append(np.asarray(knn10[layer]).astype(np.int64))
    return feats, nbrs


def similarity(a: np.ndarray, b: np.ndarray):
    """Map x -> s * (x - mean a) @ r + mean b, the rotation, scale and shift that best fit a onto b."""
    ma, mb = a.mean(0), b.mean(0)
    r, _ = orthogonal_procrustes(a - ma, b - mb)
    s = (((a - ma) @ r) * (b - mb)).sum() / ((a - ma) ** 2).sum()
    return lambda x: s * (x - ma) @ r + mb


def depth_model(m: dict, published: np.ndarray, sha: str, n: int) -> tuple[list, np.ndarray, np.ndarray]:
    """Returns the layers, [D, N, 3] int16 positions and [D, N, K] uint16 neighbours of one model."""
    chosen = m["layer"]
    folder = CACHE / m["id"]
    n_layers = (
        np.load(folder / "acts.npy", mmap_mode="r").shape[1]
        if (folder / "acts.npy").exists()
        else json.load(open(folder / "meta.json"))["layers"]
    )
    layers = depth_layers(n_layers, chosen)
    ci = layers.index(chosen)
    feats, nbrs = step_inputs(m, layers, sha)

    pub_nn = np.fromfile(OUT / m["nn"], dtype="<u2").reshape(n, K)
    if not (np.sort(nbrs[ci], 1) == np.sort(pub_nn, 1)).all():
        raise SystemExit(f"{m['id']}: chosen-layer neighbours differ from {m['nn']}")
    nbrs[ci] = pub_nn.astype(np.int64)

    aligned_umap.UMAP = GraphOnlyUMAP
    aligned_umap.spectral_layout = _fast_spectral_layout
    emb = (
        AlignedUMAP(
            n_components=3,
            n_neighbors=15,
            min_dist=0.1,
            metric="cosine",
            alignment_regularisation=ALIGNMENT,
            random_state=0,
        )
        .fit(feats, relations=[{i: i for i in range(n)}] * (len(feats) - 1))
        .embeddings_
    )

    # The published frame: median-centred cloud of a fixed RMS radius (build.py), at the published median.
    median = np.median(published, 0)
    radius = np.sqrt(((published - median) ** 2).sum(1).mean())

    def frame(x: np.ndarray) -> np.ndarray:
        x = x - np.median(x, 0)
        return x / np.sqrt((x**2).sum(1).mean()) * radius + median

    to_published = similarity(emb[ci], published)
    framed = [frame(to_published(e)) for e in emb]
    offset = published - framed[ci]
    pos = np.stack([np.round(np.clip((f + offset) * 32767, -32767, 32767)) for f in framed]).astype("<i2")
    pos[ci] = np.round(published * 32767).astype("<i2")
    return layers, pos, np.stack(nbrs).astype("<u2")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--models", help="comma-separated model ids from models.json; default: all of them")
    args = ap.parse_args()
    words = json.load(open(OUT / "words.json"))
    n = len(words["words"])
    sha = hashlib.sha256(json.dumps(words["words"], ensure_ascii=False).encode()).hexdigest()[:16]
    models = json.load(open(OUT / "models.json"))["models"]
    if args.models:
        want = args.models.split(",")
        unknown = sorted(set(want) - {m["id"] for m in models})
        if unknown:
            raise SystemExit(f"not in models.json: {', '.join(unknown)}")
        models = [m for m in models if m["id"] in want]
    for m in models:
        published = np.fromfile(OUT / m["file"], dtype="<i2").reshape(n, 3).astype(np.float64) / 32767
        layers, pos, nbrs = depth_model(m, published, sha, n)
        entry = {"layers": layers, "file": f"{m['id']}.depth.bin", "nn": f"{m['id']}.depth.nn.bin"}
        (OUT / entry["file"]).write_bytes(pos.tobytes())
        (OUT / entry["nn"]).write_bytes(nbrs.tobytes())
        with open(CACHE / "models.lock", "w") as lock:  # models run in parallel processes; one writer at a time
            fcntl.flock(lock, fcntl.LOCK_EX)
            mj = json.load(open(OUT / "models.json"))
            next(e for e in mj["models"] if e["id"] == m["id"])["depth"] = entry
            json.dump(mj, open(OUT / "models.json.tmp", "w"))
            (OUT / "models.json.tmp").rename(OUT / "models.json")
        clipped = int((np.abs(pos.astype(np.int32)) == 32767).sum())
        print(f"{m['id']}: layers {layers}, {pos.nbytes + nbrs.nbytes} bytes, {clipped} coordinates at the int16 limit", flush=True)


if __name__ == "__main__":
    main()
