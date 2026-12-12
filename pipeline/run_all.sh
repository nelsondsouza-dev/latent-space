#!/usr/bin/env bash
# Extract every model in lineup.tsv, one at a time, into cache_new/, then swap it into cache/<slug>.
# A model whose cache/<slug>/meta.json already has the current pooling is skipped. A failure keeps the old folder.
# Hugging Face downloads this script made are removed once the activations are saved; ones that were already there stay.
cd "$(dirname "$0")"
export OMP_NUM_THREADS=16
mkdir -p cache/logs cache_new
POOLING=$(sed -n 's/^POOLING = "\([a-z]*\)".*/\1/p' extract.py)
while IFS=$'\t' read -r id lab family kind; do
  slug=$(echo "${id##*/}" | tr 'A-Z' 'a-z')
  grep -q "\"pooling\": \"$POOLING\"" "cache/$slug/meta.json" 2>/dev/null && continue
  hub=~/.cache/huggingface/hub/models--${id//\//--}
  [ -e "$hub" ] && keep_hub=1 || keep_hub=0
  echo "$(date +%T) start $id" >> cache/logs/run_all.log
  if poetry run python extract.py "$id" --lab "$lab" --family "$family" --kind "$kind" --out-dir cache_new > "cache/logs/$slug.log" 2>&1; then
    rm -rf "cache/$slug" && mv "cache_new/$slug" "cache/$slug"
    echo "$(date +%T) ok $id $(tail -1 cache/logs/$slug.log)" >> cache/logs/run_all.log
  else
    echo "$(date +%T) FAILED $id: $(tail -1 cache/logs/$slug.log | cut -c1-300)" >> cache/logs/run_all.log
    rm -rf "cache_new/$slug"
  fi
  [ $keep_hub = 0 ] && rm -rf "$hub"
done < lineup.tsv
echo "$(date +%T) all done" >> cache/logs/run_all.log
