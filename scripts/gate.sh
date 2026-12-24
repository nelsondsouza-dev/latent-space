#!/usr/bin/env bash
# Check the committed snapshot, locally or on a pull request merge commit.
# Usage: scripts/gate.sh [base] or .githooks/pre-push via Git.
set -uo pipefail

REPO=$(git rev-parse --show-toplevel) || exit 1
cd "$REPO" || exit 1
LOCAL_PATTERNS="$(git rev-parse --git-path info/private-patterns)"
WORK=$(mktemp -d) || exit 1
EXPORT="$WORK/tree"
CLEAN_EXPORT="$WORK/clean"

declare -A lane_name=() lane_start=()

kill_tree() {
  local pid=$1 child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill "$pid" 2>/dev/null || true
}

cleanup() {
  local pid
  for pid in "${!lane_name[@]}"; do
    kill_tree "$pid"
  done
  wait 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

fmt_elapsed() {
  awk -v s="$1" -v e="$2" 'BEGIN { printf "%.2fs", e - s }'
}

step() { printf '\n== [%s] %s\n' "$1" "$2"; }
fail() { printf '\nGATE FAILED at check %s: %s\n' "$1" "$2" >&2; exit 1; }

gate_start=$EPOCHREALTIME

step 1 "commit range"
local_sha=$(git rev-parse --verify HEAD) || fail 1 "missing HEAD"
base=${1:-origin/main}
[[ "$base" != -* ]] || fail 1 "invalid base"
start=$(git merge-base "$base" "$local_sha") || fail 1 "fetch the base branch first"
RANGE="$start..$local_sha"
echo "$RANGE"
git diff --check "$RANGE" || fail 1 "whitespace errors"

step 2 "public files and commit metadata"
python3 -IB scripts/check_public.py "$start" "$local_sha" || fail 2 "private material or prohibited paths"
python3 -IB scripts/test_public.py || fail 2 "public policy regression"
mkdir -p "$EXPORT" || fail 2 "cannot create snapshot"
git archive "$local_sha" | tar -x -C "$EXPORT" || fail 2 "cannot export snapshot"
# Preserve an untouched snapshot for cost-guard, gitleaks, and private-content scanning.
cp -a "$EXPORT" "$CLEAN_EXPORT" || fail 2 "cannot copy clean snapshot"

# Resolve the Poetry virtualenv cleanly even when invoked inside a git worktree.
VENV=$(poetry -C "$REPO/pipeline" env info --path 2>/dev/null) || {
  COMMON_GIT=$(git rev-parse --git-common-dir 2>/dev/null)
  MAIN_REPO=$(cd "$(dirname "$COMMON_GIT")" && pwd)
  VENV=$(poetry -C "$MAIN_REPO/pipeline" env info --path 2>/dev/null)
} || fail 6 "run poetry -C pipeline install --no-root"
[ -d "$VENV" ] || fail 6 "run poetry -C pipeline install --no-root"

# Reuse repo node_modules when bun.lock matches the committed snapshot; otherwise install isolated.
if [ -d "$REPO/web/node_modules" ] && cmp -s "$REPO/web/bun.lock" "$EXPORT/web/bun.lock"; then
  ln -s "$REPO/web/node_modules" "$EXPORT/web/node_modules"
else
  (cd "$EXPORT/web" && bun install --frozen-lockfile --ignore-scripts >/dev/null) || fail 5 "bun install failed"
fi

# Link real data before launching parallel lanes so python, web-static, and web-build-ui share one read-only view.
data="$REPO/web/public/data"
if [ -f "$data/models.json" ] && grep -q '"fake/' "$data/models.json"; then
  data="$WORK/fixtures"
fi
has_real_data=0
if [ -f "$data/models.json" ]; then
  has_real_data=1
  ln -s "$data" "$EXPORT/web/public/data"
fi

lane_cost_and_secrets() {
  # ---- 2b cost guard -----------------------------------------------------------------
  # The site must stay an assets-only Cloudflare deployment: static asset requests are free, Worker invocations are billed.
  step 2b "cost guard (assets-only deployment)"
  local bad=0 p base
  while IFS= read -r -d '' p; do
    base=${p##*/}
    case "$base" in
      wrangler.*) echo "wrangler config (adds a Worker): $p"; bad=1 ;;
      _worker.js) echo "Pages advanced-mode Worker: $p"; bad=1 ;;
    esac
    case "/$p/" in
      */functions/*) echo "Pages Functions directory: $p"; bad=1 ;;
      */_worker.js/*) echo "Pages advanced-mode Worker: $p"; bad=1 ;;
    esac
    case "$p" in
      web/deploy/*) [ "$base" = cloudflare.config.ts ] || { echo "unexpected file in web/deploy (only cloudflare.config.ts): $p"; bad=1; } ;;
    esac
  done < <(git ls-tree -r --name-only -z "$local_sha")
  local configs=() f
  while IFS= read -r -d '' f; do configs+=("$f"); done < <(find "$CLEAN_EXPORT" -name 'cloudflare.config.*' -type f -print0)
  [ ${#configs[@]} -eq 1 ] || fail 2b "expected one static deployment config"
  if [ ${#configs[@]} -gt 0 ]; then
    (cd "$CLEAN_EXPORT/web" && bun "$CLEAN_EXPORT/scripts/check-deploy-config.ts" "${configs[@]}") || bad=1
  fi
  [ $bad -eq 0 ] || fail 2b "billed compute in the pushed tree (only name, compatibilityDate, domains, workersDev and the 404-page asset setting are allowed in a deploy config)"
  echo ok

  # ---- 3 secrets --------------------------------------------------------------------
  step 3 "secrets (gitleaks)"
  gitleaks git --no-banner --redact --log-opts="$RANGE" "$REPO" || fail 3 "gitleaks found a secret in the pushed commits"
  gitleaks dir --no-banner --redact "$CLEAN_EXPORT" || fail 3 "gitleaks found a secret in the pushed tree"
  echo ok

  # ---- 4 private content ------------------------------------------------------------
  step 4 "private content"
  [ -s "$LOCAL_PATTERNS" ] || echo "Using shared privacy rules"
  local GEN="$WORK/generic.txt"
  cat >"$GEN" <<'EOF'
/home/[A-Za-z0-9._-]+
/Users/[A-Za-z0-9._-]+
[Cc]:\\Users\\
[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}
\b([0-9]{1,3}\.){3}[0-9]{1,3}\b
[A-Za-z0-9.-]+\.ts\.net
\b[0-9a-fA-F]{32}\b
\b(AKIA|ASIA)[0-9A-Z]{16}\b
\bAIza[0-9A-Za-z_-]{35}\b
\bya29\.[0-9A-Za-z_-]{20,}
\bhf_[A-Za-z0-9]{30,}
\bsk-(ant-)?[A-Za-z0-9_-]{20,}
\bcf(at|ut|k)_[A-Za-z0-9]{20,}
\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}
\bgithub_pat_[A-Za-z0-9_]{30,}
-----BEGIN [A-Z ]*PRIVATE KEY-----
"private_key"[[:space:]]*:
"type"[[:space:]]*:[[:space:]]*"service_account"
EOF
  local LOCS="$WORK/locs" TEXTS="$WORK/texts"
  : >"$LOCS"; : >"$TEXTS"
  add_lines() { # $1 = location label; stdin = text lines
    awk -v loc="$1" '{ print loc ":" NR >> L; print $0 >> T }' L="$LOCS" T="$TEXTS"
  }
  local rel
  # the pushed tree (binary files through strings)
  while IFS= read -r -d '' f; do
    rel=${f#"$CLEAN_EXPORT"/}
    if grep -qI . "$f" 2>/dev/null; then
      awk -v loc="tree:$rel" '{ print loc ":" FNR >> L; print $0 >> T }' L="$LOCS" T="$TEXTS" "$f"
    else
      strings -n 8 "$f" | add_lines "tree:$rel:binary"
    fi
  done < <(find "$CLEAN_EXPORT" -type f -print0)
  # the added lines of the pushed commits
  git log -p -U0 --no-color --format='@@commit %h' "$RANGE" | awk -v L="$LOCS" -v T="$TEXTS" '
    /^@@commit / { c = $2; next }
    /^\+\+\+ / { f = substr($0, 7); next }
    /^@@ / { split($0, a, " "); sub(/^\+/, "", a[3]); split(a[3], b, ","); n = b[1] - 1; next }
    /^\+/ { n++; print "diff:" c ":" f ":" n >> L; print substr($0, 2) >> T }'
  # commit messages and author/committer fields
  local c
  for c in $(git rev-list "$RANGE"); do
    git log -1 --format='%an <%ae>%n%cn <%ce>%n%B' "$c" | add_lines "commit:${c:0:7}"
  done

  local hits="$WORK/hits"
  : >"$hits"
  grep -noE -f "$GEN" "$TEXTS" >"$hits.gen"
  [ -s "$LOCAL_PATTERNS" ] && grep -noiwE -f "$LOCAL_PATTERNS" "$TEXTS" >"$hits.loc"
  cat "$hits.gen" "$hits.loc" 2>/dev/null | awk -F: 'NR==FNR { loc[FNR] = $0; next }
    { n = $1; print loc[n] "\t" substr($0, length(n) + 2) }' "$LOCS" - | sort -u >"$hits"

  local -A allow=()
  local s reason
  while IFS=$'\t' read -r s reason; do
    case "$s" in '' | '#'*) continue ;; esac
    [ -n "${reason:-}" ] || fail 4 "scripts/gate-allow.txt entry without a reason: $s"
    allow["$s"]=1
  done <"$CLEAN_EXPORT/scripts/gate-allow.txt"

  bad=0
  local loc m
  while IFS=$'\t' read -r loc m; do
    [ -n "${allow[$m]:-}" ] && continue
    case "$m" in *@users.noreply.github.com | noreply@github.com) continue ;; esac
    case "$m" in 127.* | 0.0.0.0 | 192.0.2.* | 198.51.100.* | 203.0.113.*) continue ;; esac
    printf 'Review private content at %s (value redacted)\n' "$loc"; bad=1
  done <"$hits"

  [ $bad -eq 0 ] || fail 4 "private content found (fix, or add an exact string with a reason to scripts/gate-allow.txt)"
  echo ok
}

lane_audits() {
  step 5 "dependency vulnerabilities"
  local today id expiry reason
  today=$(date +%F)
  local web_ignore=() py_ignore=()
  while IFS=$'\t' read -r id expiry reason; do
    case "$id" in '' | '#'*) continue ;; esac
    [ -n "${reason:-}" ] || fail 5 "scripts/audit-allow.txt entry needs id, expiry and reason: $id"
    if [[ "$expiry" < "$today" ]]; then echo "allow entry expired on $expiry: $id"; continue; fi
    web_ignore+=("--ignore=$id"); py_ignore+=(--ignore-vuln "$id")
  done <"$EXPORT/scripts/audit-allow.txt"

  # Poetry 2 has no export without a plugin; read the pinned versions from poetry.lock instead.
  python3 -I - "$EXPORT/pipeline/poetry.lock" >"$WORK/req.txt" <<'EOF' || fail 5 "cannot read poetry.lock"
import sys, tomllib
for p in tomllib.load(open(sys.argv[1], "rb"))["package"]:
    print(f'{p["name"]}=={p["version"].split("+")[0]}')
EOF

  local bun_pid pip_pid bun_rc=0 pip_rc=0
  # bun resolves the lockfile and sends the package names and versions (public data) to the npm registry.
  (cd "$EXPORT/web" && bun audit --audit-level=high "${web_ignore[@]}") >"$WORK/audit-bun.log" 2>&1 &
  bun_pid=$!
  # pip-audit reports no severity, so any known vulnerability fails the gate.
  pip-audit --no-deps --disable-pip --progress-spinner off "${py_ignore[@]}" -r "$WORK/req.txt" >"$WORK/audit-pip.log" 2>&1 &
  pip_pid=$!

  wait "$bun_pid" || bun_rc=$?
  cat "$WORK/audit-bun.log"
  wait "$pip_pid" || pip_rc=$?
  cat "$WORK/audit-pip.log"

  [ "$bun_rc" -eq 0 ] || fail 5 "bun audit: high or critical advisory in web/"
  [ "$pip_rc" -eq 0 ] || fail 5 "pip-audit: known vulnerability in the pipeline lock"
  echo ok
}

lane_python() {
  step 6 "python static analysis and tests"
  export PYTHONDONTWRITEBYTECODE=1
  poetry -C "$EXPORT/pipeline" check --lock || fail 6 "inconsistent Python lockfile"
  # Linters run on the export, never on the working tree; --no-cache keeps them from writing into it.
  "$VENV/bin/ruff" check --no-cache "$EXPORT/scripts" || fail 6 "policy lint"
  "$VENV/bin/ruff" format --check --no-cache "$EXPORT/scripts" || fail 6 "policy lint"
  (cd "$EXPORT/pipeline" && "$VENV/bin/ruff" check --no-cache . && "$VENV/bin/ruff" format --check --no-cache . && "$VENV/bin/python" -m pytest -q -p no:cacheprovider) \
    || fail 6 "ruff (lint with security rules, or format) or pytest"
  if [ "$has_real_data" -eq 1 ]; then
    (cd "$EXPORT/pipeline" && "$VENV/bin/python" check.py) || fail 7 "pipeline/check.py"
  else
    echo "no web/public/data/models.json: pipeline/check.py skipped"
  fi
  echo ok
}

lane_web_static() {
  step 6 "web static analysis and unit tests"
  (cd "$EXPORT/web" && bun run typecheck && bun run lint && bun test) || fail 6 "tsc, biome or bun test"
  if [ "$has_real_data" -eq 1 ]; then
    (cd "$EXPORT/web" && bun scripts/check-journeys.ts) || fail 7 "web/scripts/check-journeys.ts"
    (cd "$EXPORT/web" && bun scripts/check-home.ts) || fail 7 "web/scripts/check-home.ts"
    (cd "$EXPORT/web" && bun scripts/check-ladder.ts) || fail 7 "web/scripts/check-ladder.ts"
  else
    echo "Fixture build only. Real-data validation is required before release."
  fi
  echo ok
}

lane_web_build_ui() {
  step 7 "web build, bundle budget, and browser UI checks"
  if [ "$has_real_data" -eq 0 ]; then
    # Real data is git-ignored; build against the generated stand-in so the page plugin finds models.json.
    (cd "$EXPORT/web" && bun run fake-data >/dev/null && cp public/data/fake/{models,words}.json public/data/) || fail 7 "fixture generation"
  fi
  # typecheck runs in web-static, so skip duplicate tsc --noEmit here.
  (cd "$EXPORT/web" && bun scripts/build-research.ts && bunx vite build >/dev/null && bun scripts/build-seo.ts >/dev/null) || fail 7 "web build"
  local DIST="$EXPORT/web/dist" f name bytes
  for f in index.html explore.html moved.js journey.html compare.html learnings.html research/index.json _headers llms.txt models/index.html words/index.html questions/index.html 404.html sitemap.xml; do
    [ -f "$DIST/$f" ] || fail 7 "dist/$f is missing from the build"
  done
  # One budget per entry (scripts/bundle-budget.txt): home = index-*.js and the word pairs it loads later, journey = journey-*.js,
  # research = shared-research-*.js (Compare and Learnings), explore includes the other shared chunks.
  local -A budget=() gz=([explore]=0 [home]=0 [journey]=0 [research]=0)
  while IFS=$'\t' read -r name bytes; do
    case "$name" in explore | home | journey | research) [[ "$bytes" =~ ^[0-9]+$ ]] && budget[$name]=$bytes ;; esac
  done <"$EXPORT/scripts/bundle-budget.txt"
  for name in explore home journey research; do [ -n "${budget[$name]:-}" ] || fail 7 "scripts/bundle-budget.txt has no '$name<TAB>bytes' line"; done
  for f in "$DIST"/assets/*.js; do
    case "${f##*/}" in index-* | shared-_drift-*) name=home ;; journey-*) name=journey ;; shared-research-*) name=research ;; *) name=explore ;; esac
    gz[$name]=$((${gz[$name]} + $(gzip -9c "$f" | wc -c)))
  done
  for name in explore home journey research; do
    echo "JS gzip $name: ${gz[$name]} bytes (budget ${budget[$name]})"
    [ "${gz[$name]}" -gt 0 ] || fail 7 "missing JS bundle $name"
    [ "${gz[$name]}" -le "${budget[$name]}" ] || fail 7 "JS bundle '$name' is ${gz[$name]} bytes gzip, over its budget ${budget[$name]} (scripts/bundle-budget.txt)"
  done
  step 8 "browser UI checks on the built site"
  (cd "$EXPORT/web" && bun run test:seo) || fail 8 "SEO checks failed"
  (cd "$EXPORT/web" && bun run test:ui) || fail 8 "UI checks failed (install Chromium with cd web && bun run install:ui)"
  echo ok
}

