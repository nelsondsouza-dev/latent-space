#!/usr/bin/env bash
# Build the release artifact for one commit. It does not deploy anything.
# Usage: scripts/artifact.sh <commit> <out-dir> [--preview]
#   Builds an export of exactly <commit> (git archive) against the real data in web/public/data/, and writes an
#   allowlisted artifact to <out-dir> plus a manifest to <out-dir>.manifest (sha256sum of every file, sorted).
#   --preview replaces robots.txt with a disallow-all file; the manifest header says so.
#   Without --preview the build is refused unless design-gate/<web tree hash>.md starts with PASS.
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
if [ "$preview" -eq 0 ]; then
  git merge-base --is-ancestor "$commit" origin/main || refuse "fetch origin/main and use a merged commit"
fi
data="$REPO/web/public/data"
[ -f "$data/models.json" ] && [ -f "$data/words.json" ] || refuse "real data is missing in web/public/data (models.json, words.json)"
if [ -e "$OUT" ] && [ -n "$(ls -A "$OUT" 2>/dev/null)" ]; then refuse "$OUT exists and is not empty"; fi
[ ! -e "$MANIFEST" ] || refuse "$MANIFEST already exists"

# Design gate: a release needs a PASS record for the exact web/ tree it ships (see design-gate/README.md).
# A preview is what the review looks at, so it is built without one.
web_tree=$(git rev-parse --verify --quiet "$commit:web") || refuse "$commit has no web/ tree"
if [ $preview -eq 0 ]; then
  record="design-gate/$web_tree.md"
  review=$(git show "$commit:$record") || refuse "missing committed review for web tree $web_tree"
  [ "$(head -n 1 <<<"$review")" = "PASS" ] || refuse "design-gate/$web_tree.md does not start with PASS"
fi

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
(cd "$EXPORT/web" && bun scripts/check-home.ts) || refuse "check-home failed"

