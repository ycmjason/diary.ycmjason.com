/**
 * OpenRouter's own router over the whole free pool. Always the last link in the final fallback
 * batch: when the picked models are rate-limited upstream, OpenRouter still has the rest of the
 * free pool.
 */
export const FREE_ROUTER = 'openrouter/free';

/** Non-empty OpenRouter fallback batch (capped at 3 entries to match OpenRouter's `models` limit). */
export type ModelBatch = readonly [string, ...string[]];

/**
 * Squaring concentrates the draw at the front of the intelligence-ranked tier-1 pool: out of ten,
 * the top model wins ~32% of picks and the top three ~55%, while the tail still spreads load.
 */
const INTELLIGENCE_BIAS = 2;

export const isFreeModelId = (id: string): boolean => id === FREE_ROUTER || id.endsWith(':free');

export const isConcreteFreeModelId = (id: string): boolean =>
  id !== FREE_ROUTER && id.endsWith(':free');

/**
 * Deterministic PRNG (FNV-1a 32-bit hash -> Mulberry32) yielding floats in `[0, 1)`.
 * Case-insensitive so uppercase/lowercase UUID representations seed identically.
 */
export const makeSeededRandom = (seed: string): (() => number) => {
  const normalized = seed.toLowerCase();
  let hash = 2_166_136_261;
  for (let index = 0; index < normalized.length; index++) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  let state = hash >>> 0;

  return () => {
    state = (state + 0x6d2b_79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const dedupeConcreteFree = (models: readonly string[], seen: Set<string>): readonly string[] => {
  const result: string[] = [];
  for (const id of models) {
    if (!isConcreteFreeModelId(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
};

const orderWithoutReplacement = (
  models: readonly string[],
  nextRandom: () => number,
  bias: number,
): readonly string[] => {
  const remaining = [...models];
  const ordered: string[] = [];
  while (remaining.length > 0) {
    const unit = Math.min(Math.max(nextRandom(), 0), 1 - Number.EPSILON);
    const index = Math.floor(unit ** bias * remaining.length);
    const [picked] = remaining.splice(index, 1);
    if (picked !== undefined) ordered.push(picked);
  }
  return ordered;
};

/**
 * Builds up to two OpenRouter fallback batches (at most 3 models each), always ending with
 * `openrouter/free` on the final batch.
 *
 * Orders each full tier *before* filtering `cooledDown` IDs so cooling down one model does not
 * perturb a sticky session's unaffected selections. Scored `tier1` models always precede unscored
 * `tier2` backups.
 */
export const planModelBatches = ({
  tier1,
  tier2 = [],
  cooledDown,
  nextRandom = Math.random,
}: {
  readonly tier1: readonly string[];
  readonly tier2?: readonly string[] | undefined;
  readonly cooledDown?: ReadonlySet<string> | undefined;
  readonly nextRandom?: (() => number) | undefined;
}): readonly [ModelBatch] | readonly [ModelBatch, ModelBatch] => {
  const seen = new Set<string>();
  const cleanTier1 = dedupeConcreteFree(tier1, seen);
  const cleanTier2 = dedupeConcreteFree(tier2, seen);

  const orderedTier1 = orderWithoutReplacement(cleanTier1, nextRandom, INTELLIGENCE_BIAS);
  const orderedTier2 = orderWithoutReplacement(cleanTier2, nextRandom, 1);

  const healthy = [...orderedTier1, ...orderedTier2].filter(
    id => cooledDown === undefined || !cooledDown.has(id),
  );

  const [m0, m1, m2, m3, m4] = healthy;
  if (m0 === undefined) return [[FREE_ROUTER]];
  if (m1 === undefined) return [[m0, FREE_ROUTER]];
  if (m2 === undefined) return [[m0, m1, FREE_ROUTER]];
  if (m3 === undefined) return [[m0, m1, m2], [FREE_ROUTER]];
  if (m4 === undefined) {
    return [
      [m0, m1, m2],
      [m3, FREE_ROUTER],
    ];
  }
  return [
    [m0, m1, m2],
    [m3, m4, FREE_ROUTER],
  ];
};
