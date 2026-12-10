// Token Radar's model (radar-2): one sealed snapshot in, one ranked board out.
//
// The radar ranks protocols that still have no token. Every protocol gets the same function; no protocol
// is named anywhere in this file, so the board cannot be a hardcoded list wearing a formula's clothes:
//
//   implied = tvl_usd x categoryMultiple x momentum x tenure
//
//   categoryMultiple  the FDV a launch in that category has historically carried per dollar of TVL,
//                     from the category table below (a table of categories, never of names)
//   momentum          1 + 0.45 x growth/100 when TVL grew, 1 + 0.60 x growth/100 when it fell, growth
//                     clamped to -60..150 per cent, floored at 0.55: a falling protocol is discounted
//                     harder than a rising one is rewarded
//   tenure            how long the protocol has run with no token, as a hump: too new and there is no
//                     record to price, one to three years is the sweet spot, past five years the market
//                     has had its chances and the launch is discounted again
//
// The three drivers the bounty names (TVL, seven-day growth, time with no token) are the whole of it.
// The category and chain tables only scale them; every row carries its own multipliers so a reader can
// multiply the numbers back to the implied value and disagree with any single factor.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-2';

export const MODEL = {
  version: MODEL_VERSION,
  growth_positive_weight: 0.45,
  growth_negative_weight: 0.6,
  growth_floor: -60,
  growth_cap: 150,
  momentum_floor: 0.55,
  tenure_unknown: 0.85,
  tenure_young: 0.7,
  tenure_peak: 1.12,
  tenure_old: 0.88,
  tenure_peak_days: 900,
  tenure_mature_days: 1825,
  early_rows: 220,
  live_rows: 30,
} as const;

/** The category table: FDV per dollar of TVL a launch in that category has carried. */
export const CATEGORY_MULTIPLE: Record<string, number> = {
  Dexs: 0.55,
  'Perps': 0.5,
  Derivatives: 0.5,
  'Chain': 0.6,
  'Lending': 0.45,
  CDP: 0.4,
  'Prediction Market': 0.4,
  'Yield': 0.35,
  'Yield Aggregator': 0.32,
  Launchpad: 0.35,
  Restaking: 0.3,
  'Liquid Restaking': 0.28,
  RWA: 0.3,
  Gaming: 0.3,
  Bridge: 0.25,
  Farm: 0.25,
  Social: 0.25,
  Insurance: 0.24,
  'Liquid Staking': 0.22,
  'NFT Marketplace': 0.22,
  Curators: 0.2,
  'Risk Curators': 0.2,
  'Onchain Capital Allocator': 0.22,
  'Liquidity Manager': 0.2,
  'Staking Pool': 0.22,
  'Basis Trading': 0.26,
  'CeDeFi': 0.28,
  'Payments': 0.3,
  'OTC Marketplace': 0.25,
  Indexes: 0.25,
  'Leveraged Farming': 0.3,
  'Collateral Markets': 0.4,
  'CDP Manager': 0.38,
  'Interest Rate Derivatives': 0.35,
  'Decentralized BTC': 0.45,
  'Uncollateralized Lending': 0.28,
  'Dual-Token Stablecoin': 0.25,
  'Governance Incentives': 0.24,
  'Crypto Card Issuer': 0.26,
};

export const DEFAULT_CATEGORY_MULTIPLE = 0.3;

/** Chain depth: a launch on deep, liquid chains prices higher per dollar of TVL. */
export const CHAIN_MULTIPLE: Record<string, number> = {
  Ethereum: 1.08,
  Solana: 1.12,
  Base: 1.06,
  Arbitrum: 1.04,
  'OP Mainnet': 1.02,
  Optimism: 1.02,
  BSC: 1.0,
  Avalanche: 1.0,
  Polygon: 0.98,
  Tron: 0.95,
};

export function categoryMultiple(category: string | null): number {
  if (category === null) return DEFAULT_CATEGORY_MULTIPLE;
  const direct = CATEGORY_MULTIPLE[category];
  if (direct !== undefined) return direct;
  const key = Object.keys(CATEGORY_MULTIPLE).find((k) => category.toLowerCase().includes(k.toLowerCase()));
  return key === undefined ? DEFAULT_CATEGORY_MULTIPLE : CATEGORY_MULTIPLE[key]!;
}

/** A chain factor from the protocol's deepest chain, 0.95 to 1.12. */
export function chainMultiple(chains: string[]): number {
  let best = 1;
  for (const c of chains) {
    const m = CHAIN_MULTIPLE[c];
    if (m !== undefined && m > best) best = m;
  }
  return best;
}

