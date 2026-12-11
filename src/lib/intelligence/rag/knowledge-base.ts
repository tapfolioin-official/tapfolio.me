import prisma from '@/lib/db';

const DEFAULT_KNOWLEDGE_DOCS = [
  {
    category: 'PLATFORM_DOCS',
    title: 'Tapfolio Product Architecture & NFC Digital Identity',
    content:
      'Tapfolio is a digital identity and NFC business card platform (https://www.tapfolio.me). Users create public profiles (/portfolio/[username]), manage NFC cards (Card model with publicToken, isActive, views, scans), connect with other users, and track tap analytics.',
    tags: ['nfc', 'cards', 'profiles', 'architecture'],
  },
  {
    category: 'BUSINESS_RULES',
    title: 'Tapfolio Administrative RBAC & Security Policy',
    content:
      'Administrative access is governed by Role-Based Access Control (SUPER_ADMIN, ADMIN, MODERATOR, MARKETING, SUPPORT, ANALYST) across 11 modules. Level 1 read tools execute immediately for authorized admins; Level 2 reversible mutations require confirmation; Level 3 sensitive actions (suspend_user_access, revoke_user_sessions, block_malicious_ip) require explicit approval and elevated permissions; Level 4 actions (raw SQL, secret exposure, auth bypass) are strictly prohibited.',
    tags: ['rbac', 'security', 'policy', 'approvals'],
  },
  {
    category: 'PLATFORM_DOCS',
    title: 'Tapfolio UEBA & Security Monitoring',
    content:
      'Tapfolio includes a User and Entity Behavior Analytics (UEBA) engine monitoring 15 threat categories (brute force, credential stuffing, account takeover, nonce replay, HMAC mismatch, privilege escalation, etc.), PostgreSQL distributed nonce replay protection, and server-side JWT revocation.',
    tags: ['ueba', 'security', 'monitoring'],
  },
];

export async function ensureSeededKnowledge(actorEmail: string): Promise<void> {
  try {
    const count = await prisma.aiKnowledgeDocument.count();
    if (count > 0) return;

    await prisma.aiKnowledgeDocument.createMany({
      data: DEFAULT_KNOWLEDGE_DOCS.map((d) => ({
        ...d,
        createdBy: actorEmail,
      })),
    });
  } catch {
    // Non-fatal if DB unavailable
  }
}

export async function searchKnowledgeBase(query: string, limit = 4) {
  const docs = await prisma.aiKnowledgeDocument.findMany({
    orderBy: { updatedAt: 'desc' },
    take: 50,
  });

  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  if (terms.length === 0) {
    return docs.slice(0, limit);
  }

  const scored = docs
    .map((doc) => {
      const haystack = `${doc.title} ${doc.category} ${doc.content}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (haystack.includes(term)) score += 1;
        if (doc.title.toLowerCase().includes(term)) score += 1;
      }
      return { doc, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.doc);

  return scored.length > 0 ? scored : docs.slice(0, Math.min(2, limit));
}
