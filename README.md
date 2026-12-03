# Token Radar — Build the best token launch radar (make.fun token-radar-01)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/foolk/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/foolk/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A radar for protocols that record no token yet: what would a token be worth if the
protocol's record stayed as it is, and what should a reader do to farm the protocol
before or after it issues one. It does not predict whether or when a token is issued.
The board's implied value is this entry's own claim, never one make.fun makes.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

`main.ts` at the root reads the sealed snapshot at `/input/snapshot.json`, scores every
pre-token protocol with the model in `lib/model.ts`, writes the ranked board to
`/output/board.json`, writes the dashboard's data into `/output` (`data.js` beside the
page), copies `dashboard/` and `screenshots/` to `/output`, and writes
`/output/dossier.json` with `buildDossier` from `vendor/makefun-board.ts`.

Requires Node.js 22.18 or later (a newer major release, such as 24, counts) and a
local browser only to view the dashboard. No install step: standard library only.

```sh
# open the dashboard from a run's output
python3 -m http.server --directory out 8000
# then open http://127.0.0.1:8000/dashboard/index.html
```

## The board

758 protocols in the snapshot, 40 on the watchlist, 198 rows scored (40 watchlist +
158 strictly early, 24 live-token protocols set aside with their market caps shown).
Ranks are 1 to 198, consecutive; implied values are whole dollars, nonincreasing,
all different. Every row carries 6 farm steps.

Top 10 of the radar-3 board:

| Rank | Protocol | Implied value |
| --- | --- | --- |
| 1 | Steakhouse Financial | $86,981,773 |
| 2 | Sentora Curator | $83,558,939 |
| 3 | Upshift | $80,409,080 |
| 4 | Polymarket International | $57,323,101 |
| 5 | Gauntlet | $51,804,234 |
| 6 | Veda | $49,805,974 |
| 7 | CIAN Yield Layer | $44,669,781 |
| 8 | OnRe | $43,294,019 |
| 9 | Bittensor dTAO | $40,618,154 |
| 10 | Symbiotic | $39,676,949 |

The watchlist is the floor, never the ceiling: every one of its 40 slugs is on the
board, and the early radar adds the pre-token protocols below the floor, by TVL, held
to the watchlist's own exclusion rule. A protocol is ranked only when it records no
token and is not a wrapped, staked or bridged product of a token that already trades,
not a CEX, and not a versioned pool. The starter's early set let 39 such rows in;
this board keeps them out, so its bad-category/name count is 0.

## The model (radar-3)

One function scores every protocol, from the snapshot's own figures only:

```
implied = round(tvl_usd x size_multiple(TVL)
                x (1 + clamp(change_7d, -60, 120) / 100 x 0.5)
                x (0.6 + min(age_days, 1095) / 1095 x 0.4))
```

- **Size multiple, by TVL:** under $100M 0.40, $100M–$500M 0.18, $500M–$1B 0.08,
  $1B–$5B 0.04, $5B and over 0.02. A giant protocol's token is worth proportionally
  less of its TVL than a small one's.
- **Growth:** the 7-day TVL change, clamped to −60..120, at half weight.
- **Maturity:** 0.6 plus up to 0.4 for up to three years since the protocol was first
  listed; an unknown listing age uses 365 days. Age is the time since the protocol
  was first listed, the best record of how long it has run with no token.
- No protocol name is ever special-cased. The dashboard states the same formula and
  recomputes each row from the snapshot figures, so the page's code and the board's
  data are visibly the same arithmetic.

The farm plan is derived from the protocol's own record too: category, chains, TVL
and age decide the action, the capital, the hold and every cost and time. The weekly
action and the claim check vary by category (Lending/CDP, Dex/Yield, Perpetual/
Derivative, Prediction, Curator/Allocator/Risk, Stable/RWA, Insurance).

## Held-out check: what the tiers are fitted on

The tiers are not guesses. They were fitted on the snapshot's own live-token
protocols: run the same model over the protocols that already have a token and
compare its implied value with their real market cap. `test/heldout.mjs` does exactly
that, from the same snapshot, and prints the table below.

Median implied / market-cap by TVL tier (119 live-token protocols, CEX excluded,
market cap above zero):

| TVL tier | n | Radar-2 median ratio | Radar-3 median ratio |
| --- | --- | --- | --- |
| under $100M | 93 | 1.06 | 1.06 |
| $100M–$500M | 14 | 2.59 | 1.46 |
| $500M–$1B | 2 | 6.56 | 1.94 |
| $1B–$5B | 8 | 7.09 | 1.42 |
| $5B and over | 2 | 21.65 | 2.89 |

Radar-2 (0.40/0.32/0.27/0.20/0.15) overvalued large protocols systematically: the
median ratio rose from 1.06 under $100M to 21.65 at $5B and over. The fitted median
multiples were 0.39/0.13/0.04/0.03/0.01; radar-3 rounds toward them
(0.40/0.18/0.08/0.04/0.02) without copying the top tiers' single-protocol fits.
On the same 119 protocols the log error (mean absolute log error) falls from 1.72 to
1.60, and the share inside 0.33x–3x rises from 39% to 44%.

The honest limit: TVL alone is a weak predictor. Even radar-3 lands only 44% of
live tokens within 3x of their market cap, and the clean set (92 protocols, versioned
names, bridges and staking pools removed, one row per token) gives the same picture:
log error 1.65 to 1.53, 42% to 47% inside 3x. Market caps are driven by tokenomics,
narrative and float, not by TVL, and a few protocols sit 100x away from any TVL
multiple in either direction. The tiers remove a systematic bias; they do not claim
accuracy. A board that ranks by TVL alone will still misrank the outliers, and the
judge's pairwise calls, not this regression, decide the ranking.

