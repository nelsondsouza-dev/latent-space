"""Unit tests for the pure helpers in ladder.py, on tiny synthetic graphs."""

import numpy as np

import ladder


def path_graph(n: int) -> np.ndarray:
    """Word i points at i+1 and i-1 (clamped), so hops between words are |i - j| in the forward direction."""
    rows = np.zeros((n, 2), dtype=np.int64)
    for i in range(n):
        rows[i] = (min(i + 1, n - 1), max(i - 1, 0))
    return rows


def test_bfs_counts_hops_along_directed_moves():
    # 0 -> 1 -> 2 -> 3, and 3 -> 0. Moves are one-way, so the distance from 1 to 0 is 3, not 1.
    rows = np.array([[1, 1], [2, 2], [3, 3], [0, 0]])
    indptr, indices = ladder.reverse_csr(rows)
    assert ladder.bfs_distances(indptr, indices, 0).tolist() == [0, 3, 2, 1]


def test_bfs_marks_unreachable_words():
    rows = np.array([[1, 1], [0, 0], [3, 3], [2, 2]])
    indptr, indices = ladder.reverse_csr(rows)
    assert ladder.bfs_distances(indptr, indices, 0).tolist() == [0, 1, -1, -1]


def test_bfs_restricted_to_allowed_words_takes_the_long_way_or_fails():
    # 0 -> 1 -> 3 and 0 -> 2 -> 4 -> 3. Forbid word 1: the route from 0 to 3 is three hops through 2 and 4.
    rows = np.array([[1, 2], [3, 3], [4, 4], [3, 3], [3, 3]])
    indptr, indices = ladder.reverse_csr(rows)
    assert ladder.bfs_distances(indptr, indices, 3)[0] == 2
    allowed = np.array([True, False, True, True, True])
    assert ladder.bfs_distances(indptr, indices, 3, allowed)[0] == 3
    none = np.array([True, False, False, True, False])
    assert ladder.bfs_distances(indptr, indices, 3, none)[0] == -1


def test_first_moves_counts_neighbours_one_hop_closer():
    # From 0 both 1 and 2 reach 3 in one more hop; 4 is a dead end.
    rows = np.array([[1, 2, 4], [3, 3, 3], [3, 3, 3], [3, 3, 3], [4, 4, 4]])
    indptr, indices = ladder.reverse_csr(rows)
    dist = ladder.bfs_distances(indptr, indices, 3)
    assert ladder.first_moves(rows, dist, np.array([0, 1, 3])).tolist() == [2, 3, 0]


def test_tier_assignment_covers_each_hop_count_once():
    assert [ladder.tier_of(h) for h in range(0, 10)] == [None, None, "easy", "easy", "medium", "medium", "hard", "hard", "hard", None]


def test_same_stem_catches_plurals_and_compounds():
    assert ladder.same_stem("cat", "cats")
    assert ladder.same_stem("rain", "rainbow")
    assert ladder.same_stem("mountain", "mountains")
    assert not ladder.same_stem("cat", "dog")
    assert not ladder.same_stem("bottle", "bottom")


def test_existing_pairs_reads_both_words_of_each_daily_pair():
    src = "const pairs = [\n  ['moon', 'ocean', ['a', 'b']],\n  ['cat', 'lion', ['c']],\n];"
    assert ladder.existing_pairs(src) == {frozenset(("moon", "ocean")), frozenset(("cat", "lion"))}


def test_usage_targets_even_out_and_put_the_low_count_on_scarce_models():
    targets = ladder.usage_targets(10, [5, 1, 9])  # 10 over 3 models: 3, 3, 4
    assert sorted(targets) == [3, 3, 4] and sum(targets) == 10
    assert targets[1] == 3  # the scarcest model is first in line for the lower count


def test_balance_models_gives_each_pair_distinct_models_and_hits_targets():
    eligible = [[0, 1], [0, 1, 2], [1, 2], [0, 2]]
    out = ladder.balance_models(eligible, 3, 2, [3, 3, 2])
    assert out is not None
    assert all(len(set(models)) == 2 and set(models) <= set(allowed) for models, allowed in zip(out, eligible, strict=True))
    assert [sum(m in models for models in out) for m in range(3)] == [3, 3, 2]


def test_balance_models_reports_an_impossible_pool():
    assert ladder.balance_models([[0], [0], [0]], 2, 1, [1, 2]) is None


def test_pick_pairs_skips_reverses_and_overused_endpoints():
    ranked = [{"from": 1, "to": 2}, {"from": 2, "to": 1}, {"from": 1, "to": 3}, {"from": 1, "to": 4}, {"from": 5, "to": 6}]
    uses: ladder.Counter = ladder.Counter()
    chosen = ladder.pick_pairs(ranked, 10, uses, {frozenset((5, 6))})
    assert [(c["from"], c["to"]) for c in chosen] == [
        (1, 2),
        (1, 3),
    ]  # (2,1) is a reverse, (1,4) would use word 1 a third time, (5,6) is taken


def test_hidden_neighbours_become_self_links_and_never_shorten_a_route():
    rows = np.array([[1, 2], [2, 0], [3, 3], [3, 3]], dtype=np.int64)  # 0 -> {1, 2}; 2 -> 3
    shown = ladder.hide_words(rows, np.array([2]))
    assert shown.tolist() == [[1, 0], [1, 0], [3, 3], [3, 3]]
    indptr, indices = ladder.reverse_csr(shown)
    assert ladder.bfs_distances(indptr, indices, 3)[0] == -1
