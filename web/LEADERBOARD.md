# Journey leaderboard

The local preview uses the published word lists and a disposable Cloudflare Workers and D1 emulator. The static release has no score client, API route or database binding. The preview needs real data in `web/public/data` and a local Wrangler installation (tested with 4.173.1).

## Try it locally

From `web/`, prepare the filtered neighbour files and a temporary database.

```sh
preview=$(bun scripts/score-preview.ts)
wrangler d1 execute DB --config "$preview/wrangler.json" --local --file scripts/scores.sql
wrangler dev --config "$preview/wrangler.json" --local --ip 127.0.0.1 --port 8789
```

In a second terminal, run `bun run dev --mode leaderboard --host 127.0.0.1 --port 4481 --strictPort` from `web/`. Open the [leaderboard](http://127.0.0.1:4481/leaderboard.html) directly or follow the link above the word pair in [Journey](http://127.0.0.1:4481/journey.html). Choose Post score after finishing to join. The first submission requires a deliberate choice, including when the name is blank. Run `node test/score-preview.mjs` against a fresh preview to exercise the flow in Chromium. The SQL and service tests run with `bun test` without a Worker login.

From a puzzle, **Back to game** and the Journey tab return to that puzzle even after browsing other difficulties. **Play this pair** opens the puzzle shown on a different board. Switching boards keeps a single browser history entry. Run `node test/score-navigation.mjs` to check returns, saved progress and mixed runs using simulated rankings without posting scores.

## Scoring

- Each UTC day has a board per word pair and model. Switching models enters a separate board for that pair, shared by all four starting models.
- A submission includes a route of up to 64 hops. The service checks endpoints and every directed step. It rejects hidden words and self-links, and derives the score from the route. Hints are allowed.
- Each browser keeps a random key for the board. The server saves its day-specific digest, optional display name and best hop count. Retrying cannot add a second score for that key. Equal scores share a rank. The finish panel shows five scores and the full page shows up to twenty. Both order ties by digest. A returning player sees their own rank even outside the top twenty. Viewing a board writes nothing to the database.
- Names are public nicknames, with no claim of ownership. Clearing browser storage loses the removal key. A valid route proves a possible result. It cannot prove human play or prevent one person using several browsers.
- The board resets at midnight UTC. Hourly cleanup deletes older rows in bounded batches. Quota exhaustion can delay cleanup. The service never stores the submitted route or an IP address in D1.

## Ties in the preview

Players with the same hop count share a rank. The browser can influence which tied names appear first because it supplies the key used to order them. This matters when a tie spans the last visible row. Before enabling public scoring, review how tied names are selected for display.

## Cost boundary

The local preview has no route to a hosted database. Keep the static build separate. A public launch requires an independent service, an explicit origin, a version-matched graph snapshot and a reviewed change to enable the client. There is no automatic deployment.

Run `scripts/check-score-account.sh` from `web/` with the Cloudflare CLI targeting the intended account. The check is read-only. Missing or ambiguous subscription data fails the check. A payment method generates a warning. Confirm **Workers Free** in the account dashboard before launch. The subscription check alone cannot prove continued free status. A dedicated free account isolates other Workers from quota exhaustion. Disable public scoring before any paid upgrade.

On [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) and [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/), exhausted daily quotas reject operations. The per-IP limiter, body limit, indexed top five and hop counts reduce load. None sets a spending cap on a paid account. The service rejects requests unless its enable flag is explicitly on. There is no polling, background submission or automatic retry. Players can close the panel and keep playing if the service stops.
