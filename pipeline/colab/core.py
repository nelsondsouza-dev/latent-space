"""Extraction and reduction for big models. One source: the Colab notebook embeds this file verbatim
(build_notebook.py) and the local checks import it.

Extraction matches ../extract.py: same template, same tokenizer call, same pooling (the state at the word's
last token, every layer, embedding output included). Two changes, both about storage on a GPU box:
the pooled value is stored minus a per-layer, per-feature offset and divided by a per-layer scale (both taken from the
first batch) so neither a large constant offset nor a huge norm can overflow or blur float16; the z-score in the reduction removes the offset anyway.

Reduction, per layer (exactly what ../build.py does before its kNN): z-score every feature over the words,
then
  - exact leave-one-out cosine kNN (k=10) and category accuracy on the full-width z-scores,
  - PCA scores of the z-scores, top d components, as float16.
At the layer with the best accuracy also: PCA top d_hi scores and the exact k=100 neighbours.
"""

import gc
import hashlib
import json
import shutil
import time
from pathlib import Path

import numpy as np
import torch

SCHEMA = 2  # 2: last-token pooling (1 was mean pooling)
TEMPLATE = "The word is {}"
POOLING = "last"
K, K_WIDE = 10, 100
D, D_HI = 256, 2048
MAX_TOKENS, MAX_BATCH = 4096, 512  # padded tokens per forward pass, words per forward pass


def words_sha(words: dict) -> str:
    return hashlib.sha256(json.dumps(words["words"], ensure_ascii=False).encode()).hexdigest()[:16]


# ---------------------------------------------------------------- extraction


def batches(lengths: np.ndarray, max_tokens: int, max_batch: int) -> list:
    """Word indices grouped by similar length; each batch has at most max_tokens padded tokens."""
    order = np.argsort(lengths, kind="stable")
    out, cur = [], []
    for i in order:
        if cur and (len(cur) + 1 > max_batch or (len(cur) + 1) * lengths[i] > max_tokens):
            out.append(np.array(cur))
            cur = []
        cur.append(i)
    out.append(np.array(cur))
    return out


@torch.inference_mode()
def extract(model, tok, words: list, out_path: Path, device, max_tokens=MAX_TOKENS, max_batch=MAX_BATCH, log=print) -> dict:
    """Write out_path (.npy, float16, [layers+1, N, dim], layer-major) and return stats and the offsets."""
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token
    tok.padding_side = "right"
    prefix, suffix = TEMPLATE.split("{}")
    if suffix:
        raise ValueError("TEMPLATE must end with the word placeholder")
    word_start = len(prefix)
    enc = tok([TEMPLATE.format(w) for w in words], return_offsets_mapping=True, add_special_tokens=True)
    lengths = np.array([len(i) for i in enc["input_ids"]])

    def forward(idx):
        T = int(lengths[idx].max())
        ids = torch.full((len(idx), T), tok.pad_token_id)
        att = torch.zeros((len(idx), T), dtype=torch.long)
        last = torch.zeros(len(idx), dtype=torch.long)
        n_span = 0
        for r, i in enumerate(idx):
            n = lengths[i]
            ids[r, :n] = torch.tensor(enc["input_ids"][i])
            att[r, :n] = 1
            span = [t for t, (a, b) in enumerate(enc["offset_mapping"][i]) if b > word_start and a < b]
            last[r] = span[-1]
            n_span += len(span)
        hs = model(input_ids=ids.to(device), attention_mask=att.to(device), output_hidden_states=True).hidden_states
        rows = torch.arange(len(idx), device=device)
        last = last.to(device)
        return torch.stack([h[rows, last].float() for h in hs]), n_span  # [L, B, D] float32

    first = batches(lengths, max_tokens, max_batch)
    probe, _ = forward(first[0][:2])
    n_layers, dim = probe.shape[0], probe.shape[2]
    mm = np.lib.format.open_memmap(out_path, mode="w+", dtype=np.float16, shape=(n_layers, len(words), dim))
    state = {"offset": None, "scale": None, "word_tokens": 0, "ooms": 0}

    def run(idx):
        try:
            pooled, n_span = forward(idx)
        except torch.OutOfMemoryError:
            if len(idx) == 1:
                raise
            state["ooms"] += 1
            torch.cuda.empty_cache()
            h = len(idx) // 2
            run(idx[:h])
            run(idx[h:])
            return
        if state["offset"] is None:
            state["offset"] = pooled.mean(1)  # [L, D]
            # Per-layer scale so the first batch's largest deviation is 2**10: 64x headroom below the float16 maximum
            # (Gemma residual streams reach norms that overflow without it). The z-score in the reduction removes it.
            dev = (pooled - state["offset"][:, None]).abs().amax(dim=(1, 2))
            state["scale"] = (dev / 1024).clamp_min(1e-12)[:, None, None]  # [L, 1, 1]
        full = (pooled - state["offset"][:, None]) / state["scale"]
        out = full.half()
        if not torch.isfinite(out).all():
            raise FloatingPointError(
                f"float16 overflow or NaN in pooled activations (nan {int(full.isnan().sum())}, max abs {float(full.nan_to_num(0).abs().max()):.3g})"
            )
        mm[:, idx, :] = out.cpu().numpy()
        state["word_tokens"] += n_span

    todo = batches(lengths, max_tokens, max_batch)
    t0 = time.perf_counter()
    for b, idx in enumerate(todo):
        run(idx)
        if b % 10 == 0:
            log(f"  extract {b + 1}/{len(todo)} batches, {time.perf_counter() - t0:.0f}s")
    wall = time.perf_counter() - t0
    mm.flush()
    return {
        "layers": n_layers,
        "dim": dim,
        "word_tokens": state["word_tokens"],
        "total_tokens": int(lengths.sum()),
        "extract_seconds": round(wall, 1),
        "tokens_per_s": round(int(lengths.sum()) / wall, 1),
        "ooms_split": state["ooms"],
        "offset": state["offset"].cpu().numpy(),
    }


