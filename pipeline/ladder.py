"""Generate web/src/ladder.json: 30 word pairs in each of three difficulty tiers for the Semantic Journey game.

A pair is a start word and a goal word. Each pair has four variants, one per model; in a variant the shortest
route over that model's 10-nearest-neighbour graph (the optimum) must fall inside the tier's hop range.
Deterministic: the same data and seed give a byte-identical file. Run from pipeline/:  poetry run python ladder.py
The verifier web/scripts/check-ladder.ts re-checks every rule against the real graphs.

The tiers in the committed file were generated on 2026-12-12 before HIDDEN existed and are kept as they are, so
that links to those pairs keep resolving; only the "hidden" list was added to that file. check-ladder.ts verifies
them on the filtered graphs. Running this script now selects on the filtered graphs and replaces some pairs.
"""

import json
import random
import re
import time
from collections import Counter, deque
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "web" / "public" / "data"
OUT = ROOT / "web" / "src" / "ladder.json"
JOURNEY = ROOT / "web" / "src" / "journey.ts"
SIDE = Path(__file__).resolve().parent / "cache" / "ladder-candidates.json"

SEED = 20261212
PER_TIER = 30
VARIANTS = 4
EXTRA_CANDIDATES = 40
MAX_ENDPOINT_USES = 2
NN = 10

# Tier name -> (min hops, max hops, endpoint rank limit). Rank is the index in words.json (frequency order).
TIERS = {"easy": (2, 3, 3000), "medium": (4, 5, 8000), "hard": (6, 8, 8000)}
EASY_ROUTE_RANK = 5000  # easy: some shortest route stays inside the 5,000 most common words
EASY_FIRST_MOVES = 2  # easy: at least this many first moves lie on a shortest route
MAX_RANK = max(t[2] for t in TIERS.values())
UNREACHED = 127  # stored in the int8 distance tables

# Concrete WordNet lexicographer files. A word is an endpoint only if its primary category is one of these.
# Left out on purpose: noun.person (roles, insults, slurs), noun.location (country and city names), noun.group, and every
# abstract noun, verb and adjective category. They give pairs a player cannot picture.
CONCRETE = ("noun.animal", "noun.artifact", "noun.body", "noun.food", "noun.object", "noun.phenomenon", "noun.plant", "noun.substance")

# A word with two or more of these senses (system, result, response, solution) reads as an idea, not a thing.
ABSTRACT = (
    "noun.act",
    "noun.attribute",
    "noun.cognition",
    "noun.communication",
    "noun.event",
    "noun.motive",
    "noun.possession",
    "noun.relation",
    "noun.state",
)
MAX_ABSTRACT_SENSES = 1

# Profanity, slurs, sexual, excretory, drug, weapon and violence words kept out of a family game. The list was built
# by reading every word that passed the other filters; the verifier carries the same list.
BLOCKED = frozenset(
    """
    ass asshole bastard bitch bitches bloody bollocks boob boobs breast breasts butt buttocks clit cock cocaine condom crap cum
    cunt damn dick dildo dyke erection fag faggot feces fetus fuck genital genitals gun guns hell heroin hooker horny jerk kill
    killer knife lust marijuana masturbate meth molest naked nazi negro nigga nigger nipple nipples nude opium orgasm panties
    penis piss porn prick pussy rape rapist semen sex sexy shit slave slut sperm testicle testicles tit tits turd urine uterus vagina
    vomit whore weed bomb bombs rifle pistol corpse cadaver corpses slaughter murder tampon pimp cannabis drug drugs crack opiate
    morphine mushroom mushrooms nude nudity bondage fetish incest pedophile terrorist suicide
    """.split()
)

