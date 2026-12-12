"""Orchestration for the Colab run: preflight, one model end to end, the loop. Uses core.py."""

import json
import os
import shutil
import time
import traceback
from pathlib import Path

import numpy as np
import torch

import core

# Approximate Colab compute units per hour by GPU (not an official figure). Matched on the GPU name and memory.
RATES = [("RTX PRO 6000", 9.5), ("H100", 18.0), ("A100", None), ("L4", 1.5), ("T4", 1.1)]
A100_RATES = {80: 13.1, 40: 5.3}  # A100 by memory: 80 GB, 40 GB
WEIGHT_FILES = ["*.safetensors", "*.json", "*.model", "*.txt", "*.tiktoken"]
SKIP_FILES = ["consolidated*", "original/*"]  # Mistral and Llama repos ship a second copy of the weights
GPU_RESERVE = 12e9  # bytes of VRAM left free for activations when offloading


def gpu_info() -> dict:
    if not torch.cuda.is_available():
        return {"name": "cpu", "vram": 0, "units_per_hour": 0.0}
    p = torch.cuda.get_device_properties(0)
    gb = round(p.total_memory / 2**30)
    rate = 0.0
    for key, r in RATES:
        if key in p.name:
            rate = A100_RATES[80 if gb > 60 else 40] if r is None else r
    return {"name": p.name, "vram": p.total_memory, "units_per_hour": rate}


def system_info() -> dict:
    g = gpu_info()
    g["ram"] = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    g["disk_free"] = shutil.disk_usage("/content" if Path("/content").exists() else ".").free
    return g


def hub_size(hf_id: str, token: str) -> dict:
    """Download size (only the files we fetch) and parameter count from the Hub, without downloading."""
    from fnmatch import fnmatch

    from huggingface_hub import HfApi

    info = HfApi().model_info(hf_id, files_metadata=True, token=token)
    keep = [
        s
        for s in info.siblings
        if any(fnmatch(s.rfilename, p) for p in WEIGHT_FILES) and not any(fnmatch(s.rfilename, p) for p in SKIP_FILES)
    ]
    return {"download_bytes": sum(s.size or 0 for s in keep), "params": info.safetensors.total if info.safetensors else None}


def choose_mode(params: float, sysi: dict) -> str:
    """bf16 on the GPU if it fits; else bf16 with the overflow in CPU RAM; else 8-bit; else skip."""
    w = 2 * params
    if w * 1.05 + 6e9 <= sysi["vram"]:
        return "bf16"
    if w - (sysi["vram"] - GPU_RESERVE) <= 0.7 * sysi["ram"]:
        return "offload"
    if params * 1.05 + 8e9 <= sysi["vram"]:
        return "int8"
    return "skip"


def load(hf_id: str, mode: str, cache: Path, token: str, sysi: dict, max_memory=None):
    from transformers import AutoModelForCausalLM, BitsAndBytesConfig

    kw = dict(cache_dir=cache, token=token)
    if mode == "cpu":
        return AutoModelForCausalLM.from_pretrained(hf_id, dtype=torch.float32, **kw).eval(), torch.device("cpu")
    if mode == "bf16":
        kw.update(dtype=torch.bfloat16, device_map={"": 0})
    elif mode == "offload":
        mm = max_memory or {0: int(sysi["vram"] - GPU_RESERVE), "cpu": int(0.7 * sysi["ram"])}
        kw.update(dtype=torch.bfloat16, device_map="auto", max_memory=mm)
    elif mode == "int8":
        kw.update(dtype=torch.bfloat16, device_map={"": 0}, quantization_config=BitsAndBytesConfig(load_in_8bit=True))
    return AutoModelForCausalLM.from_pretrained(hf_id, **kw).eval(), torch.device("cuda:0")