DIST="$EXPORT/web/dist"
mkdir -p "$OUT/data"
pages=(index.html 404.html explore.html journey.html)
research_files=()
if [ -f "$EXPORT/web/compare.html" ]; then
  pages+=(compare.html learnings.html)
  # Enumerate exactly the blocks implied by this edition. Rebuild from the checked data before packing.
  (cd "$EXPORT/web" && bun scripts/build-research.ts "$WORK/research") || refuse "cannot regenerate research files"
  diff -qr "$WORK/research" "$DIST/research" || refuse "research data differs from the verified build"
  files=$(python3 - "$WORK/research/index.json" <<'PY'
import json, re, sys
index = json.load(open(sys.argv[1]))
v = index["version"]
if not re.fullmatch("[0-9a-f]{16}",v):
    sys.exit(1)
print("research/index.json")
print(f"research/{v}-study.json")
for block in range((len(index["words"]) + 127) // 128):
    print(f"research/{v}-{block}.bin")
PY
  ) || refuse "invalid research index"
  mapfile -t research_files <<<"$files"
  mkdir "$OUT/research" || refuse "cannot create research/"
  for f in "${research_files[@]}"; do
    cp "$WORK/$f" "$OUT/$f" || refuse "cannot copy $f"
  done
fi
notes_files=()
if [ -f "$EXPORT/web/research-notes/index.html" ]; then
  pages+=(research-notes/index.html)
  note_entries=$(python3 -I - "$EXPORT/web/research-notes/notes.json" <<'PYNOTE'
import json, re, sys
notes = json.load(open(sys.argv[1]))
slugs = [note["slug"] for note in notes]
figures = sorted({f for note in notes for f in note["figures"]})
if not slugs or len(set(slugs)) != len(slugs) or not all(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", s) for s in slugs):
    sys.exit("invalid research note slugs")
if not figures or not all(re.fullmatch(r"notes/[a-z0-9-]+\.png", f) for f in figures):
    sys.exit("invalid research note figure paths")
for slug in slugs:
    print(f"research-notes/{slug}.html")
for figure in figures:
    print(figure)
PYNOTE
  ) || refuse "invalid research note registry"
  while IFS= read -r f; do
    case "$f" in
      research-notes/*) pages+=("$f") ;;
      notes/*) notes_files+=("$f") ;;
    esac
  done <<< "$note_entries"
  mkdir "$OUT/research-notes" || refuse "cannot create research-notes/"
  mkdir "$OUT/notes" || refuse "cannot create notes/"
  for f in "${notes_files[@]}"; do
    cp "$DIST/$f" "$OUT/$f" || refuse "cannot copy $f"
  done
fi
mkdir "$OUT/film" || refuse "cannot create film/"
# The key that lets scripts/notify-search.sh announce changed pages. Its name is its content.
index_key=$(cd "$EXPORT/web/public" && ls | grep -xE '[0-9a-f]{32}\.txt') || refuse "web/public has no search key file"
for f in "${pages[@]}" _headers ga.js moved.js "$index_key" film/poster.webp favicon.svg og.png robots.txt sitemap.xml llms.txt; do
  [ -f "$DIST/$f" ] || refuse "build output lacks $f"
  cp "$DIST/$f" "$OUT/$f" || refuse "cannot copy $f"
done
seo_files=()
[ -f "$DIST/models/index.html" ] || refuse "build output lacks models/index.html"
[ -f "$DIST/words/index.html" ] || refuse "build output lacks words/index.html"
for dir in models words compare questions; do
  if [ -d "$DIST/$dir" ]; then
    while IFS= read -r -d '' f; do
      seo_files+=("$f")
      mkdir -p "$OUT/$(dirname "$f")" || refuse "cannot create directory for $f"
      cp "$DIST/$f" "$OUT/$f" || refuse "cannot copy $f"
    done < <(cd "$DIST" && find "$dir" -type f -print0)
  fi
done
# assets/: page bundles and the verified pair list referenced by Journey.
mkdir "$OUT/assets" || refuse "cannot create assets/"
html_files=()
for f in "${pages[@]}"; do html_files+=("$DIST/$f"); done
mapfile -t asset_files < <(grep -ohE 'assets/[A-Za-z0-9._-]+\.(js|css)' "${html_files[@]}" | LC_ALL=C sort -u)
[ ${#asset_files[@]} -gt 0 ] || refuse "the pages reference no bundles"
# The home page's fonts are named by its styles, and the word pairs it loads later are named by its script.
while IFS= read -r f; do asset_files+=("$f"); done < <(
  cd "$DIST" && {
    grep -ohE 'assets/[A-Za-z0-9._-]+\.woff2' assets/*.css
    grep -ohE 'shared-_drift-[A-Za-z0-9_-]+\.js' assets/index-*.js | sed 's|^|assets/|'
  } | LC_ALL=C sort -u
)
# Older builds have no ladder. Never admit an arbitrary JSON asset or a second list.
mapfile -t ladders < <(grep -ohE 'assets/ladder-[A-Za-z0-9_-]+\.json' "$DIST"/assets/journey-*.js | LC_ALL=C sort -u)
if [ ${#ladders[@]} -gt 0 ]; then
  [ ${#ladders[@]} -eq 1 ] || refuse "Journey references multiple ladders"
  cmp -s "$DIST/${ladders[0]}" "$EXPORT/web/src/ladder.json" || refuse "Journey ladder differs from the tracked pool"
  (cd "$EXPORT/web" && bun scripts/check-ladder.ts) || refuse "check-ladder failed"
  asset_files+=("${ladders[0]}")
fi
for f in "${asset_files[@]}"; do
  [ -f "$DIST/$f" ] || refuse "a page references $f but the build did not emit it"
  cp "$DIST/$f" "$OUT/$f" || refuse "cannot copy $f"
done
extra=$(cd "$DIST" && find assets -type f | LC_ALL=C sort | comm -23 - <(printf '%s\n' "${asset_files[@]}" | LC_ALL=C sort))
[ -z "$extra" ] || refuse "the build emitted bundles no page references: ${extra//$'\n'/ }"
data_files=(words.json models.json)
while IFS= read -r f; do data_files+=("$f"); done < <(python3 -I -c '
import json, sys
for m in json.load(open(sys.argv[1]))["models"]:
    print(m["file"]); print(m["nn"])
    if "depth" in m:
        print(m["depth"]["file"]); print(m["depth"]["nn"])' "$DIST/data/models.json")
for f in "${data_files[@]}"; do
  [ -f "$DIST/data/$f" ] || refuse "build output lacks data/$f"
  cp "$DIST/data/$f" "$OUT/data/$f" || refuse "cannot copy data/$f"
done
if [ $preview -eq 1 ]; then printf 'User-agent: *\nDisallow: /\n' >"$OUT/robots.txt"; fi

# Allowlist: only the files above and the referenced bundles, under the per-file limit.
declare -A allowed=([_headers]=1 [ga.js]=1 [moved.js]=1 [film/poster.webp]=1 [favicon.svg]=1 [og.png]=1 [robots.txt]=1 [sitemap.xml]=1 [llms.txt]=1)
for f in "${pages[@]}" "${research_files[@]}" "${seo_files[@]}" "${notes_files[@]}"; do allowed["$f"]=1; done
for f in "${data_files[@]}"; do allowed["data/$f"]=1; done
for f in "${asset_files[@]}"; do allowed["$f"]=1; done
while IFS= read -r -d '' p; do
  p=${p#./}
  [ -n "${allowed[$p]:-}" ] || refuse "not allowed in the artifact: $p"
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
