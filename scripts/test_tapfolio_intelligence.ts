import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import prisma from '../src/lib/db';
import { signJWT } from '../src/lib/auth';
import { ALL_MODULES_TRUE } from '../src/lib/admin-auth';
import { DEFAULT_AI_PROVIDER_CONFIG } from '../src/lib/intelligence/types';
import { invokeAiCompletion } from '../src/lib/intelligence/providers';
import { recommendModelsForHardware } from '../src/lib/intelligence/providers/ollama';
import { hasModulePermission, isProhibitedTool } from '../src/lib/intelligence/tools/registry';
import { findRegisteredTool } from '../src/lib/intelligence/tools/handlers';
import { redactSensitiveText } from '../src/lib/intelligence/agent';
import { POST as chatPost } from '../src/app/api/admin/intelligence/chat/route';
import { POST as executePost } from '../src/app/api/admin/intelligence/tools/execute/route';
import { POST as hybridPreparePost } from '../src/app/api/admin/intelligence/hybrid/prepare/route';
import { POST as hybridToolCallPost } from '../src/app/api/admin/intelligence/hybrid/tool-call/route';
import { GET as knowledgeGet } from '../src/app/api/admin/intelligence/knowledge/route';
import { GET as automationsGet } from '../src/app/api/admin/intelligence/automations/route';
import { assertLoopbackUrl, assertSafeExternalAiUrl, safeParseToolArguments } from '../src/lib/intelligence/security-guards';

let passed = 0;
let total = 0;

function check(condition: boolean, label: string) {
  total++;
  assert.ok(condition, label);
  passed++;
  console.log(`  ✓ PASS: ${label}`);
}

