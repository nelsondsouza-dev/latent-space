"""Validate web/public/data/ against the data contract described in README.md."""
import json
from pathlib import Path

import numpy as np

D = Path("../web/public/data")


def main() -> None:
    w = json.load(open(D / "words.json"))
    n = len(w["words"])
    assert set(w) == {"words", "category", "categories"}
    assert len(w["category"]) == n and n > 0
    assert len(set(w["words"])) == n, "duplicate words"
    assert all(wd.isalpha() and wd.islower() for wd in w["words"])
    assert all(0 <= c < len(w["categories"]) for c in w["category"])

    mj = json.load(open(D / "models.json"))
    models, sim = mj["models"], np.array(mj["similarity"])
    m = len(models)
    assert sim.shape == (m, m) and sim.min() >= 0 and sim.max() <= 1 and np.allclose(sim, sim.T)
    assert np.allclose(np.diag(sim), 1, atol=1e-3)
    shared = np.array(mj["shared_neighbours"])
    assert shared.shape == (m, m) and shared.min() >= 0 and shared.max() <= 1 and np.allclose(shared, shared.T)
    assert np.allclose(np.diag(shared), 1)
    for e in models:
        assert set(e) == {"id", "name", "lab", "family", "kind", "params", "layer", "pos", "file"}
        assert len(e["pos"]) == 2 and all(-1 <= v <= 1 for v in e["pos"])
        assert isinstance(e["params"], int) and isinstance(e["layer"], int)
        raw = np.fromfile(D / e["file"], dtype="<i2")
        assert raw.size == n * 3, f"{e['file']}: {raw.size} != {n * 3}"
        assert raw.min() >= -32767, "int16 -32768 is outside [-1, 1]"
        print(f"ok {e['file']}: {raw.size * 2} bytes, range [{raw.min() / 32767:.3f}, {raw.max() / 32767:.3f}]")
    print(f"contract ok: {n} words, {len(w['categories'])} categories, {m} models")


if __name__ == "__main__":
    main()
