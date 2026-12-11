import { AiChatMessage, AiToolSchema } from '../types';
import { fetchWithTimeout, safeParseToolArguments } from '../security-guards';

export interface HuggingFaceAccountInfo {
  valid: boolean;
  username?: string;
  fullname?: string;
  plan?: string;
  canPay?: boolean;
  billingNote: string;
  error?: string;
}

export interface HuggingFaceModelSummary {
  id: string;
  author: string;
  downloads: number;
  likes: number;
  pipelineTag?: string;
  license?: string;
  tags: string[];
  hasGguf: boolean;
  supportsToolCallingHeuristic: boolean;
  hostedInferenceNotice: string;
}

export interface HuggingFaceGgufFile {
  filename: string;
  sizeBytes: number;
  sizeGb: number;
  quantization: string;
  estimatedRamGb: number;
  downloadUrl: string;
  ollamaModelfileHint: string;
}

export async function validateHuggingFaceToken(token: string): Promise<HuggingFaceAccountInfo> {
  if (!token || !token.trim().startsWith('hf_')) {
    return {
      valid: false,
      billingNote: 'Hugging Face access tokens typically start with "hf_".',
      error: 'Invalid Hugging Face token format.',
    };
  }

  try {
    const res = await fetch('https://huggingface.co/api/whoami-v2', {
      headers: {
        Authorization: `Bearer ${token.trim()}`,
      },
    });

    if (!res.ok) {
      return {
        valid: false,
        billingNote: 'Credentials rejected by Hugging Face Hub.',
        error: `Hugging Face returned HTTP ${res.status}`,
      };
    }

    const data = await res.json();
    const isPro = Boolean(data?.isPro);
    const canPay = Boolean(data?.canPay);

    return {
      valid: true,
      username: data?.name,
      fullname: data?.fullname,
      plan: isPro ? 'PRO' : 'FREE',
      canPay,
      billingNote: isPro
        ? 'PRO account: includes monthly Inference Providers credits; pay-as-you-go applies beyond included quota. Local GGUF downloads remain free.'
        : 'Free account: strictly rate-limited hosted Inference Providers credits. Downloading compatible GGUF models for local Ollama/llama.cpp execution is free.',
    };
  } catch (err: any) {
    return {
      valid: false,
      billingNote: 'Could not reach Hugging Face Hub.',
      error: err?.message || 'Network error',
    };
  }
}

export async function searchHuggingFaceModels(params: {
  query: string;
  ggufOnly?: boolean;
  limit?: number;
  token?: string;
}): Promise<HuggingFaceModelSummary[]> {
  const q = encodeURIComponent(params.query.trim() || 'qwen2.5 instruct gguf');
  const limit = Math.min(25, Math.max(1, params.limit || 10));
  const filter = params.ggufOnly ? '&filter=gguf' : '';
  const url = `https://huggingface.co/api/models?search=${q}${filter}&sort=downloads&direction=-1&limit=${limit}`;

  const headers: Record<string, string> = {};
  if (params.token) {
    headers.Authorization = `Bearer ${params.token.trim()}`;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Hugging Face search failed with HTTP ${res.status}`);
  }

  const items = await res.json();
  if (!Array.isArray(items)) return [];

  return items.map((m: any) => {
    const tags: string[] = Array.isArray(m.tags) ? m.tags : [];
    const licenseTag = tags.find((t) => t.startsWith('license:'))?.replace('license:', '');
    const idLower = String(m.id || '').toLowerCase();
    const hasGguf = tags.includes('gguf') || idLower.includes('gguf');
    const supportsToolCallingHeuristic =
      idLower.includes('qwen2.5') ||
      idLower.includes('llama-3.1') ||
      idLower.includes('llama-3.2') ||
      idLower.includes('mistral') ||
      idLower.includes('hermes') ||
      tags.includes('conversational');

    return {
      id: m.id,
      author: m.author || String(m.id || '').split('/')[0] || 'unknown',
      downloads: m.downloads || 0,
      likes: m.likes || 0,
      pipelineTag: m.pipeline_tag,
      license: licenseTag || 'Check repository LICENSE',
      tags: tags.slice(0, 12),
      hasGguf,
      supportsToolCallingHeuristic,
      hostedInferenceNotice: hasGguf
        ? 'GGUF weights available for local runtime (free). Hosted inference requires Inference Providers quota.'
        : 'Hosted Inference Providers usage is metered and subject to Hugging Face rate limits and billing.',
    };
  });
}

function detectQuantization(filename: string): string {
  const match = filename.match(/(Q[2-8]_[0-9A-Z_]+|IQ[1-4]_[A-Z]+|F16|BF16)/i);
  return match ? match[1].toUpperCase() : 'GGUF';
}

export async function inspectHuggingFaceModelFiles(
  repoId: string,
  token?: string
): Promise<{
  repoId: string;
  license: string;
  ggufFiles: HuggingFaceGgufFile[];
  totalFiles: number;
}> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const res = await fetch(`https://huggingface.co/api/models/${repoId}?blobs=true`, { headers });
  if (!res.ok) {
    throw new Error(`Failed to inspect ${repoId}: HTTP ${res.status}`);
  }

  const data = await res.json();
  const tags: string[] = Array.isArray(data?.tags) ? data.tags : [];
  const license =
    tags.find((t) => t.startsWith('license:'))?.replace('license:', '') || 'Verify LICENSE on Hugging Face';
  const siblings: any[] = Array.isArray(data?.siblings) ? data.siblings : [];

  const ggufFiles: HuggingFaceGgufFile[] = siblings
    .filter((s) => String(s.rfilename || '').toLowerCase().endsWith('.gguf'))
    .map((s) => {
      const sizeBytes = Number(s.size || s.lfs?.size || 0);
      const sizeGb = Number((sizeBytes / (1024 * 1024 * 1024)).toFixed(2));
      const quant = detectQuantization(s.rfilename);
      const estimatedRamGb = Number((sizeGb * 1.25 + 1.0).toFixed(1));
      return {
        filename: s.rfilename,
        sizeBytes,
        sizeGb,
        quantization: quant,
        estimatedRamGb,
        downloadUrl: `https://huggingface.co/${repoId}/resolve/main/${s.rfilename}`,
        ollamaModelfileHint: `FROM ./${s.rfilename.split('/').pop()}`,
      };
    });

  return {
    repoId,
    license,
    ggufFiles,
    totalFiles: siblings.length,
  };
}

export async function chatWithHuggingFaceInference(params: {
  model: string;
  token: string;
  messages: AiChatMessage[];
  tools?: AiToolSchema[];
  temperature?: number;
  maxTokens?: number;
}): Promise<{
  content: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, any> }>;
}> {
  if (!params.token || !params.token.trim()) {
    throw new Error('Hugging Face access token is required for hosted inference.');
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
    'https://router.huggingface.co/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    30000
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Hugging Face Inference error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const choice = data?.choices?.[0]?.message || {};
  const rawToolCalls = Array.isArray(choice.tool_calls) ? choice.tool_calls : [];

  const toolCalls = rawToolCalls.map((tc: any, idx: number) => ({
    id: tc.id || `hf_call_${Date.now()}_${idx}`,
    name: tc.function?.name || '',
    arguments: safeParseToolArguments(tc.function?.arguments),
  }));

  return {
    content: choice.content || '',
    toolCalls,
  };
}
