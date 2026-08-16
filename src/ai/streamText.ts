import { chat, type ModelMessage, toolDefinition } from '@tanstack/ai';
import { createOpenRouterText } from '@tanstack/ai-openrouter';
import { type OpenRouterModel, pickModels } from '../utils/pickModels';
import SYSTEM_PROMPT from './SYSTEM_PROMPT?raw';

const CV_URL = 'https://ycmjason.com/cv.md';

type OpenRouterModelDescriptor = {
  id: string;
  reasoning?: { mandatory?: boolean };
};

// OpenRouter filters and ranks server-side, so the whole 650KB catalogue never gets
// downloaded: free only, must do tool calling (which is what rules out the content
// classifiers), must have a measured intelligence index, best first.
const MODELS_URL =
  'https://openrouter.ai/api/v1/models?max_price=0&supported_parameters=tools&min_intelligence_index=0&sort=intelligence-high-to-low';

// Far wider than the three OpenRouter will accept as a fallback list: pickModels draws
// from it so that a saturated leader is not every visitor's only shot.
const POOL_SIZE = 10;

// Never called. Declaring any tool makes OpenRouter skip models that can't do tool
// calling — which is what keeps the free router off the content classifiers that would
// otherwise answer "User Safety: safe" instead of talking like Jason.
const NOOP_TOOL = toolDefinition({
  name: 'noop',
  description: 'Never call this tool.',
}).client();

const getPool = async (): Promise<OpenRouterModel[]> => {
  const res = await fetch(MODELS_URL);
  const { data: models }: { data: OpenRouterModelDescriptor[] } = await res.json();

  return (
    models
      // these reject `reasoning: { effort: 'none' }` outright, with a 404
      .filter(({ reasoning }) => !reasoning?.mandatory)
      .slice(0, POOL_SIZE)
      .map(({ id }) => id as OpenRouterModel)
  );
};

// ponytail: neither a missing CV nor a failed model lookup should break the diary
const cvPromise = fetch(CV_URL)
  .then(res => (res.ok ? res.text() : ''))
  .catch(() => '');
const poolPromise = getPool().catch((): OpenRouterModel[] => []);

export const streamText = async (messages: ModelMessage[]) => {
  const [cv, pool] = await Promise.all([cvPromise, poolPromise]);
  const models = pickModels(pool);
  const [modelId] = models;

  return chat({
    adapter: createOpenRouterText(modelId, import.meta.env.VITE_OPENROUTER_API_KEY),
    systemPrompts: [
      `Today's date: ${new Date().toISOString()}\n${SYSTEM_PROMPT}`,
      ...(cv ? [`### Jason Yu's CV\n\n${cv}`] : []),
    ],
    messages,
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
