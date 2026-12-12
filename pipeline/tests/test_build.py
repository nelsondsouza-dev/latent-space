"""Unit tests for the pure helpers in build.py. Small random data, CPU only, no model or cache folder."""

import numpy as np
import pytest

import build


def brute_force_knn(x: np.ndarray, k: int, cosine: bool) -> np.ndarray:
    if cosine:
        score = x @ x.T
    else:
        score = -np.linalg.norm(x[:, None] - x[None], axis=2)
    np.fill_diagonal(score, -np.inf)
    return np.argsort(-score, axis=1)[:, :k]


@pytest.mark.parametrize("cosine", [True, False])
def test_knn_matches_brute_force_and_excludes_self(cosine):
    x = np.random.default_rng(0).normal(size=(60, 8)).astype(np.float32)
    if cosine:
        x = build.unit(x)  # knn scores cosine as a dot product, so rows must be unit length
    got = build.knn(x, 5, cosine)
    assert got.shape == (60, 5)
    assert not (got == np.arange(60)[:, None]).any()
    np.testing.assert_array_equal(got, brute_force_knn(x, 5, cosine))


def test_knn_accuracy_counts_the_neighbour_majority():
    cat = np.array([0, 0, 1, 1])
    assert build.knn_accuracy(np.array([[1], [0], [3], [2]]), cat, 2) == 1.0
    assert build.knn_accuracy(np.array([[2], [3], [0], [1]]), cat, 2) == 0.0
    # k=3, six words: only word 3 is outvoted (neighbours 0, 1, 2 are all category 0).
    cat = np.array([0, 0, 0, 1, 1, 1])
    nbrs = np.array([[1, 2, 3], [0, 2, 3], [0, 1, 4], [0, 1, 2], [3, 5, 0], [3, 4, 2]])
    assert build.knn_accuracy(nbrs, cat, 2) == pytest.approx(5 / 6)


def test_overlap_is_per_row_intersection_over_k():
    a = np.array([[1, 2, 3], [4, 5, 6]])
    b = np.array([[3, 2, 9], [7, 8, 9]])
    np.testing.assert_allclose(build.overlap(a, b), [2 / 3, 0])


def test_shared_neighbours_hand_case():
    k = build.K
    a = np.tile(np.arange(k), (2, 1))
    b = np.stack([np.arange(5, 5 + k), np.arange(k)])  # word 0 shares 5 with a, word 1 shares all 10
    got = build.shared_neighbours([a, b])
    np.testing.assert_allclose(got, [[1, 0.75], [0.75, 1]])


def test_shared_neighbours_is_symmetric_with_unit_diagonal():
    rng = np.random.default_rng(1)
    nbrs = [np.stack([rng.permutation(40)[: build.K] for _ in range(30)]) for _ in range(4)]
    got = build.shared_neighbours(nbrs)
    np.testing.assert_array_equal(got, got.T)
    np.testing.assert_array_equal(np.diag(got), np.ones(4))


def test_linear_cka_identity_rotation_scale_and_unrelated():
    rng = np.random.default_rng(2)
    x = rng.normal(size=(200, 16))
    q, _ = np.linalg.qr(rng.normal(size=(16, 16)))
    assert build.linear_cka(x, x) == pytest.approx(1.0)
    assert build.linear_cka(x, 3.7 * x @ q) == pytest.approx(1.0)
    assert build.linear_cka(x, x + 5.0) == pytest.approx(1.0)  # a constant offset is centred away
    unrelated = build.linear_cka(x, rng.normal(size=(200, 16)))
    assert unrelated < 0.2  # measured 0.068 with this seed


def test_zscore_centres_scales_and_tolerates_a_constant_column():
    x = np.random.default_rng(3).normal(5, 3, size=(100, 4))
    x[:, 2] = 7.0
    before = x.copy()
    z = build.zscore(x)
    np.testing.assert_array_equal(x, before)
    np.testing.assert_allclose(z.mean(0), 0, atol=1e-6)
    np.testing.assert_allclose(z.std(0)[[0, 1, 3]], 1, atol=1e-5)
    np.testing.assert_array_equal(z[:, 2], 0)


def test_unit_gives_unit_rows_and_leaves_a_zero_row_zero():
    x = np.array([[3.0, 4.0], [0.0, 0.0], [-1.0, 0.0]])
    u = build.unit(x)
    np.testing.assert_allclose(u, [[0.6, 0.8], [0, 0], [-1, 0]])


def test_write_nn_round_trip(tmp_path):
    nbrs = np.random.default_rng(4).integers(0, 30000, size=(50, build.K))
    name = build.write_nn(tmp_path, "tiny", nbrs)
    assert name == "tiny.nn.bin"
    back = np.fromfile(tmp_path / name, dtype="<u2").reshape(50, build.K)
    np.testing.assert_array_equal(back, nbrs)
    assert [p.name for p in tmp_path.iterdir()] == [name]  # no temporary sibling left behind


def test_write_atomic_replaces_existing_content(tmp_path):
    target = tmp_path / "models.json"
    target.write_bytes(b"old")
    build.write_atomic(target, b"new")
    assert target.read_bytes() == b"new"
    assert [p.name for p in tmp_path.iterdir()] == ["models.json"]
