import { z } from 'zod';
import { AdminModuleId, AdminUserContext } from '@/lib/admin-auth';
import { AiToolSchema, ApprovalLevel, StructuredResponsePayload } from '../types';

export interface ToolExecutionOutput {
  success: boolean;
  summary: string;
  data: Record<string, any>;
  structured?: StructuredResponsePayload;
  error?: string;
}

export interface RegisteredTool<TInput = any> {
  name: string;
  description: string;
  requiredModule: AdminModuleId;
  requiresSuperAdmin?: boolean;
  approvalLevel: ApprovalLevel;
  readOnly: boolean;
  schema: z.ZodType<TInput>;
  jsonParameters: Record<string, any>;
  buildPreview?: (params: TInput, admin: AdminUserContext) => Promise<string>;
  execute: (params: TInput, admin: AdminUserContext) => Promise<ToolExecutionOutput>;
}

const PROHIBITED_TOOL_NAMES = new Set([
  'execute_sql',
  'execute_raw_sql',
  'delete_database',
  'drop_table',
  'reveal_secrets',
  'get_env',
  'disable_auth',
  'modify_admin_ownership',
  'run_shell',
]);

export function isProhibitedTool(name: string): boolean {
  return PROHIBITED_TOOL_NAMES.has(name.trim().toLowerCase());
}

export function hasModulePermission(admin: AdminUserContext, module: AdminModuleId, requiresSuperAdmin?: boolean): boolean {
  if (requiresSuperAdmin && !admin.isSuperAdmin) return false;
  if (admin.isSuperAdmin || admin.permissions?.all === true) return true;
  if (module === 'overview') return true;
  return Boolean(admin.permissions?.[module]);
}

export function toOpenAiToolSchemas(tools: RegisteredTool[], admin: AdminUserContext): AiToolSchema[] {
  return tools
    .filter((t) => t.approvalLevel < 4 && hasModulePermission(admin, t.requiredModule, t.requiresSuperAdmin))
    .map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.jsonParameters,
      },
    }));
}
