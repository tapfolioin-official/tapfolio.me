import { AiChatMessage, AiProviderConfig, AiProviderId, AiToolSchema } from '../types';
import { chatWithOllama } from './ollama';
import { chatWithHuggingFaceInference } from './huggingface';
import { chatWithGroq } from './groq';
import {
  assertLoopbackUrl,
  assertSafeExternalAiUrl,
  fetchWithTimeout,
  safeParseToolArguments,
} from '../security-guards';

const LOCAL_PROVIDERS = new Set<AiProviderId>(['ollama', 'local-gguf']);

async function chatWithOpenAiCompatible(params: {
  baseUrl: string;
  apiKey?: string;
  model: string;
  messages: AiChatMessage[];
  tools?: AiToolSchema[];
  temperature?: number;
  maxTokens?: number;
}): Promise<{
  content: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, any> }>;
}> {
  const base = params.baseUrl.trim().replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKey && params.apiKey.trim()) {
    headers.Authorization = `Bearer ${params.apiKey.trim()}`;
  }

  const body: Record<string, any> = {
    model: params.model,
    messages: params.messages,
    temperature: params.temperature ?? 0.2,
    max_tokens: params.maxTokens ?? 2048,
  };
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools;
  }

  const res = await fetchWithTimeout(
    `${base}/v1/chat/completions`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    },
    30000
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI-compatible endpoint error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const choice = data?.choices?.[0]?.message || {};
  const rawToolCalls = Array.isArray(choice.tool_calls) ? choice.tool_calls : [];

  const toolCalls = rawToolCalls.map((tc: any, idx: number) => ({
    id: tc.id || `compat_call_${Date.now()}_${idx}`,
    name: tc.function?.name || '',
    arguments: safeParseToolArguments(tc.function?.arguments),
  }));

  return {
    content: choice.content || '',
    toolCalls,
  };
}

async function runSingleProvider(
  provider: AiProviderId,
  model: string,
  config: AiProviderConfig,
  messages: AiChatMessage[],
  tools?: AiToolSchema[]
) {
  if (config.localOnlyMode && !LOCAL_PROVIDERS.has(provider)) {
    throw new Error(
      `LOCAL_ONLY_PRIVACY_BLOCK: Provider "${provider}" is blocked because Local-Only Privacy Mode is enabled. Disable Local-Only Mode explicitly in AI Settings to allow external inference.`
    );
  }

  const activeTools = config.toolCallingEnabled ? tools : undefined;

  switch (provider) {
    case 'ollama':
      return chatWithOllama({
        endpoint: config.ollamaEndpoint,
        model,
        messages,
        tools: activeTools,
        temperature: config.temperature,
        contextSize: config.contextSize,
        maxTokens: config.maxTokens,
      });

    case 'local-gguf':
      return chatWithOpenAiCompatible({
        baseUrl: assertLoopbackUrl(config.localGgufEndpoint || 'http://127.0.0.1:8080', 'Local GGUF endpoint'),
        model,
        messages,
        tools: activeTools,
        temperature: config.temperature,
        maxTokens: config.maxTokens,
      });

    case 'groq':
      return chatWithGroq({
        model,
        apiKey: config.openaiApiKey || process.env.GROQ_API_KEY,
        messages,
        tools: activeTools,
        temperature: config.temperature,
        maxTokens: config.maxTokens,
      });

    case 'huggingface':
      return chatWithHuggingFaceInference({
        model,
        token: config.hfToken || '',
        messages,
        tools: activeTools,
        temperature: config.temperature,
        maxTokens: config.maxTokens,
      });

    case 'openai-compatible':
      if (!config.openaiBaseUrl) {
        throw new Error('OpenAI-compatible Base URL is not configured.');
      }
      return chatWithOpenAiCompatible({
        baseUrl: assertSafeExternalAiUrl(config.openaiBaseUrl),
        apiKey: config.openaiApiKey,
        model,
        messages,
        tools: activeTools,
        temperature: config.temperature,
        maxTokens: config.maxTokens,
      });

    default:
      throw new Error(`Unsupported AI provider: ${provider}`);
  }
}

/**
 * Executes an AI completion using the configured primary provider.
 * Never silently switches from local inference to an external cloud provider.
 */
export async function invokeAiCompletion(
  config: AiProviderConfig,
  messages: AiChatMessage[],
  tools?: AiToolSchema[]
): Promise<{
  providerUsed: AiProviderId;
  modelUsed: string;
  content: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, any> }>;
}> {
  try {
    const res = await runSingleProvider(
      config.primaryProvider,
      config.defaultModel,
      config,
      messages,
      tools
    );
    return {
      providerUsed: config.primaryProvider,
      modelUsed: config.defaultModel,
      ...res,
    };
  } catch (primaryErr: any) {
    // Only try backup provider if explicitly configured AND privacy policy allows it
    const backup = config.backupProvider;
    const backupModel = config.backupModel || config.defaultModel;
    if (
      backup &&
      (!config.localOnlyMode || LOCAL_PROVIDERS.has(backup)) &&
      !(LOCAL_PROVIDERS.has(config.primaryProvider) && !LOCAL_PROVIDERS.has(backup))
    ) {
      const backupRes = await runSingleProvider(backup, backupModel, config, messages, tools);
      return {
        providerUsed: backup,
        modelUsed: backupModel,
        ...backupRes,
      };
    }

    throw primaryErr;
  }
}
