import type { createOpenRouterText } from '@tanstack/ai-openrouter';

// OpenRouter's live catalogue is wider than the adapter's literal model union.
export type OpenRouterModel = Parameters<typeof createOpenRouterText>[0];

// OpenRouter's own router over the whole free pool. Always the last link in the chain:
// when the models we picked are all rate-limited upstream — which free models regularly
// are — it still has the rest of the pool to reach for.
const FREE_ROUTER = 'openrouter/free' as OpenRouterModel;

// Squaring concentrates the draw at the front of the pool: out of ten, the top model wins
// ~32% of picks and the top three ~55%, while the tail still comes up often enough to
// spread the load. Raise the exponent to lean harder on intelligence, lower it to spread
// wider.
const INTELLIGENCE_BIAS = 2;

const pickBiased = (models: OpenRouterModel[]): OpenRouterModel | undefined =>
  models[Math.floor(Math.random() ** INTELLIGENCE_BIAS * models.length)];

/**
 * Everyone who asks OpenRouter for the best free model gets the same ranking back, so the
 * smartest model is also the most contended one. Picking out of a wider pool trades a
 * little intelligence for a much better chance that the model is free to answer at all.
 *
 * Drawn fresh for every turn rather than once per visit, so re-asking a question that just
 * failed reaches different models instead of knocking twice on the same shut door.
 *
 * OpenRouter rejects a fallback list longer than three and FREE_ROUTER takes the last
 * slot, so two come out of the pool.
 */
export const pickModels = (pool: OpenRouterModel[]): [OpenRouterModel, ...OpenRouterModel[]] => {
  const first = pickBiased(pool);
  if (!first) return [FREE_ROUTER];

  const second = pickBiased(pool.filter(id => id !== first));
  return second ? [first, second, FREE_ROUTER] : [first, FREE_ROUTER];
};
