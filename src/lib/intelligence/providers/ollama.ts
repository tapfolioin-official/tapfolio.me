import { AiChatMessage, AiToolSchema } from '../types';
import { assertLoopbackUrl, fetchWithTimeout, safeParseToolArguments } from '../security-guards';

export interface OllamaModelInfo {
  name: string;
  sizeBytes: number;
  sizeGb: number;
  modifiedAt: string;
  family?: string;
  parameterSize?: string;
  quantizationLevel?: string;
}

export interface OllamaHardwareRecommendation {
  model: string;
  displayName: string;
  minRamGb: number;
  approxDiskGb: number;
  supportsToolCalling: boolean;
  recommendedFor: string;
  compatible: boolean;
}

const RECOMMENDED_CATALOG: Omit<OllamaHardwareRecommendation, 'compatible'>[] = [
  {
    model: 'qwen2.5:3b',
    displayName: 'Qwen 2.5 (3B Instruct)',
    minRamGb: 4,
    approxDiskGb: 2.0,
    supportsToolCalling: true,
    recommendedFor: '8 GB RAM laptops — fast admin triage & structured queries',
  },
  {
    model: 'qwen2.5:7b',
    displayName: 'Qwen 2.5 (7B Instruct)',
    minRamGb: 8,
    approxDiskGb: 4.7,
    supportsToolCalling: true,
    recommendedFor: '16 GB RAM — best balance for Tapfolio tool-calling & analytics',
  },
  {
    model: 'llama3.1:8b',
    displayName: 'Llama 3.1 (8B Instruct)',
    minRamGb: 8,
    approxDiskGb: 4.9,
    supportsToolCalling: true,
    recommendedFor: '16 GB RAM — strong reasoning & incident summaries',
  },
  {
    model: 'mistral:7b',
    displayName: 'Mistral (7B Instruct)',
    minRamGb: 8,
    approxDiskGb: 4.1,
    supportsToolCalling: true,
    recommendedFor: '16 GB RAM — concise operational reporting',
  },
  {
    model: 'nomic-embed-text',
    displayName: 'Nomic Embed Text (Local RAG)',
    minRamGb: 2,
    approxDiskGb: 0.3,
    supportsToolCalling: false,
    recommendedFor: 'Local embeddings for Tapfolio Knowledge Base & RAG',
  },
  {
    model: 'qwen2.5:14b',
    displayName: 'Qwen 2.5 (14B Instruct)',
    minRamGb: 16,
    approxDiskGb: 9.0,
    supportsToolCalling: true,
    recommendedFor: '24+ GB RAM workstations — deep multi-step admin workflows',
  },
];

export function recommendModelsForHardware(ramGb = 16, freeDiskGb = 20): OllamaHardwareRecommendation[] {
  return RECOMMENDED_CATALOG.map((item) => ({
    ...item,
    compatible: ramGb >= item.minRamGb && freeDiskGb >= item.approxDiskGb + 1,
  }));
}

function normalizeEndpoint(endpoint?: string): string {
  return assertLoopbackUrl(endpoint || 'http://127.0.0.1:11434', 'Ollama endpoint');
}

export async function checkOllamaStatus(endpoint?: string): Promise<{
  running: boolean;
  version?: string;
  models: OllamaModelInfo[];
  error?: string;
  latencyMs: number;
}> {
  const base = normalizeEndpoint(endpoint);
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const [tagsRes, versionRes] = await Promise.all([
      fetch(`${base}/api/tags`, { signal: controller.signal }),
      fetch(`${base}/api/version`, { signal: controller.signal }).catch(() => null),
    ]);
    clearTimeout(timeout);

    if (!tagsRes.ok) {
      return {
        running: false,
        models: [],
        error: `Ollama responded with HTTP ${tagsRes.status}`,
        latencyMs: Date.now() - start,
      };
    }

    const tagsData = await tagsRes.json();
    const versionData = versionRes && versionRes.ok ? await versionRes.json() : null;

    const models: OllamaModelInfo[] = Array.isArray(tagsData?.models)
      ? tagsData.models.map((m: any) => ({
          name: m.name,
          sizeBytes: m.size || 0,
          sizeGb: Number(((m.size || 0) / (1024 * 1024 * 1024)).toFixed(2)),
          modifiedAt: m.modified_at || '',
          family: m.details?.family,
          parameterSize: m.details?.parameter_size,
          quantizationLevel: m.details?.quantization_level,
        }))
      : [];

    return {
      running: true,
      version: versionData?.version || 'detected',
      models,
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      running: false,
      models: [],
      error:
        err?.name === 'AbortError'
          ? `Ollama timed out at ${base}. Ensure the Ollama desktop app or 'ollama serve' is running.`
          : `Ollama not reachable at ${base} (${err?.message || 'connection refused'}).`,
      latencyMs: Date.now() - start,
    };
  }
}

export async function pullOllamaModel(
  modelName: string,
  endpoint?: string
): Promise<{ success: boolean; status: string; error?: string }> {
  const base = normalizeEndpoint(endpoint);
  try {
    const res = await fetchWithTimeout(
      `${base}/api/pull`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelName, stream: false }),
      },
      60000
    );
    if (!res.ok) {
      const text = await res.text();
      return { success: false, status: 'failed', error: text || `HTTP ${res.status}` };
    }
    const data = await res.json();
    return { success: true, status: data?.status || 'success' };
  } catch (err: any) {
    return { success: false, status: 'failed', error: err?.message || 'Pull failed' };
  }
}

export async function deleteOllamaModel(
  modelName: string,
  endpoint?: string
): Promise<{ success: boolean; error?: string }> {
  const base = normalizeEndpoint(endpoint);
  try {
    const res = await fetchWithTimeout(
      `${base}/api/delete`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelName }),
      },
      10000
    );
    if (!res.ok) {
      const text = await res.text();
      return { success: false, error: text || `HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Delete failed' };
  }
}

export async function generateOllamaEmbeddings(
  text: string,
  model = 'nomic-embed-text',
  endpoint?: string
): Promise<number[] | null> {
  const base = normalizeEndpoint(endpoint);
  try {
    const res = await fetch(`${base}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: text }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.embedding) ? data.embedding : null;
  } catch {
    return null;
  }
}

export async function chatWithOllama(params: {
  endpoint?: string;
  model: string;
  messages: AiChatMessage[];
  tools?: AiToolSchema[];
  temperature?: number;
  contextSize?: number;
  maxTokens?: number;
}): Promise<{
  content: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, any> }>;
}> {
  const base = normalizeEndpoint(params.endpoint);
  const normalizedMessages = params.messages.map((m) => {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      return {
        ...m,
        tool_calls: m.tool_calls.map((tc) => ({
          ...tc,
          function: {
            name: tc.function.name,
            arguments: safeParseToolArguments(tc.function.arguments),
          },
        })),
      };
    }
    return m;
  });

  const body: Record<string, any> = {
    model: params.model,
    messages: normalizedMessages,
    stream: false,
    options: {
      temperature: params.temperature ?? 0.2,
      num_ctx: params.contextSize ?? 8192,
      num_predict: params.maxTokens ?? 2048,
    },
  };
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools;
  }

  const res = await fetchWithTimeout(
    `${base}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    30000
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Ollama chat error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const msg = data?.message || {};
  const rawToolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];

  const toolCalls = rawToolCalls.map((tc: any, idx: number) => ({
    id: tc.id || `call_${Date.now()}_${idx}`,
    name: tc.function?.name || '',
    arguments: safeParseToolArguments(tc.function?.arguments),
  }));

  return {
    content: msg.content || '',
    toolCalls,
  };
}
