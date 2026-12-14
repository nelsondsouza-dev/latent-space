#!/usr/bin/env bash
# Read-only preflight for a dedicated Workers Free account. No deployment or account changes.
set -euo pipefail

# Never print billing data. Empty output, a login error or an unexpected format must fail.
subscriptions=$(cf accounts subscriptions get --per-page 50)
if ! jq -se 'length == 1 and (.[0] | type == "array" and length == 0)' <<<"$subscriptions" >/dev/null; then
  echo "Stop. Confirm a subscription-free account before enabling public scores." >&2
  exit 1
fi
methods=$(cf accounts billing payment-methods list)
if ! jq -se 'length == 1 and (.[0] | type == "array")' <<<"$methods" >/dev/null; then
  echo "Could not verify billing status." >&2
  exit 1
fi
if jq -e 'length > 0' <<<"$methods" >/dev/null; then
  echo "Payment method present. A future Workers Paid upgrade would expose this account to overages." >&2
fi
echo "No account subscriptions listed. Verify Workers Free on the target account before release."