# Words the game never offers as an option and never uses as an endpoint (the Explorer still shows them). The words are
# exact matches with the LDNOOBW English list (https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words,
# CC BY 4.0), minus ordinary or clinical words, plus inflections and slurs the list misses that were found in the vocabulary.
HIDDEN = frozenset(
    """
    shit fuck fucking ass bitch dick porn rape bullshit asshole pussy cock cum shitty tits anal boobs bastard cunt whore
    bitches horny slut xxx negro hooker orgasm pornography nigga rapist motherfucker pissing raping faggot tit cocks
    masturbation boob dildo incest porno blowjob nigger threesome fag masturbating pedophile twat orgy titties boner
    masturbate clit bollocks coon fingering titty sodomy wank ejaculation smut humping paedophile arsehole sexy erotic kinky
    bondage lolita busty arse asses assholes bastards bitching bitchy boobies cunts dickhead dicks dumbass jackass faggots
    fags fucked fucker fuckers fucks goddamn goddamned motherfuckers niggas niggers negroes piss pissed pisses pornographic
    raped rapes rapists retard retards retarded shite shithead shits shitting sluts wanker whores hookers orgasms orgies
    pedophiles pedophilia pussies molestation molested dyke dykes jap wop blowjobs douche bugger fanny erotica
    """.split()
)

# Not recognisable or not a picture-able thing, found by reading every word that passed the filters above: first names and
# place names, irregular plurals, inflected verbs, adjectives, and vague, digital or violent terms the sense filter missed.
VAGUE = frozenset(
    """
    john europe trump africa mike ben max sam asia pacific jordan alexander columbia atlantic cambridge jean wisconsin maria billy robin
    jonathan arsenal harvard ontario benjamin cole costa brad murphy caribbean lucy logan hudson marc sierra chad cox dale chen col
    delaware mac cam derby nova holly sole stole sang shook spoke felt led till can must active casting stopping generic facial grinding
    modeling launches packing facing hanging recording starter lighter shooter holder receiver cleaner filling load assembly serving
    helping spam coke dope pee arc libraries glasses dresses dishes buses wolves teeth mice skies beaches factories potatoes tomatoes
    watches clothes female solid binary vintage acoustic mini auto material product agent segment spectrum fraction layer platform
    portal hub outlet cricket gig idol bullet ammunition artillery cannon missile bomber trigger weapon liquor cigarette tobacco
    alcohol poison underwear cocktail champagne covering surface housing equipment stick landing mine terminal panel
    """.split()
)

# Pairs the generator tries first for a tier, in this order. Each is kept only if it passes every rule for that tier.
PREFERRED = {
    "easy": (("weather", "snow"), ("milk", "sugar"), ("fruit", "tree")),
    "medium": (("oil", "plastic"), ("factory", "clothing"), ("diet", "candy")),
    "hard": (("trash", "crystal"), ("palace", "laser"), ("pit", "universe"), ("snow", "ray")),
}

# Same-stem words (cat/cats, rain/rainbow) make a dull pair: reject a shared prefix this long, or one word starting the other.
STEM_PREFIX = 5


def existing_pairs(source: str) -> set[frozenset[str]]:
    """The daily-game pairs listed in journey.ts as ['from', 'to', [...models]]. Either orientation is off limits to the ladder."""
    return {frozenset(m) for m in re.findall(r"\[\s*'([a-z]+)',\s*'([a-z]+)',\s*\[", source)}


def endpoint_failure(i: int, words, vocab, category, categories, senses) -> str | None:
    """Why word i cannot be an endpoint, or None when it can: one lowercase alphabetic word of 3 to 10 letters from a concrete noun category."""
    w = words[i]
    if not (w.isascii() and w.isalpha() and w.islower() and 3 <= len(w) <= 10):
        return "shape"
    if categories[category[i]] not in CONCRETE:
        return f"category {categories[category[i]]}"
    if w in BLOCKED or w in HIDDEN:
        return "block list"
    if w in VAGUE:
        return "vague list"
    if sum(categories[j] in ABSTRACT for j in senses[i]) > MAX_ABSTRACT_SENSES:
        return "abstract senses " + ",".join(categories[j] for j in senses[i] if categories[j] in ABSTRACT)
    if w.endswith("s") and w[:-1] in vocab:  # a plural of a more basic word
        return "plural"
    return None


def endpoint_words(words: list[str], category: list[int], categories: list[str], senses: list[list[int]]) -> list[int]:
    """Indices of recognisable concrete endpoints among the MAX_RANK most common words."""
    vocab = set(words)
    return [i for i in range(min(MAX_RANK, len(words))) if endpoint_failure(i, words, vocab, category, categories, senses) is None]


def same_stem(a: str, b: str) -> bool:
    if a.startswith(b) or b.startswith(a):
        return True
    n = 0
    for x, y in zip(a, b, strict=False):
        if x != y:
            break
        n += 1
    return n >= STEM_PREFIX


