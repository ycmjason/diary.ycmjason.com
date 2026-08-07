import { chat, toolDefinition } from '@tanstack/ai';
import { createOpenRouterText } from '@tanstack/ai-openrouter';
import SYSTEM_PROMPT from './SYSTEM_PROMPT?raw';

const CV_URL = 'https://ycmjason.com/cv.md';

// OpenRouter's live catalogue is wider than the adapter's literal model union.
type OpenRouterModel = Parameters<typeof createOpenRouterText>[0];

type OpenRouterModelDescriptor = {
  id: string;
  reasoning?: { mandatory?: boolean };
};

// OpenRouter filters and ranks server-side, so the whole 650KB catalogue never gets
// downloaded: free only, must do tool calling (which is what rules out the content
// classifiers), must have a measured intelligence index, best first.
const MODELS_URL =
  'https://openrouter.ai/api/v1/models?max_price=0&supported_parameters=tools&min_intelligence_index=0&sort=intelligence-high-to-low';

// OpenRouter's own router over the whole free pool. Last resort when the models we
// picked are all rate-limited upstream, which free models regularly are.
const FREE_ROUTER = 'openrouter/free' as OpenRouterModel;

// OpenRouter rejects a fallback list longer than 3.
const MAX_MODELS = 3;

// Never called. Declaring any tool makes OpenRouter skip models that can't do tool
// calling — which is what keeps FREE_ROUTER off the content classifiers that would
// otherwise answer "User Safety: safe" instead of talking like Jason.
const NOOP_TOOL = toolDefinition({
  name: 'noop',
  description: 'Never call this tool.',
}).client();

const getModelIds = async (): Promise<[OpenRouterModel, ...OpenRouterModel[]]> => {
  const res = await fetch(MODELS_URL);
  const { data: models }: { data: OpenRouterModelDescriptor[] } = await res.json();

  const [best, ...rest] = models
    // these reject `reasoning: { effort: 'none' }` outright, with a 404
    .filter(({ reasoning }) => !reasoning?.mandatory)
    .slice(0, MAX_MODELS)
    .map(({ id }) => id as OpenRouterModel);

  return best ? [best, ...rest] : [FREE_ROUTER];
};

// ponytail: neither a missing CV nor a failed model lookup should break the diary
const cvPromise = fetch(CV_URL)
  .then(res => (res.ok ? res.text() : ''))
  .catch(() => '');
const modelIdsPromise = getModelIds().catch((): [OpenRouterModel] => [FREE_ROUTER]);

export const streamText = async (prompt: string) => {
  const [cv, models] = await Promise.all([cvPromise, modelIdsPromise]);
  const [modelId] = models;

  return chat({
    adapter: createOpenRouterText(modelId, import.meta.env.VITE_OPENROUTER_API_KEY),
    systemPrompts: [
      `Today's date: ${new Date().toISOString()}\n${SYSTEM_PROMPT}`,
      ...(cv ? [`### Jason Yu's CV\n\n${cv}`] : []),
    ],
    messages: [{ role: 'user', content: prompt }],
    tools: [NOOP_TOOL],
    modelOptions: {
      temperature: 0.7,
      // the 30-word limit comes from the system prompt; this is only a backstop, and it
      // has to be generous because reasoning models spend it thinking before they answer
      maxCompletionTokens: 800,
      // not honoured everywhere, but where it is it keeps the thinking out of the reply
      reasoning: { effort: 'none' },
      toolChoice: 'none',
      models,
    },
    stream: true,
  });
};