def process(
    spec: dict, words: dict, out_root: Path, work: Path, token: str, sysi: dict, mode: str = "auto", max_memory=None, log=print
) -> dict:
    """One model end to end. spec: {hf_id, lab, family, kind}. Returns the meta that was written."""
    from huggingface_hub import snapshot_download
    from transformers import AutoTokenizer

    hf_id = spec["hf_id"]
    sid = hf_id.split("/")[-1].lower()
    out_dir = out_root / sid
    sha = core.words_sha(words)
    t_all = time.perf_counter()
    cache, raw = work / "hf", work / "raw.npy"
    try:
        hub = hub_size(hf_id, token) if mode != "cpu" else {"download_bytes": 0, "params": None}
        if mode == "auto":
            mode = choose_mode(hub["params"], sysi)
            if mode == "skip":
                raise RuntimeError(f"{hf_id}: {hub['params'] / 1e9:.0f}B parameters do not fit {sysi['name']} in bf16, offload or 8-bit")
        log(f"[{sid}] mode {mode}, download {hub['download_bytes'] / 1e9:.1f} GB")

        t = time.perf_counter()
        for attempt in (1, 2, 3):  # Hub 429 / CAS errors are transient; finished files are kept, so a retry resumes
            try:
                snapshot_download(
                    hf_id, cache_dir=cache, token=token, allow_patterns=WEIGHT_FILES, ignore_patterns=SKIP_FILES, max_workers=16
                )
                break
            except Exception as e:
                if attempt == 3:
                    raise
                log(f"[{sid}] download failed ({type(e).__name__}: {str(e)[:120]}), retry {attempt} in 60s")
                time.sleep(60)
        dl_s = time.perf_counter() - t
        dl_bytes = sum(f.stat().st_size for f in cache.rglob("*") if f.is_file() and not f.is_symlink())
        log(f"[{sid}] downloaded {dl_bytes / 1e9:.1f} GB in {dl_s:.0f}s = {dl_bytes / 1e6 / max(dl_s, 1e-9):.0f} MB/s")

        t = time.perf_counter()
        tok = AutoTokenizer.from_pretrained(hf_id, cache_dir=cache, token=token)
        model, device = load(hf_id, mode, cache, token, sysi, max_memory)
        params = model.num_parameters()
        load_s = time.perf_counter() - t
        log(f"[{sid}] loaded in {load_s:.0f}s, {params / 1e9:.2f}B parameters")

        ex = core.extract(model, tok, words["words"], raw, device, log=log)
        log(f"[{sid}] extracted {ex['total_tokens']} tokens in {ex['extract_seconds']}s = {ex['tokens_per_s']} tokens/s")
        del model
        core.free_cuda()
        core.forget(cache)

        n_layers, read = core.layer_reader(raw)
        red = core.reduce_model(
            read, n_layers, np.array(words["category"]), torch.device("cuda" if torch.cuda.is_available() else "cpu"), log=log
        )
        meta = {
            "schema": core.SCHEMA,
            "id": sid,
            "hf_id": hf_id,
            "name": hf_id.split("/")[-1],
            "lab": spec["lab"],
            "family": spec["family"],
            "kind": spec["kind"],
            "params": params,
            "layers": n_layers,
            "dim": ex["dim"],
            "words": len(words["words"]),
            "words_sha": sha,
            "template": core.TEMPLATE,
            "pooling": core.POOLING,
            "d": red["d"],
            "d_hi": red["d_hi"],
            "layer": red["layer"],
            "accuracy_by_layer": [round(a, 4) for a in red["accuracy_by_layer"]],
            "kept_variance_by_layer": [round(a, 4) for a in red["kept_variance_by_layer"]],
            "kept_variance_hi": round(red["kept_variance_hi"], 4),
            "mode": mode,
            "gpu": sysi["name"],
            "word_tokens": ex["word_tokens"],
            "total_tokens": ex["total_tokens"],
            "ooms_split": ex["ooms_split"],
            "download_gb": round(dl_bytes / 1e9, 2),
            "download_seconds": round(dl_s, 1),
            "download_mb_per_s": round(dl_bytes / 1e6 / max(dl_s, 1e-9), 1),
            "load_seconds": round(load_s, 1),
            "extract_seconds": ex["extract_seconds"],
            "tokens_per_s": ex["tokens_per_s"],
            "reduce_seconds": red["reduce_seconds"],
            "torch": torch.__version__,
        }
        meta["total_seconds"] = round(time.perf_counter() - t_all, 1)
        meta["units_estimate"] = round(meta["total_seconds"] / 3600 * sysi["units_per_hour"], 2)
        core.save_result(out_dir, red, meta)
        log(
            f"[{sid}] done in {meta['total_seconds']:.0f}s, about {meta['units_estimate']} units; best layer {meta['layer']} acc {max(meta['accuracy_by_layer']):.3f}"
        )
        return meta
    finally:
        core.free_cuda()
        core.forget(cache)
        raw.unlink(missing_ok=True)