# ----------------------------------------------------------------- reduction


def zscore(x: torch.Tensor) -> torch.Tensor:
    x = x.float()
    x = x - x.mean(0)
    sd = x.std(0, unbiased=False)
    return x / torch.where(sd > 0, sd, torch.ones_like(sd))


def unit(x: torch.Tensor) -> torch.Tensor:
    return x / x.norm(dim=1, keepdim=True).clamp_min(1e-9)


def knn(u: torch.Tensor, k: int, chunk: int = 2000) -> torch.Tensor:
    """Indices of the k most cosine-similar other rows of unit-norm u."""
    out = []
    for s in range(0, len(u), chunk):
        score = u[s : s + chunk] @ u.T
        score[torch.arange(len(score)), torch.arange(s, s + len(score))] = -float("inf")
        out.append(score.topk(k, dim=1).indices)
    return torch.cat(out)


def knn_accuracy(nbrs: torch.Tensor, cat: torch.Tensor, ncat: int) -> float:
    votes = torch.zeros((len(cat), ncat), device=cat.device)
    votes.scatter_add_(1, cat[nbrs], torch.ones(nbrs.shape, device=cat.device))
    return float((votes.argmax(1) == cat).float().mean())


def pca_scores(z: torch.Tensor, d: int):
    """Top-d principal scores of centred z, and the fraction of total variance they keep."""
    cov = z.T @ z / len(z)
    w, v = torch.linalg.eigh(cov)
    w, v = w[-d:].flip(0), v[:, -d:].flip(1)
    return z @ v, float(w.sum() / cov.diagonal().sum())


def reduce_model(read_layer, n_layers: int, cat: np.ndarray, device, d: int = D, d_hi: int = D_HI, log=print) -> dict:
    """read_layer(l) -> float16 [N, dim] tensor. Returns the arrays that get saved."""
    N, ncat = len(cat), int(cat.max()) + 1
    cat_t = torch.as_tensor(cat, device=device)
    dim = read_layer(0).shape[1]
    d, d_hi = min(d, dim), min(d_hi, dim)
    scores = np.zeros((n_layers, N, d), np.float16)
    knn10 = np.zeros((n_layers, N, K), np.uint16)
    acc, kept = [], []
    t0 = time.perf_counter()
    for i in range(n_layers):
        z = zscore(read_layer(i).to(device))
        nb = knn(unit(z), K)
        acc.append(knn_accuracy(nb, cat_t, ncat))
        knn10[i] = nb.cpu().numpy()
        s, frac = pca_scores(z, d)
        s = s.half()
        if not torch.isfinite(s).all():
            raise FloatingPointError(f"layer {i}: float16 overflow in scores")
        scores[i] = s.cpu().numpy()
        kept.append(frac)
        if i % 10 == 0:
            log(f"  reduce layer {i}/{n_layers - 1} acc {acc[-1]:.3f} kept {frac:.3f} {time.perf_counter() - t0:.0f}s")
    best = int(np.argmax(acc))
    z = zscore(read_layer(best).to(device))
    nb100 = knn(unit(z), K_WIDE).cpu().numpy().astype(np.uint16)
    hi, kept_hi = pca_scores(z, d_hi)
    return {
        "scores": scores,
        "knn10": knn10,
        "knn100": nb100,
        "hi": hi.half().cpu().numpy(),
        "accuracy_by_layer": acc,
        "layer": best,
        "kept_variance_by_layer": kept,
        "kept_variance_hi": kept_hi,
        "d": d,
        "d_hi": d_hi,
        "reduce_seconds": round(time.perf_counter() - t0, 1),
    }


def layer_reader(raw_path: Path):
    raw = np.load(raw_path, mmap_mode="r")
    return raw.shape[0], (lambda i: torch.from_numpy(np.ascontiguousarray(raw[i])))


# ------------------------------------------------------------ one model, end to end


def save_result(out_dir: Path, red: dict, meta: dict) -> None:
    """Write into out_dir; meta.json last, so its presence means the model is finished."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, key in (("scores", "scores"), ("knn10", "knn10"), ("knn100", "knn100"), ("chosen_scores", "hi")):
        np.save(out_dir / f"{name}.npy", red[key])
    tmp = out_dir / "meta.json.tmp"
    tmp.write_text(json.dumps(meta, indent=1))
    tmp.rename(out_dir / "meta.json")


def is_done(out_dir: Path, sha: str) -> bool:
    p = out_dir / "meta.json"
    if not p.exists():
        return False
    m = json.loads(p.read_text())
    return m.get("schema") == SCHEMA and m.get("words_sha") == sha and m.get("d") == D and m.get("d_hi") == D_HI


def free_cuda() -> None:
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def forget(path: Path) -> None:
    shutil.rmtree(path, ignore_errors=True)