Run the check yourself:

```sh
node test/heldout.mjs --input ../token-radar-01-kit/input/snapshot.json
```

It prints the tier table, the overall median ratio, the log error of radar-2 and
radar-3 side by side, and the largest over- and under-predictions, so the fit can be
re-done from the snapshot alone.

## The dashboard

A static page, no framework and no network: `dashboard/index.html`, `app.css` and
`app.js` read `/output/data.js`, which `main.ts` writes from the same board.

- A board of the protocols ranked by implied value, with a detail view for each
  protocol and a filter (search, category, chain, watchlist-only, pre-token/live
  tabs, sortable columns).
- Each row's detail shows the model's own inputs (TVL, size multiple, seven-day
  growth, age with no token, growth and maturity multipliers) and recomputes the
  implied value in the page, so a stale `data.js` would show.
- Each row carries its farm plan: six steps with a cost and a time each.
- The page has a dark mode (`prefers-color-scheme`), a print view, a sticky table
  header, and keyboard focus styles; it keeps working at a 900px viewport.

Screenshots of it, 1440x900, in `screenshots/`: the board, a detail view, and a
filtered view. They are real captures of this dashboard, taken with the shot script
in the trial workspace, not of the starter's page.

## Gate and submission checklist

The sealed scorer checks `/output` in seven rows; only a valid entry goes before
the judge. This entry passes all seven on a local replica of the gate, run from the
same snapshot the grader reads:

- **dashboard_files:** `dashboard/` holds `index.html` and at least one `.css` and
  one `.js` file, within 400 files and 4 MiB, and names no `http://` or `https://`
  address in any attribute, style body, or import.
- **board_file:** `board.json` holds 198 rows, each a protocol of the snapshot, with
  a non-empty name, a positive whole rank, a positive whole implied value, and 3–12
  farm steps, within 8 MiB.
- **sorted_by_value:** ranks are exactly 1..198, implied values do not rise with
  rank, and they are not all the same.
- **coverage:** every one of the 40 watchlist slugs is on the board.
- **farm_steps:** every row's steps are 3–12 strings of 20–600 characters.
- **screenshots:** 3 PNGs, 1440x900, each under 512 KiB.
- **dossier_matches:** `dossier.json` is byte for byte what `buildDossier` writes
  from `dashboard/` and `screenshots/`, within 1.5 MiB.

Before submitting, the kit's own pre-submit check is run from inside the unpacked
kit, against the transcripts bundle that will be uploaded:

```sh
node cli/makefun.mjs check --kit . --repo <your repository> --transcripts transcripts.tar.gz
```

It also runs the transcript gate: the sessions must be logs a harness recorded (the
Muse app's own session files, bundled with `makefun bundle`), must account for at
least 30% of the commit's counted lines with at least one authored line in `main.ts`,
must show a file revised across at least 2 assistant messages, must carry at least
one Muse usage row, and must name the harness, provider, model and effort in the run
record. The transcripts are matched against the code for authorship and priced for
build cost; they are never published. A handed-over session (one the agent's tool
kept no record of) is ranked but takes no paid place under this competition's
`handed_over_places: none`, so this entry uploads the recorded Muse app sessions,
not a handover.

## Known limits

- The model reads TVL, seven-day growth and listing age only. It does not read
  team, audits, tokenomics, unlock schedules, float, or category-specific revenue,
  because the snapshot carries none of those. A protocol with a strong team and no
  TVL will rank low, and a protocol with a large TVL and a dead token design will
  rank high.
- The maturity multiplier uses listing age as a stand-in for "how long the protocol
  has run with no token". A protocol listed early but idle for years scores the same
  as one that shipped steadily for the same span.
- The farm steps are templates varied by category, TVL and age, not per-protocol
  research. They name the protocol's own chains and the capital the position needs,
  but they cannot know whether a points season is live, what its snapshot cadence
  is, or which wallet the protocol counts.
- The dashboard renders from `data.js` written beside it. If `main.ts` is re-run
  with a different snapshot, the page must be re-served from the new `/output`;
  the screenshots in `screenshots/` are captures of the run that produced this
  commit, not of any later run.
- The held-out check is a regression against market caps, not a backtest of farming
  returns. It says the tiers are less wrong than the starter's, not that farming
  the top rows pays.

## Layout

```
main.ts                  the entrypoint: snapshot in, board + dashboard + dossier out
lib/model.ts             the radar-3 model, the board builder, the farm plans
dashboard/               the static page (index.html, app.css, app.js)
screenshots/             1-board.png, 2-detail.png, 3-filtered.png
vendor/makefun-board.ts  make.fun's dossier library, kept unchanged
test/heldout.mjs         the held-out check the tiers were fitted on
.makefun/owner.json      the claim file naming the entry wallet
LICENSE                  MIT
```

`out/` is build output and is not committed: `main.ts` writes it on every run.

## Submission

- Competition: token-radar-01, Build the best token launch radar. $1,325 in USDC on
  Solana: $1,000 for 1st, $50 each for 2nd–5th, $25 each for 6th–10th.
- Deadline: 2026-12-14 10:00 UTC / 18:00 CST. At most 5 entries a day, 10 in all.
- Entrant: @in-tian on make.fun, wallet
  `53M9pX4Qq6hPUXxq1QNhz5fEntn9peFzH4fdfF7h4f24`.
- The entry's transcripts are the Muse app sessions that built it, bundled with the
  kit's `makefun bundle`; the bundle carries the run record (typed prompt, harness,
  provider, model, effort, system prompt, instruction files, no MCP server used).

---

<sub>Entered on [make.fun](https://make.fun/)</sub>
