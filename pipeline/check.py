"""Validate web/public/data/ against the data contract described in README.md."""

import json
from pathlib import Path

import numpy as np

D = Path("../web/public/data")

if not __debug__:
    raise SystemExit("check.py is made of asserts and python -O strips them; run it without -O")


def check_neighbours(nn: np.ndarray, name: str, n: int) -> None:
    """nn: [..., N, 10] neighbour indices; every row 10 distinct other words."""
    assert nn.max() < n, f"{name}: index out of range"
    assert not (nn == np.arange(n)[:, None]).any(), f"{name}: a word is its own neighbour"
    assert (np.sort(nn, axis=-1)[..., 1:] != np.sort(nn, axis=-1)[..., :-1]).all(), f"{name}: duplicate neighbour in a row"


def check_depth(e: dict, raw: np.ndarray, nn: np.ndarray, n: int) -> None:
    """The depth files of one model: ascending layers containing the chosen one, and the chosen step is the published layout."""
    d = e["depth"]
    assert set(d) == {"layers", "file", "nn"}
    layers = d["layers"]
    assert layers == sorted(set(layers)) and e["layer"] in layers and layers[0] >= 0
    pos = np.fromfile(D / d["file"], dtype="<i2")
    assert pos.size == len(layers) * n * 3, f"{d['file']}: {pos.size} != {len(layers) * n * 3}"
    assert pos.min() >= -32767, f"{d['file']}: int16 -32768 is outside [-1, 1]"
    ci = layers.index(e["layer"])
    assert (pos.reshape(len(layers), n * 3)[ci] == raw).all(), f"{d['file']}: chosen step differs from {e['file']}"
    dnn = np.fromfile(D / d["nn"], dtype="<u2")
    assert dnn.size == len(layers) * n * 10, f"{d['nn']}: {dnn.size} != {len(layers) * n * 10}"
    dnn = dnn.reshape(len(layers), n, 10)
    check_neighbours(dnn, d["nn"], n)
    assert (dnn[ci] == nn).all(), f"{d['nn']}: chosen step differs from {e['nn']}"
    print(f"ok depth {e['id']}: layers {layers}")


def main() -> None:
    w = json.loads((D / "words.json").read_text())
    n = len(w["words"])
    assert set(w) == {"words", "category", "categories", "senses"}
    assert len(w["category"]) == n and n > 0
    assert len(set(w["words"])) == n, "duplicate words"
    assert all(wd.isalpha() and wd.islower() for wd in w["words"])
    assert all(0 <= c < len(w["categories"]) for c in w["category"])

    assert len(w["senses"]) == n
    for c, ss in zip(w["category"], w["senses"], strict=True):
        assert all(0 <= j < len(w["categories"]) for j in ss) and c not in ss and len(set(ss)) == len(ss), "bad senses row"

    mj = json.loads((D / "models.json").read_text())
    models, sim = mj["models"], np.array(mj["similarity"])
    m = len(models)
    assert sim.shape == (m, m) and sim.min() >= 0 and sim.max() <= 1 and np.allclose(sim, sim.T)
    assert np.allclose(np.diag(sim), 1, atol=1e-3)
    shared = np.array(mj["shared_neighbours"])
    assert shared.shape == (m, m) and shared.min() >= 0 and shared.max() <= 1 and np.allclose(shared, shared.T)
    assert np.allclose(np.diag(shared), 1)
    neighbours = []
    for e in models:
        assert set(e) - {"depth"} == {"id", "name", "lab", "family", "kind", "params", "layer", "pos", "file", "nn"}
        assert len(e["pos"]) == 2 and all(-1 <= v <= 1 for v in e["pos"])
        assert isinstance(e["params"], int) and isinstance(e["layer"], int)
        raw = np.fromfile(D / e["file"], dtype="<i2")
        assert raw.size == n * 3, f"{e['file']}: {raw.size} != {n * 3}"
        assert raw.min() >= -32767, "int16 -32768 is outside [-1, 1]"
        nn = np.fromfile(D / e["nn"], dtype="<u2")
        assert nn.size == n * 10, f"{e['nn']}: {nn.size} != {n * 10}"
        nn = nn.reshape(n, 10)
        check_neighbours(nn, e["nn"], n)
        neighbours.append(nn)
        if "depth" in e:
            check_depth(e, raw, nn, n)
        print(f"ok {e['file']}: {raw.size * 2} bytes, range [{raw.min() / 32767:.3f}, {raw.max() / 32767:.3f}]")
    # The pair average must describe the lists the word card actually loads.
    # Each row is unique, so each equal pair contributes one shared neighbour.
    for i, left in enumerate(neighbours):
        for j in range(i):
            matches = (left[:, :, None] == neighbours[j][:, None, :]).sum(axis=(1, 2))
            expected = (matches.mean() / left.shape[1]).round(4)  # build.py manifest precision
            assert shared[i, j] == shared[j, i] == expected, (
                f"{models[j]['id']} / {models[i]['id']}: shared_neighbours "
                f"{shared[j, i]} / {shared[i, j]} differs from exported lists ({expected})"
            )
    print(f"ok shared_neighbours: {m * (m - 1) // 2} model pairs")
    print(f"contract ok: {n} words, {len(w['categories'])} categories, {m} models")


if __name__ == "__main__":
    main()