def reverse_csr(rows: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Predecessor lists: for each word v, every u whose neighbour list contains v. Returns (indptr, indices)."""
    n = rows.shape[0]
    src = np.repeat(np.arange(n, dtype=np.int64), rows.shape[1])
    dst = rows.reshape(-1).astype(np.int64)
    order = np.argsort(dst, kind="stable")
    indptr = np.zeros(n + 1, dtype=np.int64)
    np.cumsum(np.bincount(dst, minlength=n), out=indptr[1:])
    return indptr, src[order]


def bfs_distances(indptr: np.ndarray, indices: np.ndarray, goal: int, allowed: np.ndarray | None = None) -> np.ndarray:
    """Hops from every word to the goal along neighbour edges (a move goes to one of the current word's neighbours).
    -1 where unreachable. With `allowed`, the search only passes through (and only reports) allowed words."""
    n = len(indptr) - 1
    dist = np.full(n, -1, dtype=np.int16)
    dist[goal] = 0
    frontier = np.array([goal], dtype=np.int64)
    d = 0
    while frontier.size:
        d += 1
        lo, hi = indptr[frontier], indptr[frontier + 1]
        counts = hi - lo
        total = int(counts.sum())
        if total == 0:
            break
        offsets = np.repeat(lo - (np.cumsum(counts) - counts), counts) + np.arange(total)
        preds = indices[offsets]
        preds = preds[dist[preds] < 0]
        if allowed is not None:
            preds = preds[allowed[preds]]
        frontier = np.unique(preds)
        dist[frontier] = d
    return dist


def first_moves(rows: np.ndarray, dist: np.ndarray, starts: np.ndarray) -> np.ndarray:
    """For each start, how many of its neighbours lie one hop closer to the goal."""
    d = dist[starts]
    return (dist[rows[starts]] == (d - 1)[:, None]).sum(axis=1) * (d > 0)


def tier_of(hops: int) -> str | None:
    for name, (lo, hi, _) in TIERS.items():
        if lo <= hops <= hi:
            return name
    return None


def balance_models(eligible: list[list[int]], n_models: int, per_pair: int, targets: list[int]) -> list[list[int]] | None:
    """Give every pair `per_pair` distinct models from its eligible list so that model m is used exactly targets[m] times.
    Max-flow (Edmonds-Karp) on source -> pair -> model -> sink. None when no such assignment exists."""
    n_pairs = len(eligible)
    source, sink = 0, 1 + n_pairs + n_models
    cap: dict[tuple[int, int], int] = {}
    adj: dict[int, list[int]] = {v: [] for v in range(sink + 1)}

    def edge(u: int, v: int, c: int) -> None:
        cap[(u, v)] = c
        cap.setdefault((v, u), 0)
        adj[u].append(v)
        adj[v].append(u)

    for p, models in enumerate(eligible):
        edge(source, 1 + p, per_pair)
        for m in models:
            edge(1 + p, 1 + n_pairs + m, 1)
    for m in range(n_models):
        edge(1 + n_pairs + m, sink, targets[m])
    flow = 0
    while True:
        parent = {source: source}
        queue = deque([source])
        while queue and sink not in parent:
            u = queue.popleft()
            for v in adj[u]:
                if v not in parent and cap[(u, v)] > 0:
                    parent[v] = u
                    queue.append(v)
        if sink not in parent:
            break
        v = sink
        while v != source:
            u = parent[v]
            cap[(u, v)] -= 1
            cap[(v, u)] += 1
            v = u
        flow += 1
    if flow != per_pair * n_pairs or sum(targets) != flow:
        return None
    return [[m for m in models if cap[(1 + p, 1 + n_pairs + m)] == 0] for p, models in enumerate(eligible)]


def usage_targets(total: int, scarcity: list[int]) -> list[int]:
    """Spread `total` uses over the models as evenly as possible: the models with the fewest eligible pairs get the lower count."""
    base, extra = divmod(total, len(scarcity))
    order = sorted(range(len(scarcity)), key=lambda m: (scarcity[m], m))
    targets = [base] * len(scarcity)
    for m in order[len(scarcity) - extra :]:
        targets[m] += 1
    return targets


def pick_pairs(ranked: list[dict], count: int, uses: Counter, taken: set[frozenset[int]]) -> list[dict]:
    """Greedy over a ranked list: skip a pair whose reverse is taken or whose endpoint is already used the maximum number of times."""
    chosen = []
    for c in ranked:
        if len(chosen) == count:
            break
        key = frozenset((c["from"], c["to"]))
        if key in taken or uses[c["from"]] >= MAX_ENDPOINT_USES or uses[c["to"]] >= MAX_ENDPOINT_USES:
            continue
        taken.add(key)
        uses[c["from"]] += 1
        uses[c["to"]] += 1
        chosen.append(c)
    return chosen


def hide_words(rows: np.ndarray, hidden: np.ndarray) -> np.ndarray:
    """What the game offers: every hidden neighbour of word i becomes i itself, a self-link that never shortens a route."""
    return np.where(np.isin(rows, hidden), np.arange(len(rows))[:, None], rows)


def load() -> tuple[list[str], list[int], list[str], list[list[int]], list[str], list[np.ndarray]]:
    w = json.loads((DATA / "words.json").read_text())
    models = json.loads((DATA / "models.json").read_text())["models"]
    n = len(w["words"])
    hidden = np.array([i for i, word in enumerate(w["words"]) if word in HIDDEN])
    rows = [hide_words(np.fromfile(DATA / m["nn"], dtype="<u2").reshape(n, NN).astype(np.int64), hidden) for m in models]
    return w["words"], w["category"], w["categories"], w["senses"], [m["id"] for m in models], rows


def score_tables(words, category, categories, senses, rows):
    """One BFS per (model, goal). Returns the candidate endpoints, hop tables and per-tier bitmasks of valid models."""
    cand = np.array(endpoint_words(words, category, categories, senses), dtype=np.int64)
    k = len(cand)
    n = len(words)
    rank = cand  # the index is the frequency rank
    easy_allowed = np.arange(n) < EASY_ROUTE_RANK
    dist_table = np.full((len(rows), k, k), UNREACHED, dtype=np.int8)  # [model, goal, start]
    masks = {t: np.zeros((k, k), dtype=np.uint32) for t in TIERS}
    near = np.zeros((k, k), dtype=np.uint32)  # bit m: start -> goal is a direct move in model m
    closeness = np.zeros((k, k), dtype=np.float32)  # sum over models of 1 / hops
    for m, r in enumerate(rows):
        indptr, indices = reverse_csr(r)
        for gi in range(k):
            dist = bfs_distances(indptr, indices, int(cand[gi]))
            d = dist[cand]
            dist_table[m, gi] = np.where(d >= 0, np.minimum(d, UNREACHED - 1), UNREACHED)
            reach = d > 0
            closeness[gi] += np.where(reach, 1.0 / np.maximum(d, 1), 0.0)
            near[gi] |= (np.uint32(1) << np.uint32(m)) * (d == 1).astype(np.uint32)
            bit = np.uint32(1) << np.uint32(m)
            for t, (lo, hi, limit) in TIERS.items():
                if rank[gi] >= limit:
                    continue
                ok = (d >= lo) & (d <= hi) & (rank < limit)
                if t == "easy" and ok.any():
                    inside = bfs_distances(indptr, indices, int(cand[gi]), easy_allowed)[cand]
                    ok &= inside == d
                    ok &= first_moves(r, dist, cand) >= EASY_FIRST_MOVES
                masks[t][gi] |= bit * ok.astype(np.uint32)
    return cand, dist_table, masks, near, closeness


def popcount(a: np.ndarray) -> np.ndarray:
    """Number of set bits in each uint32."""
    out = np.zeros(a.shape, dtype=np.int16)
    for i in range(32):
        out += ((a >> np.uint32(i)) & np.uint32(1)).astype(np.int16)
    return out


def bits(mask: int, n_models: int) -> list[int]:
    return [m for m in range(n_models) if mask >> m & 1]


SAME_CATEGORY_BONUS = 0.3
LEAP_CATEGORY_BONUS = 0.15
LEAP_HUB_WEIGHT = 0.5


def hubness(rows: list[np.ndarray], cand: np.ndarray) -> np.ndarray:
    """How often each endpoint appears in other words' neighbour lists, averaged over models as log(1 + count), scaled to 0..1."""
    n = rows[0].shape[0]
    own = np.arange(n)[:, None]  # a self-link left by hide_words is not an appearance in another word's list
    h = sum(np.log1p(np.bincount(r[r != own], minlength=n)) for r in rows)[cand] / len(rows)
    return h / h.max()


def rank_candidates(words, category, cand, hub, dist_table, masks, near, closeness, n_models):
    """Per tier, every valid directed pair (>= 4 eligible models), best first.
    Score = eligible models / 28 + mean over models of 1 / hops - 0.5 * share of models where the words are direct neighbours
    + 0.5 * how common the two words are (1 at rank 0, 0 at the tier's rank limit) + 0.3 when both words share a WordNet category.
    Hard instead scores: eligible models / 28 + 0.15 for different categories - 0.5 * (hubness of each word) - 0.5 * neighbour share.
    Close in many graphs reads as related; adjacent in many graphs reads as near-synonym; common words are easier to picture."""
    ranked = {}
    nbr = near | near.T
    nbr_share = popcount(nbr).astype(np.float32) / n_models
    for t, (_, _, limit) in TIERS.items():
        mask = masks[t].copy()
        if t != "easy":
            mask &= ~nbr  # medium and hard: endpoints are not direct neighbours of each other in a variant model
        count = popcount(mask)
        gi, si = np.nonzero(
            (count >= VARIANTS)
            & (cand[:, None] < limit)
            & (cand[None, :] < limit)
            & (np.arange(len(cand))[:, None] != np.arange(len(cand))[None, :])
        )
        items = []
        for g, s in zip(gi.tolist(), si.tolist(), strict=True):
            a, b = words[int(cand[s])], words[int(cand[g])]
            if same_stem(a, b):
                continue
            common = 1 - (cand[g] + cand[s]) / (2 * limit)
            same = category[int(cand[g])] == category[int(cand[s])]
            if t == "hard":
                # A leap between specific things, not between everyday hubs: robustly far (eligible models), unlike categories,
                # and neither word a hub that sits in many neighbour lists.
                score = (
                    count[g, s] / n_models + LEAP_CATEGORY_BONUS * (not same) - LEAP_HUB_WEIGHT * (hub[g] + hub[s]) - 0.5 * nbr_share[g, s]
                )
            else:
                score = (
                    count[g, s] / n_models + closeness[g, s] / n_models - 0.5 * nbr_share[g, s] + 0.5 * common + SAME_CATEGORY_BONUS * same
                )
            ms = bits(int(mask[g, s]), n_models)
            items.append(
                {
                    "from": int(cand[s]),
                    "to": int(cand[g]),
                    "score": round(float(score), 4),
                    "models": ms,
                    "hops": [int(dist_table[m, g, s]) for m in ms],
                }
            )
        items.sort(key=lambda c: (-c["score"], c["from"] + c["to"], c["from"], c["to"]))
        ranked[t] = items
    return ranked


def build(words, model_ids, ranked):
    """Choose the pool tier by tier (hard first, the scarcest), then balance models. Returns the chosen pairs per tier,
    the model assignment (None when balancing is infeasible) and the extra candidates picked after the pool."""
    index = {w: i for i, w in enumerate(words)}
    taken = {frozenset(index[w] for w in pair) for pair in existing_pairs(JOURNEY.read_text()) if all(w in index for w in pair)}
    uses: Counter = Counter()
    ranked = {t: _preferred_first(words, t, ranked[t]) for t in TIERS}
    chosen = {t: pick_pairs(ranked[t], PER_TIER, uses, taken) for t in ("hard", "medium", "easy")}
    extra = {t: pick_pairs(ranked[t][_after(ranked[t], chosen[t]) :], EXTRA_CANDIDATES, uses, taken) for t in TIERS}
    pairs = [c for t in TIERS for c in chosen[t]]
    scarcity = [sum(m in c["models"] for t in TIERS for c in ranked[t][:300]) for m in range(len(model_ids))]
    targets = usage_targets(VARIANTS * len(pairs), scarcity)
    rng = random.Random(SEED)  # noqa: S311 - a fixed-seed shuffle for reproducible output, not a secret
    eligible = [rng.sample(c["models"], len(c["models"])) for c in pairs]
    return chosen, balance_models(eligible, len(model_ids), VARIANTS, targets), extra, targets


def _preferred_first(words, tier: str, ranked_tier: list[dict]) -> list[dict]:
    """The preferred pairs that are valid for the tier, in listed order, ahead of the scored list."""
    index = {w: i for i, w in enumerate(words)}
    want = [(index[a], index[b]) for a, b in PREFERRED[tier]]
    front = [c for ab in want for c in ranked_tier if (c["from"], c["to"]) == ab]
    return front + [c for c in ranked_tier if c not in front]


def _after(ranked_tier: list[dict], chosen: list[dict]) -> int:
    """Position just past the last chosen pair in the ranked list, so extra candidates rank below the pool."""
    last = {(c["from"], c["to"]) for c in chosen}
    return max(i for i, c in enumerate(ranked_tier) if (c["from"], c["to"]) in last) + 1 if chosen else 0


def preferred_status(words, tier, pair, chosen, ranked, cand, dist_table, masks, n_models) -> str:
    """One line: whether a preferred pair is in the pool, or which rule it fails with its hops in all models."""
    a, b = pair
    ia, ib = words.index(a), words.index(b)
    if any((c["from"], c["to"]) == (ia, ib) for c in chosen[tier]):
        return "included"
    ci = {int(w): i for i, w in enumerate(cand)}
    if ia not in ci or ib not in ci:
        return "not an endpoint candidate: " + ", ".join(w for w, i in ((a, ia), (b, ib)) if i not in ci)
    g, s = ci[ib], ci[ia]
    hops = "".join(str(min(9, int(dist_table[m, g, s]))) for m in range(n_models))
    lo, hi, _ = TIERS[tier]
    in_range = sum(lo <= int(dist_table[m, g, s]) <= hi for m in range(n_models))
    valid = int(popcount(masks[tier][g : g + 1, s : s + 1])[0, 0])
    if any((c["from"], c["to"]) == (ia, ib) for c in ranked[tier]):
        return f"valid but dropped (endpoint cap or reverse); hops {hops}"
    return f"fails: {in_range} models in {lo}-{hi} hops, {valid} also pass the tier's extra rules (need {VARIANTS}); hops {hops}"


def main() -> None:
    t0 = time.time()
    words, category, categories, senses, model_ids, rows = load()
    cand, dist_table, masks, near, closeness = score_tables(words, category, categories, senses, rows)
    ci = {int(w): i for i, w in enumerate(cand)}
    ranked = rank_candidates(words, category, cand, hubness(rows, cand), dist_table, masks, near, closeness, len(model_ids))
    chosen, assign, extra, targets = build(words, model_ids, ranked)
    for t, pairs_t in PREFERRED.items():
        for pair in pairs_t:
            print(
                f"preferred {t} {pair[0]} -> {pair[1]}: {preferred_status(words, t, pair, chosen, ranked, cand, dist_table, masks, len(model_ids))}"
            )
    if assign is None:
        raise SystemExit("model balancing is infeasible for the chosen pool")
    tiers, k = {}, 0
    for t in TIERS:
        tiers[t] = []
        for c in chosen[t]:
            hops = {m: int(dist_table[m, ci[c["to"]], ci[c["from"]]]) for m in assign[k]}
            tiers[t].append(
                {
                    "from": words[c["from"]],
                    "to": words[c["to"]],
                    "variants": [{"m": model_ids[m], "optimum": hops[m]} for m in sorted(assign[k])],
                }
            )
            k += 1
        if len(tiers[t]) < PER_TIER:
            print(f"SHORTFALL {t}: {len(tiers[t])} of {PER_TIER}")
    OUT.write_text(json.dumps({"version": 1, "hidden": sorted(HIDDEN), "tiers": tiers}, indent=2) + "\n")
    side = {
        t: [
            {
                "from": words[c["from"]],
                "to": words[c["to"]],
                "score": c["score"],
                "variants": [{"m": model_ids[m], "optimum": h} for m, h in zip(c["models"], c["hops"], strict=True)],
            }
            for c in extra[t]
        ]
        for t in TIERS
    }
    SIDE.parent.mkdir(exist_ok=True)
    SIDE.write_text(json.dumps(side, indent=1) + "\n")
    print(f"{len(cand)} endpoint words; wrote {OUT.name} in {time.time() - t0:.0f}s; model uses {sorted(Counter(targets).items())}")


if __name__ == "__main__":
    main()
