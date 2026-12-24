#!/usr/bin/env bash
# Tell the search engines that support IndexNow (https://www.indexnow.org) which pages the live site has.
# Usage: scripts/notify-search.sh [--dry-run]     Run it after a release that changes pages.
# The key file in web/public proves that the sender runs the site. It is public by design.
set -euo pipefail

case "${1:-}" in
  '' | --dry-run) ;;
  *) echo "usage: scripts/notify-search.sh [--dry-run]" >&2; exit 2 ;;
esac

HOST=adaptiveweights.com
cd "$(git rev-parse --show-toplevel)/web/public"
key=$(ls | grep -xE '[0-9a-f]{32}\.txt')
key=${key%.txt}
[ "$(curl -fsS "https://$HOST/$key.txt")" = "$key" ] || { echo "the live site does not serve the key yet" >&2; exit 1; }
body=$(curl -fsS "https://$HOST/sitemap.xml" | python3 -Ic '
import json, re, sys
host, key = sys.argv[1:]
urls = re.findall(r"<loc>([^<]+)</loc>", sys.stdin.read())
assert urls and all(u.startswith(f"https://{host}/") for u in urls), "unexpected sitemap"
print(json.dumps({"host": host, "key": key, "keyLocation": f"https://{host}/{key}.txt", "urlList": urls}))
' "$HOST" "$key")
if [ "${1:-}" = --dry-run ]; then
  printf '%s\n' "$body"
  exit
fi
curl -fsS -o /dev/null -w 'IndexNow answered %{http_code}\n' -H 'Content-Type: application/json; charset=utf-8' -d "$body" https://api.indexnow.org/indexnow
