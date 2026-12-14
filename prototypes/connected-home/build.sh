#!/usr/bin/env bash
# Build only the opt-in preview. Keep the regular web build and its tests intact.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
web=$(cd "${WEB_ROOT:-$root/web}" && pwd)
for file in node_modules/.bin/vite public/data/models.json public/research/index.json; do
  [[ -f "$web/$file" ]] || { echo "Missing $file under WEB_ROOT. See README.md." >&2; exit 1; }
done
work=$(mktemp -d "${TMPDIR:-/tmp}/connected-home.XXXXXXXX")
echo "Preview workspace $work"
# The preview patch targets this exact web tree. Later Journey changes can
# otherwise invalidate it even when the prototype files are unchanged.
base=fa2911623fc25a7aef19c6fd96d9705ae29b2b89
git -C "$root" archive "$base:web" | tar -x -C "$work"
cd "$work"
git apply --no-index "$here/shell.patch"
cp -R "$here/public" "$here/test" "$here"/*.cjs "$here/home-template.html" .
cp -R "$web/public/data" "$web/public/research" public/
cp src/design.css public/lab/foundation.css
ln -s "$web/node_modules" node_modules
node build.cjs --seed
node_modules/.bin/vite build
node build.cjs
node check.cjs
node_modules/.bin/tsc --noEmit
echo "Serve only $work/dist"
