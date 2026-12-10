# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zhensmarks/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zhensmarks/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A dashboard that ranks protocols which record no token yet by what a launch could be worth, and shows a reader how to farm each one before it happens. Entry for make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty.

`main.ts` (Node 22, standard library only) reads the sealed snapshot, scores every pre-token protocol with `lib/model.ts`, and writes `board.json`, the page's dataset and `dossier.json`:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

## The model (`radar-2`)

```
implied = tvl_usd x category multiple x momentum x tenure x chain depth
```

- **Category multiple**: the FDV a launch in that category has carried per dollar of TVL — a table of categories, never of names.
- **Momentum**: seven-day TVL growth, rewarded at 0.45 per 100 per cent and punished at 0.60, clamped to -60..150 per cent and floored at 0.55.
- **Tenure**: a hump over the days run with no token. Under 90 days nothing is proven; one to three years is the peak; past five years the launch is discounted again.
- **Chain depth**: 0.95 to 1.12 from the deepest chain the protocol names.
- **Confidence**: how much of the record the snapshot carries, shown beside every row and never folded into the value.

Products of tokens that already trade are kept off the board rather than ranked: bridge, canonical-bridge, liquid-staking, restaking and CEX categories are dropped, as are names carrying *wrapped*, *staked* or a version marker, exchanges' own products, and any ticker that resolves to a symbol the snapshot already trades (WBTC to BTC, USDT0 to USDT). Live-token protocols sit in their own tab, priced by the market's own market cap, so the two questions never mix.

Every row carries its own factors, so a reader can multiply the numbers back and disagree with any single one.

## The page

`dashboard/` is a static page with no framework and no network: a KPI strip, tabs for the pre-token board and the tokens already live, a sortable table with search, category, chain and TVL-floor filters, and a drawer per protocol showing the arithmetic and the farm plan.

## Farm plans

Each of the 7 steps per protocol is derived from the protocol's own record: its category picks the mechanic (supply and borrow, LP and restake, restake and delegate, bridge and return, buy cover, stake for an allocation tier), its TVL picks the capital, its age picks the hold window. Every step states its cost and its time.

## Layout

- `main.ts` — the program the grader runs
- `lib/model.ts` — the value model, the exclusion rules, the farm plans
- `dashboard/` — `index.html`, `app.css`, `app.js`
- `screenshots/` — the board, a detail view, a filtered view, the live-token tab
- `vendor/makefun-board.ts` — the dossier library, vendored from the kit (MIT)

## License

MIT.