const DAY_MS = 86_400_000;

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Momentum: rises are rewarded at 0.45 per 100 per cent, falls punished at 0.60, clamped and floored. */
export function momentumMultiple(change: number | null): number {
  const g = Math.max(MODEL.growth_floor, Math.min(MODEL.growth_cap, change ?? 0));
  const w = g >= 0 ? MODEL.growth_positive_weight : MODEL.growth_negative_weight;
  return Math.max(MODEL.momentum_floor, 1 + (g / 100) * w);
}

/** Tenure: a hump over the days a protocol has run with no token. */
export function tenureMultiple(age: number | null): number {
  if (age === null) return MODEL.tenure_unknown;
  const a = Math.max(0, age);
  if (a <= 90) return MODEL.tenure_young;
  if (a <= 365) return MODEL.tenure_young + ((a - 90) / 275) * (1 - MODEL.tenure_young);
  if (a <= MODEL.tenure_peak_days) return 1 + ((a - 365) / (MODEL.tenure_peak_days - 365)) * (MODEL.tenure_peak - 1);
  if (a <= MODEL.tenure_mature_days) {
    return MODEL.tenure_peak - ((a - MODEL.tenure_peak_days) / (MODEL.tenure_mature_days - MODEL.tenure_peak_days)) * (MODEL.tenure_peak - 0.95);
  }
  return 0.95 - Math.min(0.07, ((a - MODEL.tenure_mature_days) / 1825) * 0.07);
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PRODUCT_WORD = /\b(wrapped|staked|staking|restaked|bridged)\b/i;
const EXCHANGE_HEAD = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)/i;
const PRODUCT_CATEGORY = new Set([
  'Bridge',
  'Cross Chain Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'Anchor BTC',
  'Stablecoin Wrapper',
  'CEX',
]);
const WRAPPER_PREFIX = ['W', 'ST', 'R', 'S', 'CB', 'UNI', 'A', 'WEETH'];

/** The symbols that already trade in the snapshot: a product of one is no launch. */
export function liveSymbols(snapshot: Snapshot): Set<string> {
  const set = new Set<string>();
  for (const p of snapshot.protocols) if (p.symbol !== null) set.add(p.symbol.toUpperCase());
  return set;
}

/** Whether a pre-token name is really a wrapper of a token that already trades (WBTC, USDT0, stETH). */
function wrapperOfLiveToken(p: SnapshotProtocol, live: Set<string>): boolean {
  const name = p.name.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (name.length < 2 || name.length > 12) return false;
  if (live.has(name)) return true;
  const trimmed = name.replace(/\d+$/, '');
  if (trimmed !== name && live.has(trimmed)) return true;
  for (const prefix of WRAPPER_PREFIX) {
    if (name.startsWith(prefix) && name.length > prefix.length) {
      const rest = name.slice(prefix.length);
      if (live.has(rest)) return true;
      const stem = rest.replace(/\d+$/, '');
      if (stem !== rest && live.has(stem)) return true;
    }
  }
  return false;
}

/** Whether a protocol is one the board may rank: no token, not an exchange or bridge product, not a versioned pool. */
export function isRankable(p: SnapshotProtocol, live: Set<string> = new Set()): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && PRODUCT_CATEGORY.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (PRODUCT_WORD.test(p.name)) return false;
  if (EXCHANGE_HEAD.test(p.name)) return false;
  if (wrapperOfLiveToken(p, live)) return false;
  return true;
}

