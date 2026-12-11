import assert from 'node:assert/strict';
import prisma from '../src/lib/db';
import { ALL_MODULES_TRUE } from '../src/lib/admin-auth';
import { DEFAULT_AI_PROVIDER_CONFIG } from '../src/lib/intelligence/types';
import { checkOllamaStatus, chatWithOllama } from '../src/lib/intelligence/providers/ollama';
import {
  validateHuggingFaceToken,
  searchHuggingFaceModels,
  inspectHuggingFaceModelFiles,
} from '../src/lib/intelligence/providers/huggingface';
import { runIntelligenceTurn } from '../src/lib/intelligence/agent';

let passed = 0;
let total = 0;

function check(cond: boolean, label: string) {
  total++;
  assert.ok(cond, label);
  passed++;
  console.log(`  ✓ PASS: ${label}`);
}

async function main() {
  console.log('\n================================================================');
  console.log('TAPFOLIO INTELLIGENCE — PHASE 10 LIVE AI & INTEGRATION SUITE');
  console.log('================================================================\n');

  // 1. Live Ollama Runtime & Real Inference + Tool Calling
  console.log('[1] Live Ollama Runtime & qwen2.5:3b Inference:');
  const status = await checkOllamaStatus('http://127.0.0.1:11434');
  check(status.running === true, `Ollama runtime detected (version ${status.version}, ${status.latencyMs}ms)`);
  check(
    status.models.some((m) => m.name.startsWith('qwen2.5:3b')),
    'qwen2.5:3b model discovered in local Ollama registry'
  );

  const rawChat = await chatWithOllama({
    endpoint: 'http://127.0.0.1:11434',
    model: 'qwen2.5:3b',
    messages: [{ role: 'user', content: 'Reply with exactly the single word: READY' }],
    temperature: 0,
  });
  check(rawChat.content.toUpperCase().includes('READY'), `Live qwen2.5:3b inference responded: "${rawChat.content.trim()}"`);

  // 2. Live Agent Turn with Real Ollama Tool Calling + PostgreSQL Cross-Check
  console.log('\n[2] Live Agent Tool Calling (qwen2.5:3b -> PostgreSQL):');
  const superAdmin = {
    id: 1,
    email: 'nibrasulhaqqamini@gmail.com',
    role: 'SUPER_ADMIN' as const,
    isSuperAdmin: true,
    permissions: { ...ALL_MODULES_TRUE, all: true },
  };
  const dbUsers = await prisma.user.count();
  const agentRes = await runIntelligenceTurn({
    admin: superAdmin,
    config: {
      ...DEFAULT_AI_PROVIDER_CONFIG,
      primaryProvider: 'ollama',
      defaultModel: 'qwen2.5:3b',
      localOnlyMode: true,
      ollamaEndpoint: 'http://127.0.0.1:11434',
    },
    userMessage: 'How many total registered users are in Tapfolio right now? Use your tools.',
    history: [],
    source: 'DESKTOP_TAURI',
  });
  check(
    agentRes.toolsExecuted.length > 0 && agentRes.reply.includes(String(dbUsers)),
    `Live Ollama agent executed [${agentRes.toolsExecuted.join(', ')}] and grounded response with exact PostgreSQL count (${dbUsers})`
  );

  // 3. Live Hugging Face Hub Discovery & Invalid Token Handling
  console.log('\n[3] Live Hugging Face Hub Discovery & Token Validation:');
  const badToken = await validateHuggingFaceToken('hf_invalid_test_token_123456');
  check(badToken.valid === false, 'Invalid Hugging Face token cleanly rejected');

  const hfModels = await searchHuggingFaceModels({
    query: 'Qwen2.5-3B-Instruct-GGUF',
    ggufOnly: true,
    limit: 3,
  });
  check(hfModels.length > 0 && hfModels.some((m) => m.hasGguf), `Hugging Face search returned ${hfModels.length} GGUF model(s)`);

  const inspect = await inspectHuggingFaceModelFiles('Qwen/Qwen2.5-3B-Instruct-GGUF');
  check(
    inspect.ggufFiles.length > 0 && Boolean(inspect.license),
    `Inspected Qwen/Qwen2.5-3B-Instruct-GGUF: ${inspect.ggufFiles.length} GGUF file(s), license: ${inspect.license}`
  );

  console.log(`\nALL PHASE 10 LIVE AI TESTS PASSED: ${passed}/${total} (100%)\n`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error('\nPHASE 10 LIVE AI TEST FAILED:', err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