def run_all(models: list, words: dict, out_root: Path, token: str, max_units: float, work: Path = Path("/content/work"), log=print) -> None:
    """Every model not yet finished, in order. Errors are logged and the loop goes on. Stops when max_units is spent."""
    out_root.mkdir(parents=True, exist_ok=True)
    sysi = system_info()
    log(
        f"{sysi['name']}: VRAM {sysi['vram'] / 2**30:.0f} GiB, RAM {sysi['ram'] / 2**30:.0f} GiB, free disk {sysi['disk_free'] / 1e9:.0f} GB, {sysi['units_per_hour']} units/h"
    )
    sha, spent, t0 = core.words_sha(words), 0.0, time.perf_counter()
    history = out_root / "run_log.jsonl"

    def note(**kw):
        with open(history, "a") as f:
            f.write(json.dumps({"time": time.strftime("%Y-%m-%d %H:%M:%S"), "gpu": sysi["name"], **kw}) + "\n")

    for spec in models:
        sid = spec["hf_id"].split("/")[-1].lower()
        if core.is_done(out_root / sid, sha):
            log(f"[{sid}] already done, skipping")
            continue
        spent = (time.perf_counter() - t0) / 3600 * sysi["units_per_hour"]
        if spent >= max_units:
            log(f"stopping: about {spent:.1f} units spent in this run, cap {max_units}")
            break
        try:
            work.mkdir(parents=True, exist_ok=True)
            m = process(spec, words, out_root, work, token, sysi, log=log)
            note(model=sid, ok=True, seconds=m["total_seconds"], units=m["units_estimate"])
        except Exception as e:
            log(f"[{sid}] FAILED: {type(e).__name__}: {e}")
            note(model=sid, ok=False, error=f"{type(e).__name__}: {e}", trace=traceback.format_exc()[-1500:])
        # The exception's traceback keeps the failed model's frames (and its GPU weights) alive; the next model's load
        # then ran out of memory (granite after gemma-3-27b: 51 GiB still held). Drop it before moving on.
        core.free_cuda()
    log(f"finished; about {(time.perf_counter() - t0) / 3600 * sysi['units_per_hour']:.1f} units used in this run")


def preflight(models: list, token: str, bw_mb_s: float, log=print) -> None:
    """Per model: size, mode, fit on disk, and a time and unit estimate from the measured download bandwidth."""
    from huggingface_hub import hf_hub_download

    sysi = system_info()
    log(f"{'model':45s} {'params':>7s} {'dl GB':>6s} {'mode':>8s} {'raw GB':>7s} {'disk':>5s} {'dl min':>6s} {'units dl':>8s}")
    for spec in models:
        h = hub_size(spec["hf_id"], token)
        c = json.load(open(hf_hub_download(spec["hf_id"], "config.json", token=token)))
        c = c.get("text_config", c)
        raw = c["num_hidden_layers"] + 1
        raw_gb = raw * 30000 * c["hidden_size"] * 2 / 1e9
        mode = choose_mode(h["params"], sysi)
        fits = h["download_bytes"] / 1e9 + raw_gb + 10 <= sysi["disk_free"] / 1e9
        dl_min = h["download_bytes"] / 1e6 / bw_mb_s / 60
        log(
            f"{spec['hf_id']:45s} {h['params'] / 1e9:6.1f}B {h['download_bytes'] / 1e9:6.1f} {mode:>8s} {raw_gb:7.1f} {'ok' if fits else 'NO':>5s} {dl_min:6.1f} {dl_min / 60 * sysi['units_per_hour']:8.2f}"
        )
