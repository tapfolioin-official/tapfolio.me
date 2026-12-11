import { AdminModuleId } from '@/lib/admin-auth';

export type AiProviderId = 'ollama' | 'groq' | 'huggingface' | 'local-gguf' | 'openai-compatible';

export interface AiProviderConfig {
  primaryProvider: AiProviderId;
  defaultModel: string;
  backupProvider?: AiProviderId | null;
  backupModel?: string | null;
  localOnlyMode: boolean; // When true, strictly blocks external cloud inference
  temperature: number;
  maxTokens: number;
  contextSize: number;
  toolCallingEnabled: boolean;
  ollamaEndpoint: string; // e.g. http://127.0.0.1:11434
  localGgufEndpoint?: string; // e.g. http://127.0.0.1:8080 (llama.cpp / MLX server)
  hfToken?: string;
  openaiBaseUrl?: string;
  openaiApiKey?: string;
}

export const DEFAULT_AI_PROVIDER_CONFIG: AiProviderConfig = {
  primaryProvider: 'ollama',
  defaultModel: 'qwen2.5:3b',
  backupProvider: null,
  backupModel: null,
  localOnlyMode: true,
  temperature: 0.2,
  maxTokens: 2048,
  contextSize: 8192,
  toolCallingEnabled: true,
  ollamaEndpoint: 'http://127.0.0.1:11434',
  localGgufEndpoint: 'http://127.0.0.1:8080',
};

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

export interface AiToolSchema {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, any>;
  };
}

export type ApprovalLevel = 1 | 2 | 3 | 4;
// 1 = Read-only (immediate)
// 2 = Reversible mutation (preview + confirmation)
// 3 = Sensitive mutation (explicit confirmation + elevated RBAC)
// 4 = Prohibited (always blocked)

export interface StructuredCardMetric {
  label: string;
  value: string | number;
  delta?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}

export interface StructuredTableData {
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface StructuredChartPoint {
  label: string;
  value: number;
}

export interface StructuredAdminLink {
  label: string;
  href: string;
}

export interface StructuredResponsePayload {
  title: string;
  source: string;
  dateRange?: string;
  summary?: string;
  metrics?: StructuredCardMetric[];
  table?: StructuredTableData;
  chart?: {
    title: string;
    points: StructuredChartPoint[];
  };
  links?: StructuredAdminLink[];
  verificationNote?: string;
}

export interface PendingToolApproval {
  auditId: string;
  toolName: string;
  approvalLevel: ApprovalLevel;
  requiredModule: AdminModuleId;
  previewSummary: string;
  params: Record<string, any>;
}

export interface ProviderDiagnostic {
  provider: AiProviderId;
  available: boolean;
  latencyMs?: number;
  details: string;
  modelsCount?: number;
}