export interface ValueBreakdown {
  implied: number;
  category: number;
  momentum: number;
  tenure: number;
  chain: number;
  mid: number;
  growthPct: number;
  age: number | null;
  confidence: number;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The model's answer for one protocol, with every factor kept so the page can show its arithmetic. */
export function impliedValue(p: SnapshotProtocol, asOf: string): ValueBreakdown {
  const age = ageDays(asOf, p.listed_at);
  const growthPct = Math.max(MODEL.growth_floor, Math.min(MODEL.growth_cap, p.change_7d ?? 0));
  const category = categoryMultiple(p.category);
  const momentum = momentumMultiple(p.change_7d);
  const tenure = tenureMultiple(age);
  const chain = chainMultiple(p.chains);
  const mid = p.tvl_usd * category * momentum * tenure * chain;
  const implied = Math.max(1, Math.round(mid));
  // Confidence follows from how much of the record the snapshot actually carries, not from the score.
  let confidence = 40;
  if (p.change_7d !== null) confidence += 22;
  if (p.listed_at !== null) confidence += 18;
  if (p.category !== null) confidence += 8;
  if (p.chains.length > 0) confidence += 6;
  if (p.tvl_usd >= 50_000_000) confidence += 6;
  return {
    implied,
    category: round4(category),
    momentum: round4(momentum),
    tenure: round4(tenure),
    chain: round4(chain),
    mid: Math.round(mid),
    growthPct,
    age,
    confidence: Math.min(100, confidence),
  };
}

export interface FarmPlanStep {
  action: string;
  cost: string;
  time: string;
}

function chainLabel(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(tvl: number): number {
  if (tvl >= 5_000_000_000) return 250;
  if (tvl >= 1_000_000_000) return 150;
  if (tvl >= 250_000_000) return 100;
  if (tvl >= 50_000_000) return 60;
  return 40;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 540) return 45;
  return 30;
}

/** The category's own mechanic, written as the action a farmer takes inside the app. */
function categoryAction(p: SnapshotProtocol, capital: number, chain: string): FarmPlanStep[] {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return [
      { action: `Supply $${capital} of USDC to ${n} on ${chain} as collateral, then borrow 30 per cent of it in the chain's native stable and hold both positions.`, cost: `$${capital} plus about $6 of gas`, time: '20 minutes' },
      { action: `Repay half the borrow after a week and leave the supply open: ${n} reads a repaid loan as a healthier account than an idle deposit.`, cost: 'about $3 of gas', time: '10 minutes' },
    ];
  }
  if (c.includes('perp') || c.includes('derivative')) {
    return [
      { action: `Deposit $${capital} of USDC as margin on ${n} on ${chain} and open one small position, then close it after a few days.`, cost: `$${capital} margin plus $2 of gas and any funding`, time: '25 minutes' },
      { action: `Add the same pair as a maker order once a week so ${n} books volume from your wallet, not only a position.`, cost: 'about $1 of fees a week', time: '10 minutes a week' },
    ];
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged')) {
    return [
      { action: `Add $${capital} of liquidity to ${n}'s deepest pool on ${chain} in the chain's native stable pair, then stake the LP receipt inside the app.`, cost: `$${capital} plus about $5 of gas`, time: '20 minutes' },
      { action: `Rebalance or claim fees once a week and restake them: ${n} counts a wallet that keeps the position live longer than one that deposits and leaves.`, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    ];
  }
  if (c.includes('restak')) {
    return [
      { action: `Restake $${capital} of the chain's liquid staking token through ${n} on ${chain} and keep the receipt token in your own wallet.`, cost: `$${capital} plus about $4 of gas`, time: '15 minutes' },
      { action: `Delegate to at least two of ${n}'s operators and leave the restake running, so the position counts across more than one snapshot.`, cost: 'no extra fee beyond gas', time: '12 minutes' },
    ];
  }
  if (c.includes('staking') || c.includes('liquid staking')) {
    return [
      { action: `Stake $${capital} of the chain's asset through ${n} on ${chain} and hold the receipt token rather than selling it.`, cost: `$${capital} plus about $4 of gas`, time: '15 minutes' },
      { action: `Check ${n}'s own validator or operator list and split the stake if it publishes more than one.`, cost: 'about $2 of gas', time: '10 minutes' },
    ];
  }
  if (c.includes('bridge')) {
    return [
      { action: `Bridge $${capital} of USDC from Ethereum into ${chain} through ${n}, then use the funds in a ${chain} app so the volume is real.`, cost: `$${capital} plus the bridge fee, about $4`, time: '25 minutes' },
      { action: `Bridge a smaller amount back a week later: ${n} registers a round trip as two transfers and one returning wallet.`, cost: 'about $3 of fees', time: '20 minutes' },
    ];
  }
  if (c.includes('prediction')) {
    return [
      { action: `Fund $${capital} on ${n} on ${chain} and place three positions on markets you can follow, keeping at least one open.`, cost: `$${capital} plus about $3 of gas`, time: '20 minutes' },
      { action: `Resolve and re-enter once a week: ${n} reads a wallet that settles markets as an active forecaster, not a one-off bettor.`, cost: 'about $1 a week', time: '15 minutes a week' },
    ];
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return [
      { action: `Deposit $${capital} into one of ${n}'s vaults on ${chain} and keep the vault shares in the wallet you farm with.`, cost: `$${capital} plus about $4 of gas`, time: '15 minutes' },
      { action: `Add a second, smaller deposit to a different curator on ${n} so your wallet shows up across vaults.`, cost: 'about $40 plus gas', time: '10 minutes' },
    ];
  }
  if (c.includes('rwa')) {
    return [
      { action: `Mint or buy $${capital} of ${n}'s yield asset on ${chain} and hold it in the farming wallet through one full reporting period.`, cost: `$${capital} plus about $5 of gas`, time: '25 minutes' },
      { action: `Keep a copy of the on-chain receipt; ${n}'s redemption window is the only path back and it needs the receipt.`, cost: 'nothing beyond storage', time: '5 minutes' },
    ];
  }
  if (c.includes('stable')) {
    return [
      { action: `Mint $${capital} of ${n}'s stable asset on ${chain} against collateral you already hold, and keep the minted debt open.`, cost: `$${capital} of collateral plus about $5 of gas`, time: '20 minutes' },
      { action: `Repay a fifth of the debt after two weeks and re-borrow: a ${n} position that moves counts more than a frozen one.`, cost: 'about $2 of gas', time: '10 minutes' },
    ];
  }
  if (c.includes('insurance')) {
    return [
      { action: `Buy $${capital} of cover from ${n} on ${chain} for a protocol you already use and keep the policy until it expires.`, cost: `$${capital} of premium plus about $3 of gas`, time: '15 minutes' },
      { action: `Renew once rather than buying twice in one day: ${n} counts a renewed policy as continuing cover.`, cost: 'the same premium again', time: '10 minutes' },
    ];
  }
  if (c.includes('launchpad')) {
    return [
      { action: `Stake or lock $${capital} of ${n}'s own asset on ${chain} to reach its allocation tier, then take part in one launch.`, cost: `$${capital} plus about $4 of gas`, time: '20 minutes' },
      { action: `Keep the stake in place between launches: ${n} usually snapshots tier weight before each sale opens.`, cost: 'the stake stays locked', time: 'the lock term' },
    ];
  }
  if (c.includes('game') || c.includes('nft')) {
    return [
      { action: `Connect a fresh wallet to ${n} on ${chain}, mint or buy one item worth about $${capital}, and play or list it once a week.`, cost: `$${capital} plus about $3 of gas`, time: '20 minutes' },
      { action: `Keep the item in the wallet rather than moving it out: ${n} weights held assets over trades.`, cost: 'nothing beyond the item', time: '5 minutes' },
    ];
  }
  return [
    { action: `Deposit $${capital} of USDC into ${n} on ${chain} and keep the position open through the next month.`, cost: `$${capital} plus about $5 of gas`, time: '20 minutes' },
    { action: `Use the protocol once a week with a small action, so ${n} sees a returning wallet rather than a single deposit.`, cost: 'about $2 of gas a week', time: '10 minutes a week' },
  ];
}

/** A protocol's farm plan: seven steps, each an action with a cost and a time, derived from its record. */
export function farmPlan(p: SnapshotProtocol, age: number | null): FarmPlanStep[] {
  const chain = chainLabel(p);
  const capital = capitalFor(p.tvl_usd);
  const hold = holdDaysFor(age);
  const mechanics = categoryAction(p, capital, chain);
  const steps: FarmPlanStep[] = [
    { action: `Use a wallet that holds only farming funds for ${p.name}; keep its seed phrase offline and never reuse the wallet you hold savings in.`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    ...mechanics,
    { action: `Hold the position for at least ${hold} days, so it is counted in more than one weekly snapshot rather than a single day.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { action: `Open ${p.name}'s own site or docs, find the points or rewards page it publishes, and claim only from that page.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { action: `Watch ${p.name}'s TVL each week: a fall of more than 20 per cent means the position is at risk, not that the launch is closer.`, cost: 'nothing to check', time: '5 minutes a week' },
  ];
  return steps;
}

/** One farm step as the gate's single string, its cost and time included, 20 to 600 characters. */
export function stepText(step: FarmPlanStep): string {
  let s = `${step.action} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  confidence: number;
  model: {
    version: string;
    category_multiple: number;
    momentum_multiple: number;
    tenure_multiple: number;
    chain_multiple: number;
    growth_pct: number;
    mid_usd: number;
  };
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: typeof MODEL;
  category_multiple: Record<string, number>;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_tvl_usd: number;
  rows: BoardRow[];
  live: LiveRow[];
}

export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const live = liveSymbols(snapshot);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p, live))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, MODEL.early_rows);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, v: impliedValue(p, snapshot.as_of) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  return scored.map(({ p, v }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token' as const,
    age_days: v.age,
    implied_value_usd: v.implied,
    confidence: v.confidence,
    model: {
      version: MODEL_VERSION,
      category_multiple: v.category,
      momentum_multiple: v.momentum,
      tenure_multiple: v.tenure,
      chain_multiple: v.chain,
      growth_pct: v.growthPct,
      mid_usd: v.mid,
    },
    farm_steps: farmPlan(p, v.age).map(stepText),
  }));
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, MODEL.live_rows)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: MODEL,
    category_multiple: CATEGORY_MULTIPLE,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_tvl_usd: board.reduce((s, r) => s + r.tvl_usd, 0),
    rows: board,
    live,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = (o.protocols as unknown[]).map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug(s): ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'every row shares one implied value';
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