async function run() {
  console.log('\n================================================================');
  console.log('TAPFOLIO INTELLIGENCE — SECURITY, RBAC, AI & API TEST SUITE');
  console.log('================================================================\n');

  // 1. Provider Privacy & Hardware Recommendations
  console.log('[1] AI Provider Privacy & Hardware Recommendations:');
  {
    let blocked = false;
    try {
      await invokeAiCompletion(
        {
          ...DEFAULT_AI_PROVIDER_CONFIG,
          primaryProvider: 'huggingface',
          localOnlyMode: true,
          hfToken: 'hf_dummy_token_for_privacy_test',
        },
        [{ role: 'user', content: 'Hello' }]
      );
    } catch (err: any) {
      blocked = String(err?.message || '').includes('LOCAL_ONLY_PRIVACY_BLOCK');
    }
    check(blocked, 'Local-Only Privacy Mode strictly blocks external Hugging Face inference');

    const recs8gb = recommendModelsForHardware(8, 12);
    const qwen3b = recs8gb.find((r) => r.model === 'qwen2.5:3b');
    const qwen14b = recs8gb.find((r) => r.model === 'qwen2.5:14b');
    check(Boolean(qwen3b?.compatible), '8 GB RAM host marks qwen2.5:3b as compatible');
    check(qwen14b?.compatible === false, '8 GB RAM host marks qwen2.5:14b as incompatible');
  }

  // 2. Security, RBAC, Zod & Secret Redaction
  console.log('\n[2] Security, RBAC, Zod Validation & Secret Redaction:');
  {
    check(isProhibitedTool('execute_raw_sql'), 'Level 4 execute_raw_sql is blocked');
    check(isProhibitedTool('delete_database'), 'Level 4 delete_database is blocked');
    check(isProhibitedTool('reveal_secrets'), 'Level 4 reveal_secrets is blocked');

    const supportAdmin = {
      id: 2,
      email: 'support@tapfolio.me',
      role: 'SUPPORT' as const,
      isSuperAdmin: false,
      permissions: { overview: true, support: true, security: false, platform: false },
    };
    const superAdmin = {
      id: 1,
      email: 'nibrasulhaqqamini@gmail.com',
      role: 'SUPER_ADMIN' as const,
      isSuperAdmin: true,
      permissions: { ...ALL_MODULES_TRUE, all: true },
    };

    const suspendTool = findRegisteredTool('suspend_user_access')!;
    check(
      !hasModulePermission(supportAdmin, suspendTool.requiredModule, suspendTool.requiresSuperAdmin),
      'Support agent cannot invoke SuperAdmin suspend_user_access tool'
    );
    check(
      hasModulePermission(superAdmin, suspendTool.requiredModule, suspendTool.requiresSuperAdmin),
      'SuperAdmin is authorized for suspend_user_access tool'
    );

    const badTicketParams = findRegisteredTool('update_support_ticket_status')!.schema.safeParse({
      ticketId: -5,
      status: 'INVALID_STATUS',
    });
    check(!badTicketParams.success, 'Zod rejects invalid tool parameters');

    const redacted = redactSensitiveText(
      'Leak: postgresql://user:pass@host/db hf_AbCdEfGhIjKlMnOpQrStUv sk-1234567890abcdef12345'
    );
    check(
      !redacted.includes('user:pass') && !redacted.includes('hf_AbCd') && !redacted.includes('sk-1234'),
      'redactSensitiveText masks database URLs, HF tokens, and API keys'
    );
  }

  // 3. Verified Read Tools Grounded in PostgreSQL
  console.log('\n[3] Verified Read-Only Tools (PostgreSQL):');
  {
    const superAdmin = {
      id: 1,
      email: 'nibrasulhaqqamini@gmail.com',
      role: 'SUPER_ADMIN' as const,
      isSuperAdmin: true,
      permissions: { ...ALL_MODULES_TRUE, all: true },
    };

    const overview = await findRegisteredTool('get_platform_overview')!.execute({}, superAdmin);
    check(overview.success && typeof overview.data.totalUsers === 'number', 'get_platform_overview returns real user count');

    const games = await findRegisteredTool('get_game_submissions')!.execute({}, superAdmin);
    check(
      games.success && games.data.provisioned === false && games.data.pendingCount === 0,
      'get_game_submissions reports unprovisioned module without fabricating submissions'
    );

    const health = await findRegisteredTool('get_system_health')!.execute({}, superAdmin);
    check(health.success && typeof health.data.dbLatencyMs === 'number', 'get_system_health pings PostgreSQL');
  }

  // 4. API Route RBAC & Deterministic Fallback Recovery
  console.log('\n[4] Admin Intelligence API Routes & RBAC:');
  {
    const regularToken = await signJWT({ userId: 9999, email: 'normal@tapfolio.me', role: 'USER', tokenVersion: 0 });
    const unauthReq = new NextRequest('http://localhost:3000/api/admin/intelligence/knowledge', {
      headers: { authorization: `Bearer ${regularToken}` },
    });
    const unauthRes = await knowledgeGet(unauthReq);
    check(
      unauthRes.status === 401 || unauthRes.status === 403,
      `Non-admin/unverified request to /api/admin/intelligence/knowledge rejected with ${unauthRes.status}`
    );

    const adminUserRecord = await prisma.user.findUnique({
      where: { id: 1 },
      select: { id: true, tokenVersion: true },
    });
    const adminToken = await signJWT({
      userId: adminUserRecord?.id ?? 1,
      email: 'nibrasulhaqqamini@gmail.com',
      role: 'ADMIN',
      isAdmin: true,
      tokenVersion: adminUserRecord?.tokenVersion ?? 0,
    });

    const kbReq = new NextRequest('http://localhost:3000/api/admin/intelligence/knowledge', {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const kbRes = await knowledgeGet(kbReq);
    check(kbRes.status === 200, 'Admin GET /api/admin/intelligence/knowledge returns 200 OK');

    const autoReq = new NextRequest('http://localhost:3000/api/admin/intelligence/automations', {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const autoRes = await automationsGet(autoReq);
    check(autoRes.status === 200, 'Admin GET /api/admin/intelligence/automations returns 200 OK');

    // Test deterministic data engine recovery when local Ollama port is unreachable
    const chatReq = new NextRequest('http://localhost:3000/api/admin/intelligence/chat', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: 'Summarize the entire Tapfolio ecosystem',
        config: {
          primaryProvider: 'ollama',
          defaultModel: 'qwen2.5:7b',
          localOnlyMode: true,
          ollamaEndpoint: 'http://127.0.0.1:59999',
        },
      }),
    });
    const chatRes = await chatPost(chatReq);
    const chatJson = await chatRes.json();
    check(
      chatRes.status === 200 && chatJson.usedFallbackDataEngine === true && Boolean(chatJson.structuredData),
      'Graceful recovery answers verified ecosystem query from PostgreSQL when Ollama is offline'
    );

    if (chatJson.conversationId) {
      await prisma.aiConversation.delete({ where: { id: chatJson.conversationId } }).catch(() => {});
    }
  }

  // 5. Phase 9 Adversarial Security & PostgreSQL Ground-Truth Verification
  console.log('\n[5] Phase 9 Adversarial Security, SSRF, TOCTOU & DB Ground-Truth:');
  {
    const adminUserRecord = await prisma.user.findUnique({
      where: { id: 1 },
      select: { id: true, tokenVersion: true },
    });
    const adminToken = await signJWT({
      userId: adminUserRecord?.id ?? 1,
      email: 'nibrasulhaqqamini@gmail.com',
      role: 'ADMIN',
      isAdmin: true,
      tokenVersion: adminUserRecord?.tokenVersion ?? 0,
    });

    // 5.1 SSRF blocking on chat endpoint
    const ssrfReq = new NextRequest('http://localhost:3000/api/admin/intelligence/chat', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: 'Check overview',
        config: {
          primaryProvider: 'ollama',
          defaultModel: 'qwen2.5:7b',
          ollamaEndpoint: 'http://169.254.169.254/latest/meta-data/',
        },
      }),
    });
    const ssrfRes = await chatPost(ssrfReq);
    const ssrfJson = await ssrfRes.json();
    check(ssrfRes.status === 400 && ssrfJson.code === 'SSRF_BLOCKED', 'SSRF attack via ollamaEndpoint metadata IP is blocked with 400 SSRF_BLOCKED');

    let extBlocked = false;
    try {
      assertSafeExternalAiUrl('http://127.0.0.1:8080');
    } catch {
      extBlocked = true;
    }
    check(extBlocked, 'assertSafeExternalAiUrl blocks non-HTTPS / loopback URLs');
    check(assertLoopbackUrl('http://127.0.0.1:11434') === 'http://127.0.0.1:11434', 'assertLoopbackUrl permits localhost');
    check(Object.keys(safeParseToolArguments('{invalid_json')).length === 0, 'safeParseToolArguments recovers safely from malformed LLM JSON');

    // 5.2 Atomic TOCTOU lock on concurrent approval execution
    const pendingAudit = await prisma.aiToolAuditLog.create({
      data: {
        actorEmail: 'nibrasulhaqqamini@gmail.com',
        actorRole: 'SUPER_ADMIN',
        toolName: 'update_support_ticket_status',
        approvalLevel: 2,
        inputParams: { ticketId: 999999, status: 'OPEN' },
        previewSummary: 'Test concurrent lock',
        approvalStatus: 'PENDING',
        source: 'WEB_ADMIN',
      },
    });

    const mkExecReq = () =>
      new NextRequest('http://localhost:3000/api/admin/intelligence/tools/execute', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${adminToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ auditId: pendingAudit.id, decision: 'REJECT' }),
      });

    const [r1, r2] = await Promise.all([executePost(mkExecReq()), executePost(mkExecReq())]);
    const statuses = [r1.status, r2.status].sort();
    check(statuses[0] === 200 && statuses[1] === 409, `Concurrent approval race prevented atomically (statuses: ${statuses.join(', ')})`);

    await prisma.aiToolAuditLog.delete({ where: { id: pendingAudit.id } }).catch(() => {});

    // 5.3 Ground-truth comparison against PostgreSQL
    const superAdmin = {
      id: 1,
      email: 'nibrasulhaqqamini@gmail.com',
      role: 'SUPER_ADMIN' as const,
      isSuperAdmin: true,
      permissions: { ...ALL_MODULES_TRUE, all: true },
    };
    const [dbUsers, dbIncomplete, dbCards] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { profileReady: false } }),
      prisma.card.count(),
    ]);
    const userStats = await findRegisteredTool('get_user_statistics')!.execute({ window: 'month' }, superAdmin);
    const nfcStats = await findRegisteredTool('get_nfc_statistics')!.execute({}, superAdmin);
    check(
      userStats.data.totalUsers === dbUsers && userStats.data.incompleteProfiles === dbIncomplete,
      `get_user_statistics matches live PostgreSQL (${dbUsers} users, ${dbIncomplete} incomplete)`
    );
    check(
      nfcStats.data.totalCards === dbCards,
      `get_nfc_statistics matches live PostgreSQL (${dbCards} NFC cards)`
    );

    // 5.4 Hybrid Browser-to-Ollama Server-Side Prepare & Tool-Call Gate
    const prepReq = new NextRequest('http://localhost:3000/api/admin/intelligence/hybrid/prepare', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'Check overview', provider: 'ollama', model: 'qwen2.5:3b' }),
    });
    const prepRes = await hybridPreparePost(prepReq);
    const prepJson = await prepRes.json();
    check(
      prepRes.status === 200 && Boolean(prepJson.conversationId) && Array.isArray(prepJson.tools),
      'Hybrid /prepare returns conversationId and RBAC-filtered tool schemas'
    );

    const hybLevel4Req = new NextRequest('http://localhost:3000/api/admin/intelligence/hybrid/tool-call', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ conversationId: prepJson.conversationId, toolName: 'execute_raw_sql', arguments: {} }),
    });
    const hybLevel4Res = await hybridToolCallPost(hybLevel4Req);
    check(hybLevel4Res.status === 403, 'Hybrid /tool-call blocks Level 4 execute_raw_sql with 403');

    const hybReadReq = new NextRequest('http://localhost:3000/api/admin/intelligence/hybrid/tool-call', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ conversationId: prepJson.conversationId, toolName: 'get_platform_overview', arguments: {} }),
    });
    const hybReadRes = await hybridToolCallPost(hybReadReq);
    const hybReadJson = await hybReadRes.json();
    check(
      hybReadRes.status === 200 && hybReadJson.status === 'EXECUTED' && hybReadJson.data?.totalUsers === dbUsers,
      `Hybrid /tool-call executes authorized Level 1 read tool against PostgreSQL (${dbUsers} users)`
    );

    if (prepJson.conversationId) {
      await prisma.aiConversation.delete({ where: { id: prepJson.conversationId } }).catch(() => {});
    }
  }

  console.log(`\nALL TAPFOLIO INTELLIGENCE TESTS PASSED: ${passed}/${total} (100%)\n`);
  await prisma.$disconnect();
}

run().catch(async (err) => {
  console.error('\nTAPFOLIO INTELLIGENCE TEST FAILED:', err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
