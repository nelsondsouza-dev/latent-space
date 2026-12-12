"""Run one model over the word list and cache per-layer word activations.

usage: python extract.py <hf-model-id> [--lab NAME] [--family NAME] [--kind base|reasoning|code|instruct-only] [--limit N]

Each word is placed in TEMPLATE; the word's hidden state is the state at the word's LAST
token (the only position in a causal model that has read the whole word), taken at every
layer (embedding output included).
Writes cache/<slug>/acts.npy (float16, [N, layers+1, dim]) and meta.json.
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

TEMPLATE = "The word is {}"
POOLING = "last"  # last token of the word; mean pooling let the first sub-token pull a word toward its spelling
BATCH = 128


def slug(model_id: str) -> str:
    return model_id.split("/")[-1].lower()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("model_id")
    ap.add_argument("--lab", default=None)
    ap.add_argument("--family", required=True)
    ap.add_argument("--kind", required=True, choices=["base", "reasoning", "code", "instruct-only"])
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--out-dir", default="cache", help="parent of the per-model folder; words.json is always read from cache/")
    args = ap.parse_args()

    words = json.load(open("cache/words.json"))["words"][: args.limit]
    out = Path(args.out_dir) / slug(args.model_id)
    out.mkdir(parents=True, exist_ok=True)

    tok = AutoTokenizer.from_pretrained(args.model_id)
    tok.padding_side = "right"
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token
    model = AutoModelForCausalLM.from_pretrained(args.model_id, dtype=torch.float32).eval()
    params = sum(p.numel() for p in model.parameters())
    n_layers = model.config.num_hidden_layers + 1
    dim = model.config.hidden_size

    prefix, suffix = TEMPLATE.split("{}")
    if suffix:
        raise ValueError("TEMPLATE must end with the word placeholder")
    texts = [TEMPLATE.format(w) for w in words]
    word_start = len(prefix)
    enc = tok(texts, return_offsets_mapping=True, add_special_tokens=True)
    lengths = np.array([len(i) for i in enc["input_ids"]])
    order = np.argsort(lengths)  # batch similar lengths together

    acts = np.zeros((len(words), n_layers, dim), dtype=np.float16)
    n_word_tokens = 0
    t0 = time.perf_counter()
    with torch.inference_mode():
        for s in range(0, len(order), BATCH):
            idx = order[s : s + BATCH]
            T = lengths[idx].max()
            ids = torch.full((len(idx), T), tok.pad_token_id)
            att = torch.zeros((len(idx), T), dtype=torch.long)
            last = torch.zeros(len(idx), dtype=torch.long)
            for r, i in enumerate(idx):
                n = lengths[i]
                ids[r, :n] = torch.tensor(enc["input_ids"][i])
                att[r, :n] = 1
                span = [t for t, (a, b) in enumerate(enc["offset_mapping"][i]) if b > word_start and a < b]
                last[r] = span[-1]
                n_word_tokens += len(span)
            hs = model(input_ids=ids, attention_mask=att, output_hidden_states=True).hidden_states
            rows = torch.arange(len(idx))
            acts[idx] = torch.stack([h[rows, last] for h in hs], dim=1).numpy().astype(np.float16)  # [B, L+1, D]
            if (s // BATCH) % 20 == 0:
                print(f"{s}/{len(order)} {time.perf_counter() - t0:.0f}s", flush=True)
    wall = time.perf_counter() - t0
    if not np.isfinite(acts).all():
        raise FloatingPointError("fp16 overflow or NaN in activations")

    np.save(out / "acts.npy", acts)
    json.dump(
        {
            "id": slug(args.model_id),
            "hf_id": args.model_id,
            "name": args.model_id.split("/")[-1],
            "lab": args.lab or args.model_id.split("/")[0],
            "family": args.family,
            "kind": args.kind,
            "params": params,
            "layers": n_layers,
            "dim": dim,
            "words": len(words),
            "template": TEMPLATE,
            "pooling": POOLING,
            "word_tokens": n_word_tokens,
            "total_tokens": int(lengths.sum()),
            "extract_seconds": round(wall, 1),
            "words_per_s": round(len(words) / wall, 1),
            "tokens_per_s": round(int(lengths.sum()) / wall, 1),
            "threads": torch.get_num_threads(),
        },
        open(out / "meta.json", "w"),
        indent=1,
    )
    print(f"done {wall:.0f}s, {len(words) / wall:.0f} words/s")


if __name__ == "__main__":
    main()
