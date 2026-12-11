import React from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Lock,
  Cpu,
  ShieldCheck,
  Terminal,
  ArrowRight,
  CheckCircle2,
  Clock,
} from 'lucide-react';

export const metadata = {
  title: 'Tapfolio Intelligence — AI Operations & Administration Platform',
  description:
    'Privacy-first AI operations assistant for Tapfolio administrators. Runs locally via Ollama or connects securely to Tapfolio Admin.',
};

export default function TapfolioIntelligenceLandingPage() {
  return (
    <main className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <div className="max-w-5xl mx-auto px-6 py-16 space-y-12">
        {/* Hero */}
        <section className="bg-white border border-slate-200 rounded-3xl p-8 md:p-12 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 text-[#0052FF] text-xs font-medium">
            <Sparkles size={14} />
            Tapfolio Intelligence · v1.0.0 Public Beta
          </div>

          <h1 className="text-3xl md:text-5xl font-semibold tracking-tight text-slate-950">
            Manage the Tapfolio ecosystem with local-first AI.
          </h1>

          <p className="text-base md:text-lg text-slate-600 max-w-3xl leading-relaxed">
            Tapfolio Intelligence connects to your verified Tapfolio Admin infrastructure to query live user
            growth, NFC card telemetry, UEBA security alerts, and support tickets—with strict RBAC enforcement,
            human approval gates, and Local-Only Privacy Mode by default.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              href="/admin/intelligence"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#0052FF] text-white text-sm font-medium hover:bg-blue-700 transition"
            >
              Open Web Admin Workspace
              <ArrowRight size={16} />
            </Link>

            <div className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-medium">
              <Clock size={14} />
              macOS Desktop DMG (v1.0.0 · ARM64 · 3.82 MiB): Pending Apple Developer ID Signing &amp; Notarization
            </div>
          </div>
        </section>

        {/* Architecture & Privacy Pillars */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2">
            <Lock size={20} className="text-emerald-600" />
            <h2 className="text-base font-semibold">Local-Only Privacy Default</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Runs locally with Ollama (e.g. Qwen 2.5 3B/7B) on your Mac. Requests never silently leave your device to external cloud AI providers.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2">
            <ShieldCheck size={20} className="text-[#0052FF]" />
            <h2 className="text-base font-semibold">RBAC &amp; Approval Gates</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every tool call is validated server-side with Zod and Tapfolio module permissions. Sensitive mutations require explicit admin confirmation and immutable audit logging.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2">
            <Cpu size={20} className="text-slate-900" />
            <h2 className="text-base font-semibold">macOS Keychain Security</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Desktop administrator credentials are stored in the native macOS Keychain—never in plaintext browser storage—and cleared immediately on disconnect.
            </p>
          </div>
        </section>

        {/* System Requirements & Ollama Setup */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold">System Requirements (macOS)</h2>
            <ul className="space-y-2 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600" />
                Apple Silicon (M1 / M2 / M3 / M4, arm64) · macOS 13+
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600" />
                8 GB RAM minimum (qwen2.5:3b) · 16 GB RAM recommended (qwen2.5:7b)
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600" />
                4+ GB free disk space for local model weights
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600" />
                Internet required only for remote Tapfolio Admin API &amp; optional Hugging Face Hub
              </li>
            </ul>
            <div className="pt-2 text-[11px] text-slate-500">
              Cross-platform roadmap: macOS Intel, Windows x64, and Linux x64 installers will be published after native CI builds and verification on each target OS.
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Terminal size={18} className="text-[#0052FF]" />
              <h2 className="text-lg font-semibold">Local AI Setup (Ollama)</h2>
            </div>
            <p className="text-xs text-slate-600">
              Install Ollama from ollama.com, start the local service, and pull a hardware-compatible model:
            </p>
            <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs overflow-x-auto">
{`brew install ollama
ollama serve
ollama pull qwen2.5:3b`}
            </pre>
            <p className="text-xs text-slate-500">
              Release v1.0.0 includes first-launch onboarding, disk-space checks, streaming model downloads, and full audit logging.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
