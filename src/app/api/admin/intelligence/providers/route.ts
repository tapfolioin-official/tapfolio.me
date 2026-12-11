import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import {
  checkOllamaStatus,
  deleteOllamaModel,
  pullOllamaModel,
  recommendModelsForHardware,
} from '@/lib/intelligence/providers/ollama';
import {
  inspectHuggingFaceModelFiles,
  searchHuggingFaceModels,
  validateHuggingFaceToken,
} from '@/lib/intelligence/providers/huggingface';

const ProviderActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('ollama_pull'),
    model: z.string().min(1).max(120),
    endpoint: z.string().url().optional(),
  }),
  z.object({
    action: z.literal('ollama_delete'),
    model: z.string().min(1).max(120),
    endpoint: z.string().url().optional(),
  }),
  z.object({
    action: z.literal('hf_validate'),
    token: z.string().min(1),
  }),
  z.object({
    action: z.literal('hf_search'),
    query: z.string().max(150).optional().default('qwen2.5 instruct gguf'),
    ggufOnly: z.boolean().optional().default(true),
    limit: z.number().int().min(1).max(20).optional().default(10),
    token: z.string().optional(),
  }),
  z.object({
    action: z.literal('hf_inspect'),
    repoId: z.string().min(3).max(160),
    token: z.string().optional(),
  }),
]);

export const GET = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const endpoint = request.nextUrl.searchParams.get('endpoint') || undefined;
  const ramGb = Number(request.nextUrl.searchParams.get('ramGb') || '16');
  const diskGb = Number(request.nextUrl.searchParams.get('diskGb') || '40');

  const ollama = await checkOllamaStatus(endpoint);
  const recommendations = recommendModelsForHardware(ramGb, diskGb);

  return NextResponse.json({
    ollama,
    recommendations,
  });
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const parsed = ProviderActionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid provider action payload.', details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;
  switch (data.action) {
    case 'ollama_pull': {
      const result = await pullOllamaModel(data.model, data.endpoint);
      return NextResponse.json(result, { status: result.success ? 200 : 502 });
    }
    case 'ollama_delete': {
      const result = await deleteOllamaModel(data.model, data.endpoint);
      return NextResponse.json(result, { status: result.success ? 200 : 502 });
    }
    case 'hf_validate': {
      const result = await validateHuggingFaceToken(data.token);
      return NextResponse.json(result, { status: result.valid ? 200 : 400 });
    }
    case 'hf_search': {
      const models = await searchHuggingFaceModels({
        query: data.query,
        ggufOnly: data.ggufOnly,
        limit: data.limit,
        token: data.token,
      });
      return NextResponse.json({ models });
    }
    case 'hf_inspect': {
      const inspection = await inspectHuggingFaceModelFiles(data.repoId, data.token);
      return NextResponse.json(inspection);
    }
  }
});
