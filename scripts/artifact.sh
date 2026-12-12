#!/usr/bin/env bash
# Build the release artifact for one commit. It does not deploy anything.
# Usage: scripts/artifact.sh <commit> <out-dir> [--preview]
#   Builds an export of exactly <commit> (git archive) against the real data in web/public/data/, and writes an
#   allowlisted artifact to <out-dir> plus a manifest to <out-dir>.manifest (sha256sum of every file, sorted).
#   --preview replaces robots.txt with a disallow-all file; the manifest header says so.
set -uo pipefail

# Cloudflare Workers static assets: 25 MiB per file (https://developers.cloudflare.com/workers/platform/limits/#static-assets).
MAX_FILE=$((25 * 1024 * 1024))

preview=0
args=()
for a in "$@"; do
  case "$a" in
    --preview) preview=1 ;;
    *) args+=("$a") ;;
  esac
done
[ ${#args[@]} -eq 2 ] || { echo "usage: scripts/artifact.sh <commit> <out-dir> [--preview]" >&2; exit 2; }

REPO=$(git rev-parse --show-toplevel) || exit 1
cd "$REPO" || exit 1
OUT=${args[1]%/}
MANIFEST="$OUT.manifest"
refuse() { printf 'ARTIFACT REFUSED: %s\n' "$1" >&2; exit 1; }

commit=$(git rev-parse --verify --quiet "${args[0]}^{commit}") || refuse "unknown commit ${args[0]}"
git merge-base --is-ancestor "$commit" public || refuse "$commit is not an ancestor of local public"
data="$REPO/web/public/data"
[ -f "$data/models.json" ] && [ -f "$data/words.json" ] || refuse "real data is missing in web/public/data (models.json, words.json)"
if [ -e "$OUT" ] && [ -n "$(ls -A "$OUT" 2>/dev/null)" ]; then refuse "$OUT exists and is not empty"; fi
[ ! -e "$MANIFEST" ] || refuse "$MANIFEST already exists"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
EXPORT="$WORK/tree"
mkdir -p "$EXPORT"
git archive "$commit" | tar -x -C "$EXPORT"
ln -s "$data" "$EXPORT/web/public/data"

venv=$(poetry -C "$REPO/pipeline" env list --full-path 2>/dev/null | head -1 | sed 's/ (Activated)$//')
[ -x "$venv/bin/python" ] || refuse "pipeline virtualenv not found (run poetry -C pipeline install)"
(cd "$EXPORT/pipeline" && "$venv/bin/python" check.py) || refuse "pipeline/check.py failed on the data"
(cd "$EXPORT/web" && bun install --frozen-lockfile --ignore-scripts >/dev/null && bun run build >/dev/null) || refuse "web build failed"
(cd "$EXPORT/web" && bun scripts/check-journeys.ts) || refuse "check-journeys failed"

DIST="$EXPORT/web/dist"
mkdir -p "$OUT/data"
for f in index.html journey.html _headers favicon.svg og.png robots.txt sitemap.xml; do
  [ -f "$DIST/$f" ] || refuse "build output lacks $f"
  cp "$DIST/$f" "$OUT/$f"
done
cp -r "$DIST/assets" "$OUT/assets"
data_files=(words.json models.json)
while IFS= read -r f; do data_files+=("$f"); done < <(python3 -I -c '
import json, sys
for m in json.load(open(sys.argv[1]))["models"]:
    print(m["file"]); print(m["nn"])' "$DIST/data/models.json")
for f in "${data_files[@]}"; do
  [ -f "$DIST/data/$f" ] || refuse "build output lacks data/$f"
  cp "$DIST/data/$f" "$OUT/data/$f"
done
if [ $preview -eq 1 ]; then printf 'User-agent: *\nDisallow: /\n' >"$OUT/robots.txt"; fi

# Allowlist: only the files above, assets/ without source maps or dotfiles, under the per-file limit.
declare -A allowed=([index.html]=1 [journey.html]=1 [_headers]=1 [favicon.svg]=1 [og.png]=1 [robots.txt]=1 [sitemap.xml]=1)
for f in "${data_files[@]}"; do allowed["data/$f"]=1; done
while IFS= read -r -d '' p; do
  p=${p#./}
  base=${p##*/}
  case "$p" in
    assets/*) case "$base" in .* | *.map) refuse "not allowed in the artifact: $p" ;; esac ;;
    *) [ -n "${allowed[$p]:-}" ] || refuse "not allowed in the artifact: $p" ;;
  esac
  [ "$(stat -c %s "$OUT/$p")" -le "$MAX_FILE" ] || refuse "$p is over the 25 MiB per-file limit of Workers static assets"
done < <(cd "$OUT" && find . -mindepth 1 \( -type f -o -type l -o -type p -o -type s \) -print0)
[ -z "$(find "$OUT" -type l -print -quit)" ] || refuse "symlink in the artifact"

body=$(cd "$OUT" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum)
{
  echo "# commit $commit"
  echo "# robots.txt: $([ $preview -eq 1 ] && echo 'PREVIEW (disallow all), not for promotion' || echo 'as built')"
  printf '%s\n' "$body"
} >"$MANIFEST"
count=$(printf '%s\n' "$body" | wc -l)
total=$(find "$OUT" -type f -printf '%s\n' | awk '{ s += $1 } END { print s }')
echo "commit:   $commit"
echo "mode:     $([ $preview -eq 1 ] && echo preview || echo release)"
echo "files:    $count"
echo "size:     $total bytes"
echo "manifest: $MANIFEST"
echo "sha256:   $(printf '%s\n' "$body" | sha256sum | cut -d' ' -f1)"
