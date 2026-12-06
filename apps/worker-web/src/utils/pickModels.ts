/**
 * OpenRouter's own router over the whole free pool. Always the last link in the chain: when the
 * picked models are rate-limited upstream, OpenRouter still has the rest of the free pool.
 */
export const FREE_ROUTER = 'openrouter/free';

/**
 * Squaring concentrates the draw at the front of the pool: out of ten, the top model wins ~32% of
 * picks and the top three ~55%, while the tail still appears often enough to spread load.
 */
const INTELLIGENCE_BIAS = 2;

export const isFreeModelId = (id: string): boolean => id === FREE_ROUTER || id.endsWith(':free');

const pickBiased = (models: readonly string[], nextRandom: () => number): string | undefined => {
  if (models.length === 0) return undefined;
  const unit = Math.min(Math.max(nextRandom(), 0), 1 - Number.EPSILON);
  return models[Math.floor(unit ** INTELLIGENCE_BIAS * models.length)];
};

/**
 * Picks up to two distinct free models from the intelligence-ranked pool, always followed by
 * `openrouter/free`. OpenRouter caps fallback lists at three entries.
 */
export const pickModels = (
  pool: readonly string[],
  nextRandom: () => number = Math.random,
): readonly [string, ...string[]] => {
  const freeOnly = pool.filter(id => id !== FREE_ROUTER && id.endsWith(':free'));
  const first = pickBiased(freeOnly, nextRandom);
  if (first === undefined) return [FREE_ROUTER];

  const second = pickBiased(
    freeOnly.filter(id => id !== first),
    nextRandom,
  );
  return second === undefined ? [first, FREE_ROUTER] : [first, second, FREE_ROUTER];
};
