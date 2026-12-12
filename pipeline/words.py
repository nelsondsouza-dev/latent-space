"""Build the word list: wordfreq frequency list intersected with WordNet.

Category = WordNet lexicographer file of the word's most frequent sense (by
SemCor lemma count; ties go to WordNet's own sense order). Senses = the other
categories the word's remaining senses fall in, in WordNet sense order.
"""

import json
import re
import sys

import nltk
from nltk.corpus import wordnet as wn
from wordfreq import top_n_list

N = 30000
OUT = "cache/words.json"


def category(word: str) -> tuple[str, list[str]] | None:
    """(primary category, lexnames of all senses in WordNet order), or None if WordNet has no sense."""
    best, best_count = None, -1
    syns = wn.synsets(word)
    for syn in syns:
        count = sum(lemma.count() for lemma in syn.lemmas() if lemma.name().lower() == word)
        if count > best_count:
            best, best_count = syn, count
    return (best.lexname(), [s.lexname() for s in syns]) if best else None


def main() -> None:
    nltk.download("wordnet", quiet=True)
    words, cats, all_senses = [], [], []
    seen = set()
    for w in top_n_list("en", 200000):
        if w in seen or not re.fullmatch(r"[a-z]{2,}", w):
            continue
        seen.add(w)
        found = category(w)
        if found is None:
            continue
        words.append(w)
        cats.append(found[0])
        all_senses.append(found[1])
        if len(words) == N:
            break
    names = sorted(set(cats))
    senses = [
        [names.index(n) for n in dict.fromkeys(ls) if n != c]  # distinct, sense order, primary excluded
        for c, ls in zip(cats, all_senses, strict=True)
    ]
    json.dump(
        {"words": words, "category": [names.index(c) for c in cats], "categories": names, "senses": senses},
        open(OUT, "w"),
    )
    print(sum(1 for s in senses if s), "words have another sense", file=sys.stderr)
    counts = {n: cats.count(n) for n in names}
    print(len(words), "words,", len(names), "categories", file=sys.stderr)
    print(sorted(counts.items(), key=lambda kv: -kv[1])[:8], "min", min(counts.values()), file=sys.stderr)


if __name__ == "__main__":
    main()
