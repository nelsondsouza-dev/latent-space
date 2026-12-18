"""Deterministic seeded property tests with shrinking for binary data contracts and pipeline invariants."""

from collections.abc import Callable
from typing import TypeVar

import numpy as np

import build
import check
import depth

T = TypeVar("T")

TRIALS = 120


def forall(
    seed: int,
    generate: Callable[[np.random.Generator, int], T],
    check_prop: Callable[[T], None],
    shrink: Callable[[T], list[T]] | None = None,
    trials: int = TRIALS,
) -> None:
    """Run `trials` deterministic generated cases and shrink any counterexample before failing."""
    rng = np.random.default_rng(seed)
    for trial in range(trials):
        case = generate(rng, trial)
        try:
            check_prop(case)
        except AssertionError as exc:
            minimal = case
            last_exc = exc
            if shrink is not None:
                improved = True
                while improved:
                    improved = False
                    for candidate in shrink(minimal):
                        try:
                            check_prop(candidate)
                        except AssertionError as smaller_exc:
                            minimal = candidate
                            last_exc = smaller_exc
                            improved = True
                            break
            raise AssertionError(f"property failed on trial {trial} (shrunk={minimal!r}): {last_exc}") from last_exc


def _shrink_rows_2d(arr: np.ndarray) -> list[np.ndarray]:
    if arr.shape[0] <= 1:
        return []
    mid = arr.shape[0] // 2
    return [arr[:mid], arr[mid:]]


