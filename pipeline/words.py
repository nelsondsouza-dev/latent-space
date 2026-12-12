"""Build the word list: wordfreq frequency list intersected with WordNet.

Category = WordNet lexicographer file of the word's most frequent sense (by
SemCor lemma count; ties go to WordNet's own sense order).
"""
import json
import re
import sys

import nltk
from nltk.corpus import wordnet as wn
from wordfreq import top_n_list

N = 30000
OUT = "cache/words.json"


def category(word: str) -> str | None:
    best, best_count = None, -1
    for syn in wn.synsets(word):
        count = sum(l.count() for l in syn.lemmas() if l.name().lower() == word)
        if count > best_count:
            best, best_count = syn, count
    return best.lexname() if best else None


def main() -> None:
    nltk.download("wordnet", quiet=True)
    words, cats = [], []
    seen = set()
    for w in top_n_list("en", 200000):
        if w in seen or not re.fullmatch(r"[a-z]{2,}", w):
            continue
        seen.add(w)
        c = category(w)
        if c is None:
            continue
        words.append(w)
        cats.append(c)
        if len(words) == N:
            break
    names = sorted(set(cats))
    json.dump(
        {"words": words, "category": [names.index(c) for c in cats], "categories": names},
        open(OUT, "w"),
    )
    counts = {n: cats.count(n) for n in names}
    print(len(words), "words,", len(names), "categories", file=sys.stderr)
    print(sorted(counts.items(), key=lambda kv: -kv[1])[:8], "min", min(counts.values()), file=sys.stderr)


if __name__ == "__main__":
    main()