launch_lane() {
  local name=$1 fn=$2
  "$fn" >"$WORK/lane-$name.log" 2>&1 &
  local pid=$!
  lane_name[$pid]=$name
  lane_start[$pid]=$EPOCHREALTIME
}

step "lanes" "running 5 independent verification lanes in parallel"
launch_lane cost-and-secrets lane_cost_and_secrets
launch_lane audits lane_audits
launch_lane python lane_python
launch_lane web-static lane_web_static
launch_lane web-build-ui lane_web_build_ui

while [ "${#lane_name[@]}" -gt 0 ]; do
  done_pid=""
  rc=0
  wait -n -p done_pid || rc=$?
  [ -n "$done_pid" ] || break
  name=${lane_name[$done_pid]}
  elapsed=$(fmt_elapsed "${lane_start[$done_pid]}" "$EPOCHREALTIME")
  unset "lane_name[$done_pid]" "lane_start[$done_pid]"
  if [ "$rc" -ne 0 ]; then
    printf '\n[lane %s] FAILED (%s)\n' "$name" "$elapsed" >&2
    cat "$WORK/lane-$name.log" >&2
    for pid in "${!lane_name[@]}"; do
      kill_tree "$pid"
    done
    wait 2>/dev/null || true
    exit 1
  fi
  printf '[lane %s] ok (%s)\n' "$name" "$elapsed"
done

printf '\nGATE PASSED (%s)\n' "$(fmt_elapsed "$gate_start" "$EPOCHREALTIME")"