def test_int16_coordinate_quantization_round_trip():
    """Little-endian <i2 quantization preserves [-1, 1] bounds, avoids -32768, stays finite, and bounds error <= 1/32767."""
    edge_values = np.array([-1.0, -0.5, -1e-7, 0.0, 1e-7, 0.5, 1.0], dtype=np.float64)

    def gen(rng: np.random.Generator, trial: int) -> np.ndarray:
        n = 1 if trial == 0 else int(rng.integers(1, 80))
        if trial < 4:
            picks = rng.choice(edge_values, size=(n, 3))
            return picks.astype(np.float64)
        return rng.uniform(-1.0, 1.0, size=(n, 3)).astype(np.float64)

    def prop(coords: np.ndarray) -> None:
        encoded = np.round(np.clip(coords, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()
        assert len(encoded) == coords.size * 2
        raw = np.frombuffer(encoded, dtype="<i2").reshape(coords.shape)
        assert int(raw.min()) >= -32767
        assert int(raw.max()) <= 32767
        restored = raw.astype(np.float64) / 32767.0
        assert np.isfinite(restored).all()
        assert float(restored.min()) >= -1.0
        assert float(restored.max()) <= 1.0
        assert float(np.abs(restored - coords).max()) <= 1.0 / 32767.0 + 1e-12

    forall(101, gen, prop, shrink=_shrink_rows_2d)


def test_int16_quantization_clips_out_of_range_without_overflow():
    """Clipping before <i2 quantization prevents -32768 sentinel and int16 wraparound even for extreme finite inputs."""

    def gen(rng: np.random.Generator, trial: int) -> np.ndarray:
        n = int(rng.integers(1, 40))
        scale = 1.0001 if trial % 2 == 0 else 5.0
        return rng.uniform(-scale, scale, size=(n, 3)).astype(np.float64)

    def prop(coords: np.ndarray) -> None:
        q = np.round(np.clip(coords * 32767.0, -32767.0, 32767.0)).astype("<i2")
        raw = np.frombuffer(q.tobytes(), dtype="<i2").reshape(coords.shape)
        assert int(raw.min()) >= -32767
        assert int(raw.max()) <= 32767
        restored = raw.astype(np.float64) / 32767.0
        assert np.isfinite(restored).all()
        assert -1.0 <= float(restored.min()) <= float(restored.max()) <= 1.0

    forall(102, gen, prop, shrink=_shrink_rows_2d)


def _valid_nn(rng: np.random.Generator, n: int, k: int = build.K) -> np.ndarray:
    rows = np.empty((n, k), dtype=np.int64)
    for i in range(n):
        pool = np.delete(np.arange(n), i)
        rows[i] = rng.choice(pool, size=k, replace=False)
    return rows


def test_uint16_neighbours_contract_accepts_valid_and_rejects_corruptions(tmp_path):
    """check_neighbours accepts valid <u2 [N, 10] arrays and rejects out-of-bounds, self-loops, and duplicates."""

    def gen_case(rng: np.random.Generator, trial: int) -> tuple[int, np.ndarray, int, int, int, int]:
        n = 11 if trial == 0 else int(rng.integers(11, 120))
        nn = _valid_nn(rng, n)
        row = int(rng.integers(0, n))
        col = int(rng.integers(0, build.K))
        other_col = int((col + rng.integers(1, build.K)) % build.K)
        oob = int(rng.integers(n, 65536))
        return n, nn, row, col, other_col, oob

    def assert_rejected(bad: np.ndarray, label: str, n: int) -> None:
        try:
            check.check_neighbours(bad, label, n)
        except AssertionError:
            return
        raise AssertionError(f"expected AssertionError for {label}")

    def prop(case: tuple[int, np.ndarray, int, int, int, int]) -> None:
        n, nn, row, col, other_col, oob = case
        fname = build.write_nn(tmp_path, "prop", nn)
        loaded = np.frombuffer((tmp_path / fname).read_bytes(), dtype="<u2").reshape(n, build.K)
        check.check_neighbours(loaded, "valid", n)

        oob_arr = loaded.copy()
        oob_arr[row, col] = oob
        assert_rejected(oob_arr, "oob", n)

        self_arr = loaded.copy()
        self_arr[row, col] = row
        assert_rejected(self_arr, "self", n)

        dup_arr = loaded.copy()
        dup_arr[row, col] = dup_arr[row, other_col]
        assert_rejected(dup_arr, "dup", n)

    forall(201, gen_case, prop)


def test_uint16_depth_neighbours_contract():
    """check_neighbours validates stacked [D, N, 10] depth neighbour tensors and rejects single-layer corruptions."""

    def gen(rng: np.random.Generator, trial: int) -> tuple[int, np.ndarray, int, int, int, int]:
        d = 1 if trial == 0 else int(rng.integers(2, 6))
        n = 11 if trial == 0 else int(rng.integers(11, 50))
        dnn = np.stack([_valid_nn(rng, n) for _ in range(d)]).astype("<u2")
        layer = int(rng.integers(0, d))
        row = int(rng.integers(0, n))
        col = int(rng.integers(0, build.K))
        return n, dnn, layer, row, col, int((col + 1) % build.K)

    def prop(case: tuple[int, np.ndarray, int, int, int, int]) -> None:
        n, dnn, layer, row, col, other_col = case
        raw = np.frombuffer(dnn.tobytes(), dtype="<u2").reshape(dnn.shape)
        check.check_neighbours(raw, "depth-valid", n)

        bad_self = raw.copy()
        bad_self[layer, row, col] = row
        try:
            check.check_neighbours(bad_self, "depth-self", n)
        except AssertionError:
            pass
        else:
            raise AssertionError("expected AssertionError for depth self-loop")

        bad_dup = raw.copy()
        bad_dup[layer, row, col] = bad_dup[layer, row, other_col]
        try:
            check.check_neighbours(bad_dup, "depth-dup", n)
        except AssertionError:
            pass
        else:
            raise AssertionError("expected AssertionError for depth duplicate")

    forall(202, gen, prop)


def test_shared_neighbours_symmetry_bounds_and_unit_diagonal():
    """build.shared_neighbours is always symmetric, bounded in [0, 1], with exact 1.0 diagonal."""

    def gen(rng: np.random.Generator, trial: int) -> list[np.ndarray]:
        m = 1 if trial == 0 else int(rng.integers(2, 7))
        n = 11 if trial == 0 else int(rng.integers(11, 60))
        return [_valid_nn(rng, n) for _ in range(m)]

    def shrink(nbrs: list[np.ndarray]) -> list[list[np.ndarray]]:
        if len(nbrs) <= 2:
            return []
        return [nbrs[:-1]]

    def prop(nbrs: list[np.ndarray]) -> None:
        shared = build.shared_neighbours(nbrs)
        m = len(nbrs)
        assert shared.shape == (m, m)
        np.testing.assert_array_equal(shared, shared.T)
        assert float(shared.min()) >= 0.0
        assert float(shared.max()) <= 1.0
        np.testing.assert_array_equal(np.diag(shared), np.ones(m))

    forall(301, gen, prop, shrink=shrink)


def test_depth_layers_monotonic_unique_and_includes_chosen():
    """depth.depth_layers produces strictly increasing non-negative indices including 0, chosen, and n_layers - 1."""

    def gen(rng: np.random.Generator, trial: int) -> tuple[int, int]:
        if trial == 0:
            return 1, 0
        n_layers = int(rng.integers(1, 128))
        chosen = 0 if trial == 1 else (n_layers - 1 if trial == 2 else int(rng.integers(0, n_layers)))
        return n_layers, chosen

    def shrink(case: tuple[int, int]) -> list[tuple[int, int]]:
        n_layers, chosen = case
        candidates = []
        if n_layers > 2:
            half = n_layers // 2
            candidates.append((half, min(chosen, half - 1)))
        if chosen > 0:
            candidates.append((n_layers, chosen - 1))
        return candidates

    def prop(case: tuple[int, int]) -> None:
        n_layers, chosen = case
        layers = depth.depth_layers(n_layers, chosen)
        assert len(layers) >= 1
        assert len(layers) <= min(n_layers, depth.STEPS + 1)
        assert layers == sorted(set(layers))
        assert all(a < b for a, b in zip(layers, layers[1:], strict=False))
        assert layers[0] == 0
        assert layers[-1] == n_layers - 1
        assert chosen in layers

    forall(401, gen, prop, shrink=shrink)
