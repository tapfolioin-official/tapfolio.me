import { AiChatMessage, AiToolSchema } from '../types';
import { fetchWithTimeout, safeParseToolArguments } from '../security-guards';

const GROQ_API_BASE = 'https://api.groq.com/openai/v1';

export const RECOMMENDED_GROQ_MODELS = [
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
];

export async function checkGroqHealth(apiKey?: string): Promise<{
  available: boolean;
  configured: boolean;
  models: string[];
  latencyMs?: number;
  details: string;
}> {
  const key = (apiKey || process.env.GROQ_API_KEY || '').trim();
  if (!key) {
    return {
      available: false,
      configured: false,
      models: [],
      details: 'GROQ_API_KEY is not configured on the server.',
    };
  }

  const startedAt = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${GROQ_API_BASE}/models`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${key}`,
        },
      },
      10000
    );

    if (!res.ok) {
      return {
        available: false,
        configured: true,
        models: [],
        latencyMs: Date.now() - startedAt,
        details: `Groq API returned HTTP ${res.status}.`,
      };
    }

    const data = await res.json();
    const models = Array.isArray(data?.data)
      ? data.data
          .map((m: { id?: string }) => m.id)
          .filter((id: unknown): id is string => typeof id === 'string')
      : [];

    return {
      available: true,
      configured: true,
      models,
      latencyMs: Date.now() - startedAt,
      details: `Groq Cloud reachable (${models.length} models available).`,
    };
  } catch (err: unknown) {
    return {
      available: false,
      configured: true,
      models: [],
      latencyMs: Date.now() - startedAt,
      details: err instanceof Error ? err.message : 'Unable to reach Groq API.',
    };
  }
}

export async function chatWithGroq(params: {
  model: string;
  apiKey?: string;
  messages: AiChatMessage[];
  tools?: AiToolSchema[];
  temperature?: number;
  maxTokens?: number;
}): Promise<{
  content: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, any> }>;
}> {
  const key = (params.apiKey || process.env.GROQ_API_KEY || '').trim();
  if (!key) {
    throw new Error('GROQ_API_KEY is not configured on the server.');
  }

  const sanitizedMessages = params.messages.map((m) => {
    const msg: Record<string, any> = {
      role: m.role,
      content: m.content ?? '',
    };
    if (m.name) msg.name = m.name;
    if (m.tool_call_id) msg.tool_call_id = m.tool_call_id;
    if (m.tool_calls && m.tool_calls.length > 0) msg.tool_calls = m.tool_calls;
    return msg;
  });

  const body: Record<string, any> = {
    model: params.model || 'openai/gpt-oss-20b',
    messages: sanitizedMessages,
    temperature: params.temperature ?? 0.2,
    max_tokens: params.maxTokens ?? 2048,
  };

  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools;
    body.tool_choice = 'auto';
  }

  const res = await fetchWithTimeout(
    `${GROQ_API_BASE}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
    },
    30000
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Groq API error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const choice = data?.choices?.[0]?.message || {};
  const rawToolCalls = Array.isArray(choice.tool_calls) ? choice.tool_calls : [];

  const toolCalls = rawToolCalls.map((tc: any, idx: number) => ({
    id: tc.id || `groq_call_${Date.now()}_${idx}`,
    name: tc.function?.name || '',
    arguments: safeParseToolArguments(tc.function?.arguments),
  }));

  return {
    content: choice.content || '',
    toolCalls,
  };
}
