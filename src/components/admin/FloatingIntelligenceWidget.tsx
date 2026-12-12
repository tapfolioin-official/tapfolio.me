'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Sparkles, X, Send, ArrowUpRight, Loader2, Shield } from 'lucide-react';

export default function FloatingIntelligenceWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);

  // Do not show floating widget on the full-screen Intelligence workspace itself
  if (pathname === '/admin/intelligence') {
    return null;
  }

  const handleSend = async (customText?: string) => {
    const text = (customText ?? prompt).trim();
    if (!text || loading) return;

    setMessages((prev) => [...prev, { role: 'user', text }]);
    if (!customText) setPrompt('');
    setLoading(true);

    try {
      const rawBase = (process.env.NEXT_PUBLIC_TAPFOLIO_API_URL || '').trim().replace(/\/+$/, '');
      const apiBase = rawBase && !/^https?:\/\//i.test(rawBase) ? `https://${rawBase}` : rawBase;
      let providerConfig: Record<string, unknown> | undefined;
      try {
        const saved = localStorage.getItem('tapfolio_ai_provider_config');
        if (saved) providerConfig = JSON.parse(saved);
      } catch {}
      const reqInit: RequestInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message: `[Context page: ${pathname}] ${text}`,
          source: 'WEB_ADMIN',
          ...(providerConfig ? { providerConfig } : {}),
        }),
      };
      let res: Response;
      if (apiBase) {
        try {
          res = await fetch(`${apiBase}/api/admin/intelligence/chat`, reqInit);
          if ([502, 503, 504].includes(res.status)) {
            res = await fetch('/api/admin/intelligence/chat', reqInit);
          }
        } catch {
          res = await fetch('/api/admin/intelligence/chat', reqInit);
        }
      } else {
        res = await fetch('/api/admin/intelligence/chat', reqInit);
      }
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply || data.error || 'No response received.',
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Failed to reach Tapfolio Intelligence API.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed bottom-6 right-6 z-50"
      style={{ position: 'fixed', bottom: '24px', right: '24px', top: 'auto', left: 'auto', zIndex: 50 }}
    >
      {open ? (
        <div className="w-[380px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-xl shadow-2xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/80">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#0052FF] text-white flex items-center justify-center">
                <Sparkles size={14} />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">Tapfolio Intelligence</div>
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Shield size={10} className="text-emerald-600" />
                  RBAC Verified · {pathname}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href="/admin/intelligence"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#0052FF] hover:bg-blue-50 transition"
                title="Open Full Workspace"
              >
                <ArrowUpRight size={16} />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
                aria-label="Close Assistant"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="p-4 h-72 overflow-y-auto space-y-3 bg-white">
            {messages.length === 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-500">
                  Ask about live Tapfolio users, NFC cards, security events, or reports:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Summarize the Tapfolio ecosystem',
                    'Investigate recent auth failures',
                    'How many users registered this month?',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleSend(chip)}
                      className="text-left text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#0052FF] hover:text-[#0052FF] text-slate-700 transition"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, i) => (
                <div
                  key={i}
                  className={`text-xs leading-relaxed rounded-xl px-3 py-2 ${
                    m.role === 'user'
                      ? 'bg-[#0052FF] text-white ml-8'
                      : 'bg-slate-100 text-slate-800 mr-6 whitespace-pre-wrap'
                  }`}
                >
                  {m.text}
                </div>
              ))
            )}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 size={14} className="animate-spin text-[#0052FF]" />
                Querying verified Tapfolio telemetry...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-slate-100 bg-slate-50/60 flex items-center gap-2"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask Tapfolio Intelligence..."
              className="flex-1 text-xs px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-[#0052FF]"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="p-2 rounded-xl bg-[#0052FF] text-white disabled:opacity-40 hover:bg-blue-700 transition"
              aria-label="Send"
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 px-4 py-3 rounded-full bg-[#0052FF] text-white shadow-lg hover:bg-blue-700 transition text-sm font-medium"
        >
          <Sparkles size={16} />
          <span>Intelligence</span>
        </button>
      )}
    </div>
  );
}
