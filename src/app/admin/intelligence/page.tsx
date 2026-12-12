'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Plus,
  Search,
  Send,
  Mic,
  MicOff,
  Volume2,
  Shield,
  Lock,
  Cpu,
  Download,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Play,
  BookOpen,
  Settings,
  RefreshCw,
  ArrowUpRight,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import type {
  AiProviderConfig,
  AiProviderId,
  PendingToolApproval,
  StructuredResponsePayload,
} from '@/lib/intelligence/types';

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  structuredData?: StructuredResponsePayload | null;
  pendingApproval?: PendingToolApproval | null;
  provider?: string;
  model?: string;
}

const RAW_INTELLIGENCE_API_BASE = (process.env.NEXT_PUBLIC_TAPFOLIO_API_URL || '').trim().replace(/\/+$/, '');
const INTELLIGENCE_API_BASE =
  RAW_INTELLIGENCE_API_BASE && !/^https?:\/\//i.test(RAW_INTELLIGENCE_API_BASE)
    ? `https://${RAW_INTELLIGENCE_API_BASE}`
    : RAW_INTELLIGENCE_API_BASE;

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (INTELLIGENCE_API_BASE && path.startsWith('/api/admin/intelligence')) {
    try {
      const res = await fetch(`${INTELLIGENCE_API_BASE}${path}`, {
        ...init,
        credentials: 'include',
      });
      // If Render is cold-starting / temporarily returning 502-504, fall back to same-origin Vercel API
      if (![502, 503, 504].includes(res.status)) {
        return res;
      }
    } catch {
      // Network/CORS/cold-start failure on external API: fall back to same-origin Vercel API
    }
  }
  return fetch(path, { ...init, credentials: 'include' });
}

const DEFAULT_CONFIG: AiProviderConfig = {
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
  hfToken: '',
  openaiBaseUrl: '',
  openaiApiKey: '',
};

const QUICK_PROMPTS = [
  'Summarize the entire Tapfolio ecosystem',
  'Show me all users registered this month',
  'Find users with incomplete profiles',
  'Investigate recent authentication failures',
  'Generate this month’s platform performance report',
  'Show NFC digital card statistics',
  'Show unresolved support tickets',
  'Show pending Tapfolio Games submissions',
];

export default function TapfolioIntelligencePage() {
  const [activeTab, setActiveTab] = useState<'assistant' | 'models' | 'automations' | 'knowledge'>('assistant');

  // Provider Config (persisted in localStorage without exposing to server logs)
  const [config, setConfig] = useState<AiProviderConfig>(DEFAULT_CONFIG);

  // Conversations & Chat
  const [conversations, setConversations] = useState<any[]>([]);
  const [convSearch, setConvSearch] = useState('');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  // Voice
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Admin Connection & Backend State
  const [adminSession, setAdminSession] = useState<{
    checking: boolean;
    connected: boolean;
    email?: string;
    role?: string;
    backendRuntime?: string;
    dbConnected?: boolean;
    dbLatencyMs?: number;
    groqConfigured?: boolean;
    error?: string;
  }>({ checking: true, connected: false });
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Browser-to-Local Ollama State (runs directly from user's browser to 127.0.0.1:11434)
  const [browserOllama, setBrowserOllama] = useState<{
    state: 'checking' | 'available' | 'cors_blocked' | 'unavailable';
    version?: string;
    models: any[];
    latencyMs?: number;
    detail?: string;
  }>({ state: 'checking', models: [] });

  // Providers / Ollama / HF state
  const [ollamaStatus, setOllamaStatus] = useState<any>(null);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [pullModelName, setPullModelName] = useState('qwen2.5:3b');
  const [pulling, setPulling] = useState(false);
  const [hfAccount, setHfAccount] = useState<any>(null);
  const [hfSearchQuery, setHfSearchQuery] = useState('qwen2.5 instruct gguf');
  const [hfModels, setHfModels] = useState<any[]>([]);
  const [hfInspectResult, setHfInspectResult] = useState<any>(null);
  const [providerMsg, setProviderMsg] = useState<string | null>(null);

  // Automations & Audit Logs
  const [automations, setAutomations] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [newAutoName, setNewAutoName] = useState('');
  const [newAutoDesc, setNewAutoDesc] = useState('');
  const [newAutoTool, setNewAutoTool] = useState('get_platform_overview');

  // Knowledge Base
  const [knowledgeDocs, setKnowledgeDocs] = useState<any[]>([]);
  const [kbTitle, setKbTitle] = useState('');
  const [kbCategory, setKbCategory] = useState<'PLATFORM_DOCS' | 'BUSINESS_RULES' | 'ADMIN_PREFERENCE' | 'OPERATIONAL_NOTE'>('OPERATIONAL_NOTE');
  const [kbContent, setKbContent] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('tapfolio_intelligence_config');
      if (saved) {
        const parsed = { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
        setConfig(parsed);
        checkConnectionStatus(parsed);
        probeBrowserOllama(parsed);
      } else {
        checkConnectionStatus(DEFAULT_CONFIG);
        probeBrowserOllama(DEFAULT_CONFIG);
      }
    } catch {
      checkConnectionStatus(DEFAULT_CONFIG);
      probeBrowserOllama(DEFAULT_CONFIG);
    }
    loadConversations();
    loadProviders();
  }, []);

  const probeBrowserOllama = async (activeConfig: AiProviderConfig = config) => {
    const base = (activeConfig.ollamaEndpoint || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
    setBrowserOllama((prev) => ({ ...prev, state: 'checking' }));
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const [tagsRes, verRes] = await Promise.all([
        fetch(`${base}/api/tags`, { signal: controller.signal }),
        fetch(`${base}/api/version`, { signal: controller.signal }).catch(() => null),
      ]);
      clearTimeout(timer);

      if (tagsRes.status === 403) {
        setBrowserOllama({
          state: 'cors_blocked',
          models: [],
          latencyMs: Date.now() - start,
          detail: `Ollama rejected browser Origin (${window.location.origin}). Set OLLAMA_ORIGINS="https://tapfolio.me,https://www.tapfolio.me" and restart Ollama.`,
        });
        return;
      }

      if (!tagsRes.ok) {
        setBrowserOllama({
          state: 'unavailable',
          models: [],
          latencyMs: Date.now() - start,
          detail: `Ollama returned HTTP ${tagsRes.status}`,
        });
        return;
      }

      const tagsData = await tagsRes.json();
      const verData = verRes && verRes.ok ? await verRes.json() : null;
      const models = Array.isArray(tagsData?.models) ? tagsData.models : [];
      setBrowserOllama({
        state: 'available',
        version: verData?.version || 'detected',
        models,
        latencyMs: Date.now() - start,
      });
      setOllamaStatus({
        running: true,
        version: verData?.version || 'detected',
        models: models.map((m: any) => ({
          name: m.name,
          sizeGb: Number(((m.size || 0) / 1024 ** 3).toFixed(2)),
        })),
        latencyMs: Date.now() - start,
      });
      if (models.length > 0 && !models.some((m: any) => m.name === activeConfig.defaultModel)) {
        saveConfig({ ...activeConfig, defaultModel: models[0].name });
      }
    } catch {
      const isRemoteHttps = window.location.protocol === 'https:' && window.location.hostname !== 'localhost';
      setBrowserOllama({
        state: isRemoteHttps ? 'cors_blocked' : 'unavailable',
        models: [],
        detail: isRemoteHttps
          ? `Could not connect from ${window.location.origin} to ${base}. Ensure Ollama is running with OLLAMA_ORIGINS="https://tapfolio.me,https://www.tapfolio.me" or use the Desktop App.`
          : `Ollama not reachable at ${base}. Ensure 'ollama serve' is running locally.`,
      });
    }
  };

  const checkConnectionStatus = async (activeConfig: AiProviderConfig = config) => {
    setAdminSession((prev) => ({ ...prev, checking: true, error: undefined }));
    try {
      const res = await apiFetch(
        `/api/admin/intelligence/status?endpoint=${encodeURIComponent(activeConfig.ollamaEndpoint)}`
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.connected) {
        setAdminSession({
          checking: false,
          connected: true,
          email: data.admin?.email,
          role: data.admin?.role,
          backendRuntime: data.backend?.runtime || 'vercel',
          dbConnected: Boolean(data.database?.connected),
          dbLatencyMs: data.database?.latencyMs,
          groqConfigured: Boolean(data.cloudInference?.groqConfigured),
        });
        if (data.ollama) setOllamaStatus(data.ollama);
      } else {
        setAdminSession({
          checking: false,
          connected: false,
          error: data.error || `Session invalid (HTTP ${res.status}). Please sign in again.`,
        });
      }
    } catch (err: unknown) {
      setAdminSession({
        checking: false,
        connected: false,
        error: `Unable to reach Tapfolio Admin API${err instanceof Error && err.message ? `: ${err.message}` : '.'}`,
      });
    }
  };

  const handleAdminReconnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || 'Invalid credentials.');
      } else {
        setLoginPassword('');
        await checkConnectionStatus();
        await Promise.all([loadConversations(), loadProviders()]);
      }
    } catch {
      setLoginError('Network error during sign-in.');
    } finally {
      setLoginLoading(false);
    }
  };

  const saveConfig = (next: AiProviderConfig) => {
    setConfig(next);
    try {
      localStorage.setItem('tapfolio_intelligence_config', JSON.stringify(next));
    } catch {}
  };

  const loadConversations = async (q = '') => {
    try {
      const res = await apiFetch(`/api/admin/intelligence/conversations?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        setConversations(data.conversations || []);
      }
    } catch {}
  };

  const selectConversation = async (id: string) => {
    setActiveConvId(id);
    try {
      const res = await apiFetch(`/api/admin/intelligence/conversations/${id}`);
      if (res.ok) {
        const data = await res.json();
        const msgs: ChatMessageItem[] = (data.conversation?.messages || []).map((m: any) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          structuredData: m.structuredData,
          pendingApproval: m.approvalStatus === 'PENDING' && Array.isArray(m.toolCalls) ? m.toolCalls[0] : null,
          provider: m.provider,
          model: m.model,
        }));
        setMessages(msgs);
      }
    } catch {}
  };

  const deleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await apiFetch(`/api/admin/intelligence/conversations?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConvId === id) {
          setActiveConvId(null);
          setMessages([]);
        }
      }
    } catch {}
  };

  const clearAllConversations = async () => {
    if (conversations.length === 0) return;
    if (!window.confirm('Delete all saved AI chat sessions? This cannot be undone.')) return;
    try {
      const res = await apiFetch('/api/admin/intelligence/conversations?all=true', {
        method: 'DELETE',
      });
      if (res.ok) {
        setConversations([]);
        setActiveConvId(null);
        setMessages([]);
      }
    } catch {}
  };

  const loadProviders = async () => {
    try {
      const res = await apiFetch(`/api/admin/intelligence/providers?endpoint=${encodeURIComponent(config.ollamaEndpoint)}`);
      if (res.ok) {
        const data = await res.json();
        setOllamaStatus(data.ollama);
        setRecommendations(data.recommendations || []);
        const installed = Array.isArray(data.ollama?.models) ? data.ollama.models : [];
        if (installed.length > 0 && !installed.some((m: any) => m.name === config.defaultModel)) {
          saveConfig({ ...config, defaultModel: installed[0].name });
        }
      }
    } catch {}
  };

  const loadAutomationsAndAudit = async () => {
    try {
      const [autoRes, auditRes] = await Promise.all([
        apiFetch('/api/admin/intelligence/automations'),
        apiFetch('/api/admin/intelligence/tools/execute'),
      ]);
      if (autoRes.ok) {
        const a = await autoRes.json();
        setAutomations(a.rules || []);
      }
      if (auditRes.ok) {
        const l = await auditRes.json();
        setAuditLogs(l.logs || []);
      }
    } catch {}
  };

  const loadKnowledge = async () => {
    try {
      const res = await apiFetch('/api/admin/intelligence/knowledge');
      if (res.ok) {
        const data = await res.json();
        setKnowledgeDocs(data.documents || []);
      }
    } catch {}
  };

  useEffect(() => {
    if (activeTab === 'automations') loadAutomationsAndAudit();
    if (activeTab === 'knowledge') loadKnowledge();
    if (activeTab === 'models') loadProviders();
  }, [activeTab]);

  const sendMessage = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;

    const tempId = `temp_${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, role: 'user', content: text }]);
    if (!customText) setInput('');
    setSending(true);

    try {
      // HYBRID ARCHITECTURE:
      // When primaryProvider is local Ollama and browser can reach user's 127.0.0.1:11434:
      // 1. Prepare context & RBAC-filtered tool schemas on Vercel (/hybrid/prepare)
      // 2. Run inference directly in browser against local Ollama
      // 3. Send proposed tool_calls to Vercel (/hybrid/tool-call) for RBAC, Zod & approval checks
      // 4. Send tool results back to local Ollama for final synthesis & persist on Vercel (/hybrid/save-message)
      if (config.primaryProvider === 'ollama' && browserOllama.state === 'available') {
        const prepRes = await apiFetch('/api/admin/intelligence/hybrid/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: activeConvId,
            message: text,
            provider: 'ollama',
            model: config.defaultModel,
            source: 'WEB_ADMIN',
          }),
        });
        const prepData = await prepRes.json();
        if (!prepRes.ok) {
          setMessages((prev) => [
            ...prev,
            { id: `err_${Date.now()}`, role: 'assistant', content: prepData.error || 'Failed to prepare session.' },
          ]);
          return;
        }

        const convId = prepData.conversationId;
        if (convId && !activeConvId) {
          setActiveConvId(convId);
          loadConversations(convSearch);
        }

        const ollamaBase = (config.ollamaEndpoint || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
        const ollamaMessages: any[] = [
          { role: 'system', content: prepData.systemPrompt },
          ...(prepData.history || []),
          { role: 'user', content: text },
        ];

        let firstData: any;
        try {
          const firstRes = await fetch(`${ollamaBase}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({
              model: config.defaultModel,
              messages: ollamaMessages,
              tools: config.toolCallingEnabled ? prepData.tools : undefined,
              stream: false,
              options: {
                temperature: config.temperature,
                num_ctx: config.contextSize,
                num_predict: config.maxTokens,
              },
            }),
          });
          if (!firstRes.ok) {
            throw new Error(`Local Ollama error (HTTP ${firstRes.status})`);
          }
          firstData = await firstRes.json();
        } catch (ollamaErr: unknown) {
          // If browser-to-local Ollama is blocked by Chrome Private Network Access, fall back to server agent/data engine
          const fallbackRes = await apiFetch('/api/admin/intelligence/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conversationId: convId,
              message: text,
              source: 'WEB_ADMIN',
              providerConfig: config,
            }),
          });
          const fallbackData = await fallbackRes.json().catch(() => ({}));
          if (fallbackRes.ok && fallbackData.reply) {
            setMessages((prev) => [
              ...prev,
              {
                id: fallbackData.messageId || `fb_${Date.now()}`,
                role: 'assistant',
                content: fallbackData.reply,
                structuredData: fallbackData.structuredData,
                pendingApproval: fallbackData.pendingApproval,
                provider: fallbackData.providerUsed || config.primaryProvider,
                model: fallbackData.modelUsed || config.defaultModel,
              },
            ]);
            loadConversations(convSearch);
            return;
          }
          throw ollamaErr;
        }
        const firstMsg = firstData?.message || {};
        const toolCalls = Array.isArray(firstMsg.tool_calls) ? firstMsg.tool_calls : [];

        if (toolCalls.length === 0) {
          const finalContent = firstMsg.content || 'No response generated.';
          const saveRes = await apiFetch('/api/admin/intelligence/hybrid/save-message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conversationId: convId,
              content: finalContent,
              provider: 'ollama',
              model: config.defaultModel,
            }),
          });
          const saveJson = await saveRes.json().catch(() => ({}));
          setMessages((prev) => [
            ...prev,
            {
              id: saveJson.messageId || `ast_${Date.now()}`,
              role: 'assistant',
              content: finalContent,
              provider: 'ollama',
              model: config.defaultModel,
            },
          ]);
          return;
        }

        let structuredData: any = null;
        let pendingApproval: any = null;
        const toolResultMsgs: any[] = [];

        for (const tc of toolCalls.slice(0, 3)) {
          const tName = tc.function?.name || '';
          const tArgs =
            typeof tc.function?.arguments === 'string'
              ? JSON.parse(tc.function.arguments || '{}')
              : tc.function?.arguments || {};

          const execRes = await apiFetch('/api/admin/intelligence/hybrid/tool-call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conversationId: convId,
              toolName: tName,
              arguments: tArgs,
              source: 'WEB_ADMIN',
            }),
          });
          const execData = await execRes.json();

          if (execData.status === 'PENDING_APPROVAL' && execData.pendingApproval) {
            pendingApproval = execData.pendingApproval;
            const approvalText = `Approval required before executing **${tName}** (Level ${pendingApproval.approvalLevel}):\n\n${pendingApproval.previewSummary}\n\nReview and click **Approve & Execute** to proceed.`;
            await apiFetch('/api/admin/intelligence/hybrid/save-message', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                conversationId: convId,
                content: approvalText,
                provider: 'ollama',
                model: config.defaultModel,
                toolCalls: [pendingApproval],
                approvalStatus: 'PENDING',
              }),
            });
            setMessages((prev) => [
              ...prev,
              {
                id: `apr_${Date.now()}`,
                role: 'assistant',
                content: approvalText,
                pendingApproval,
                provider: 'ollama',
                model: config.defaultModel,
              },
            ]);
            return;
          }

          if (execData.structuredData) structuredData = execData.structuredData;
          toolResultMsgs.push({
            role: 'tool',
            content: JSON.stringify(
              execRes.ok ? { summary: execData.summary, data: execData.data } : { error: execData.error }
            ),
          });
        }

        const secondRes = await fetch(`${ollamaBase}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({
            model: config.defaultModel,
            messages: [
              ...ollamaMessages,
              {
                role: 'assistant',
                content: firstMsg.content || '',
                tool_calls: toolCalls.map((tc: any) => ({
                  ...tc,
                  function: {
                    name: tc.function?.name,
                    arguments:
                      typeof tc.function?.arguments === 'string'
                        ? JSON.parse(tc.function.arguments || '{}')
                        : tc.function?.arguments || {},
                  },
                })),
              },
              ...toolResultMsgs,
            ],
            stream: false,
            options: {
              temperature: config.temperature,
              num_ctx: config.contextSize,
              num_predict: config.maxTokens,
            },
          }),
        });
        const secondData = secondRes.ok ? await secondRes.json() : null;
        const finalContent = secondData?.message?.content || structuredData?.summary || 'Completed.';

        const saveRes = await apiFetch('/api/admin/intelligence/hybrid/save-message', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: convId,
            content: finalContent,
            structuredData,
            provider: 'ollama',
            model: config.defaultModel,
          }),
        });
        const saveJson = await saveRes.json().catch(() => ({}));
        setMessages((prev) => [
          ...prev,
          {
            id: saveJson.messageId || `ast_${Date.now()}`,
            role: 'assistant',
            content: finalContent,
            structuredData,
            provider: 'ollama',
            model: config.defaultModel,
          },
        ]);
        return;
      }

      // Server-side path (cloud provider if explicitly enabled, or verified PostgreSQL read fallback)
      const res = await apiFetch('/api/admin/intelligence/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: activeConvId,
          message: text,
          source: 'WEB_ADMIN',
          config,
        }),
      });
      const data = await res.json();
      if (data.conversationId && !activeConvId) {
        setActiveConvId(data.conversationId);
        loadConversations(convSearch);
      }

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { id: `err_${Date.now()}`, role: 'assistant', content: data.error || 'Error processing request.' },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: data.messageId || `ast_${Date.now()}`,
            role: 'assistant',
            content: data.reply,
            structuredData: data.structuredData,
            pendingApproval: data.pendingApproval,
            provider: data.providerUsed,
            model: data.modelUsed,
          },
        ]);
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { id: `err_${Date.now()}`, role: 'assistant', content: err?.message || 'Network error reaching Tapfolio Intelligence.' },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleApprovalDecision = async (auditId: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      const res = await apiFetch('/api/admin/intelligence/tools/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auditId, decision }),
      });
      const data = await res.json();
      setMessages((prev) =>
        prev.map((m) =>
          m.pendingApproval?.auditId === auditId
            ? {
                ...m,
                pendingApproval: null,
                content:
                  decision === 'APPROVE'
                    ? `${m.content}\n\n✅ **Executed:** ${data.summary || 'Approved and executed.'}`
                    : `${m.content}\n\n❌ **Rejected:** Operation cancelled by administrator.`,
              }
            : m
        )
      );
    } catch {}
  };

  const toggleVoiceInput = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
    window.speechSynthesis.speak(utterance);
  };

  const handlePullOllama = async () => {
    if (!pullModelName.trim()) return;
    setPulling(true);
    setProviderMsg(`Downloading ${pullModelName}...`);
    try {
      const res = await apiFetch('/api/admin/intelligence/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ollama_pull', model: pullModelName.trim(), endpoint: config.ollamaEndpoint }),
      });
      const data = await res.json();
      setProviderMsg(data.success ? `Successfully pulled ${pullModelName}.` : `Pull failed: ${data.error}`);
      loadProviders();
    } finally {
      setPulling(false);
    }
  };

  const handleDeleteOllama = async (model: string) => {
    const res = await apiFetch('/api/admin/intelligence/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ollama_delete', model, endpoint: config.ollamaEndpoint }),
    });
    const data = await res.json();
    setProviderMsg(data.success ? `Removed ${model}.` : `Delete failed: ${data.error}`);
    loadProviders();
  };

  const handleValidateHf = async () => {
    const res = await apiFetch('/api/admin/intelligence/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'hf_validate', token: config.hfToken || '' }),
    });
    const data = await res.json();
    setHfAccount(data);
  };

  const handleSearchHf = async () => {
    const res = await apiFetch('/api/admin/intelligence/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'hf_search',
        query: hfSearchQuery,
        ggufOnly: true,
        limit: 10,
        token: config.hfToken || undefined,
      }),
    });
    const data = await res.json();
    setHfModels(data.models || []);
  };

  const handleInspectHf = async (repoId: string) => {
    const res = await apiFetch('/api/admin/intelligence/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'hf_inspect',
        repoId,
        token: config.hfToken || undefined,
      }),
    });
    const data = await res.json();
    setHfInspectResult(data);
  };

  return (
    <div className="space-y-6 text-slate-900">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0052FF] text-white flex items-center justify-center">
            <Sparkles size={20} />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">Tapfolio Intelligence</h1>
            <p className="text-xs text-slate-500">
              RBAC-verified AI operations manager · {config.localOnlyMode ? 'Local-Only Privacy Mode Active' : 'External Cloud Inference Enabled'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`${INTELLIGENCE_API_BASE}/api/admin/intelligence/reports/export?period=monthly`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:border-[#0052FF] hover:text-[#0052FF] transition"
          >
            <FileSpreadsheet size={14} />
            Export Monthly CSV
          </a>
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {[
              { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
              { id: 'models', label: 'AI Models & Providers', icon: Cpu },
              { id: 'automations', label: 'Automations & Audit', icon: Settings },
              { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    activeTab === tab.id ? 'bg-white text-[#0052FF] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon size={13} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Connection & Runtime Status Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${adminSession.connected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            <span className="text-slate-500">Backend:</span>
            <span className="font-medium text-slate-900">
              {adminSession.connected
                ? `Online (${adminSession.backendRuntime === 'vercel' ? 'Vercel' : 'Local'} · PG ${adminSession.dbConnected ? `${adminSession.dbLatencyMs ?? 0}ms` : 'Err'})`
                : 'Checking'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                browserOllama.state === 'available'
                  ? 'bg-emerald-500'
                  : browserOllama.state === 'cors_blocked'
                  ? 'bg-amber-500'
                  : 'bg-slate-400'
              }`}
            />
            <span className="text-slate-500">Local Ollama (Browser):</span>
            <span className="font-medium text-slate-900">
              {browserOllama.state === 'available'
                ? `Available (${browserOllama.version || 'v'})`
                : browserOllama.state === 'cors_blocked'
                ? 'CORS Origin Blocked'
                : browserOllama.state === 'checking'
                ? 'Checking...'
                : 'Not Detected'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">Model:</span>
            <span className="font-medium text-slate-900">{config.defaultModel}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${adminSession.connected ? 'bg-emerald-500' : 'bg-red-500'}`} />
            <span className="text-slate-500">Admin:</span>
            <span className={`font-medium ${adminSession.connected ? 'text-emerald-700' : 'text-red-600'}`}>
              {adminSession.checking
                ? 'Checking...'
                : adminSession.connected && adminSession.email
                ? `${adminSession.email} (${adminSession.role})`
                : 'Disconnected'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Lock size={12} className="text-emerald-600" />
            <span className="text-slate-500">Privacy:</span>
            <span className="font-medium text-emerald-700">
              {config.localOnlyMode ? 'Local-Only Mode' : 'Cloud Enabled'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            checkConnectionStatus();
            probeBrowserOllama();
            loadProviders();
          }}
          className="inline-flex items-center gap-1 text-[#0052FF] hover:underline font-medium"
        >
          <RefreshCw size={12} /> Retry Local Connection
        </button>
      </div>

      {/* Browser-to-Ollama CORS / Availability Guidance + 1-Click Groq Cloud Switch */}
      {config.primaryProvider === 'ollama' &&
        (browserOllama.state === 'cors_blocked' || browserOllama.state === 'unavailable') && (
          <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 text-xs text-blue-950 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold">
                Local Ollama is not connected on {window.location.origin}
              </div>
              <button
                type="button"
                onClick={() =>
                  saveConfig({
                    ...config,
                    primaryProvider: 'groq',
                    defaultModel:
                      !config.defaultModel || config.defaultModel === 'qwen2.5:3b'
                        ? 'openai/gpt-oss-20b'
                        : config.defaultModel,
                    localOnlyMode: false,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-[#0052FF] hover:bg-blue-700 text-white font-semibold shadow-sm transition cursor-pointer"
              >
                {adminSession.groqConfigured ? 'Use Groq Cloud (Ready Now)' : 'Switch to Groq Cloud'}
              </button>
            </div>
            <p className="text-blue-900">
              {adminSession.groqConfigured
                ? 'Click "Use Groq Cloud (Ready Now)" above to run AI immediately on Tapfolio servers, or start Local Ollama with OLLAMA_ORIGINS and click Retry Local Connection:'
                : 'To answer any custom question without Local Ollama, click "Switch to Groq Cloud" and make sure GROQ_API_KEY is added in Vercel & Render Environment Variables — or start Local Ollama with OLLAMA_ORIGINS:'}
            </p>
            <pre className="p-2.5 rounded-xl bg-slate-900 text-slate-100 overflow-x-auto">
{`OLLAMA_ORIGINS="https://tapfolio.me,https://www.tapfolio.me" ollama serve`}
            </pre>
          </div>
        )}

      {/* Inline Admin Reconnect Banner when session is expired/revoked */}
      {!adminSession.checking && !adminSession.connected && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <AlertTriangle size={16} className="text-amber-600" />
              Admin Session Disconnected
            </div>
            <p className="text-xs text-amber-900">
              {adminSession.error || 'Your administrator session has expired or been revoked. Sign in with your Tapfolio administrator credentials to restore live database access.'}
            </p>
            {loginError && <p className="text-xs text-red-600 font-medium">{loginError}</p>}
          </div>
          <form onSubmit={handleAdminReconnect} className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="Admin email"
              className="px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs text-slate-900"
            />
            <input
              type="password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Password"
              className="px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs text-slate-900"
            />
            <button
              type="submit"
              disabled={loginLoading}
              className="px-4 py-2 rounded-xl bg-[#0052FF] text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {loginLoading ? 'Signing in...' : 'Restore Session'}
            </button>
            <Link
              href="/admin/login?redirect=/admin/intelligence"
              className="px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              Full Login Page
            </Link>
          </form>
        </div>
      )}

      {/* TAB 1: AI ASSISTANT WORKSPACE */}
      {activeTab === 'assistant' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[680px]">
          {/* Sidebar */}
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveConvId(null);
                setMessages([]);
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0052FF] text-white text-xs font-medium hover:bg-blue-700 transition"
            >
              <Plus size={14} />
              New Session
            </button>

            <div className="relative">
              <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={convSearch}
                onChange={(e) => {
                  setConvSearch(e.target.value);
                  loadConversations(e.target.value);
                }}
                placeholder="Search history..."
                className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#0052FF]"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 max-h-[540px]">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`group flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs transition ${
                    activeConvId === c.id ? 'bg-blue-50 text-[#0052FF] font-medium' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectConversation(c.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="truncate">{c.title}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {c.provider} · {c._count?.messages ?? 0} msgs
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => deleteConversation(c.id, e)}
                    title="Delete chat session"
                    aria-label="Delete chat session"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-70 group-hover:opacity-100 transition cursor-pointer shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {conversations.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">No saved sessions yet.</p>
              )}
            </div>
            {conversations.length > 0 && (
              <button
                type="button"
                onClick={clearAllConversations}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-red-200 bg-red-50/70 text-red-600 text-[11px] font-medium hover:bg-red-100 transition cursor-pointer"
              >
                <Trash2 size={12} />
                Clear All Sessions
              </button>
            )}
          </div>

          {/* Main Chat Panel */}
          <div className="lg:col-span-9 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden">
            {/* Top Status Strip */}
            <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-medium text-slate-700">
                  Provider: {config.primaryProvider} ({config.defaultModel})
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
                    config.localOnlyMode ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  <Lock size={11} />
                  {config.localOnlyMode ? 'Local-Only Privacy' : 'Cloud Allowed'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('models')}
                className="text-xs text-[#0052FF] hover:underline font-medium"
              >
                Configure Model & Provider
              </button>
            </div>

            {/* Messages Area */}
            <div className="flex-1 p-6 overflow-y-auto space-y-5 max-h-[540px]">
              {messages.length === 0 ? (
                <div className="max-w-2xl mx-auto py-8 space-y-5">
                  <div className="text-center space-y-2">
                    <h2 className="text-lg font-semibold text-slate-900">Tapfolio Operations Assistant</h2>
                    <p className="text-xs text-slate-500">
                      Every query executes against verified PostgreSQL models and enforces your administrator RBAC permissions.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        className="text-left p-3 rounded-xl border border-slate-200 hover:border-[#0052FF] hover:bg-blue-50/30 text-xs text-slate-700 transition"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-3xl rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-[#0052FF] text-white'
                          : 'bg-slate-50 border border-slate-200 text-slate-800'
                      }`}
                    >
                      {m.content}
                      {m.role === 'assistant' && (
                        <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{m.provider || config.primaryProvider} · {m.model || config.defaultModel}</span>
                          <button
                            type="button"
                            onClick={() => speakText(m.content)}
                            className="inline-flex items-center gap-1 hover:text-[#0052FF]"
                          >
                            <Volume2 size={12} /> Read Aloud
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Structured Data Card */}
                    {m.structuredData && (
                      <div className="mt-3 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{m.structuredData.title}</div>
                            <div className="text-[11px] text-slate-400">
                              Source: {m.structuredData.source}
                              {m.structuredData.dateRange ? ` · ${m.structuredData.dateRange}` : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {m.structuredData.links?.map((l) => (
                              <Link
                                key={l.href}
                                href={l.href}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#0052FF] hover:underline"
                              >
                                {l.label} <ArrowUpRight size={12} />
                              </Link>
                            ))}
                          </div>
                        </div>

                        {m.structuredData.metrics && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            {m.structuredData.metrics.map((metric, idx) => (
                              <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                                <div className="text-[11px] text-slate-500">{metric.label}</div>
                                <div className="text-base font-semibold text-slate-900 mt-0.5">{metric.value}</div>
                                {metric.delta && <div className="text-[11px] text-slate-500 mt-0.5">{metric.delta}</div>}
                              </div>
                            ))}
                          </div>
                        )}

                        {m.structuredData.table && m.structuredData.table.rows.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse">
                              <thead>
                                <tr className="border-b border-slate-200 text-slate-500">
                                  {m.structuredData.table.columns.map((col) => (
                                    <th key={col} className="py-2 pr-3 font-medium">{col}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {m.structuredData.table.rows.map((row, rIdx) => (
                                  <tr key={rIdx} className="border-b border-slate-100 text-slate-700">
                                    {row.map((cell, cIdx) => (
                                      <td key={cIdx} className="py-2 pr-3">{cell}</td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Level 2 / Level 3 Approval Interface */}
                    {m.pendingApproval && (
                      <div className="mt-3 w-full max-w-2xl rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-amber-900 text-xs font-semibold">
                          <AlertTriangle size={15} />
                          Authorization Approval Required (Level {m.pendingApproval.approvalLevel} · {m.pendingApproval.toolName})
                        </div>
                        <p className="text-xs text-amber-950">{m.pendingApproval.previewSummary}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleApprovalDecision(m.pendingApproval!.auditId, 'APPROVE')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0052FF] text-white text-xs font-medium hover:bg-blue-700"
                          >
                            <CheckCircle2 size={13} /> Approve & Execute
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApprovalDecision(m.pendingApproval!.auditId, 'REJECT')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                          >
                            <XCircle size={13} /> Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}

              {sending && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 size={14} className="animate-spin text-[#0052FF]" />
                  Executing authorized query...
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`p-2.5 rounded-xl border transition ${
                  listening
                    ? 'bg-red-50 border-red-300 text-red-600'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-[#0052FF]'
                }`}
                title="Voice Input"
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Tapfolio Intelligence about users, NFC cards, security events, or request an action..."
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#0052FF]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0052FF] text-white text-sm font-medium disabled:opacity-40 hover:bg-blue-700 transition"
              >
                <Send size={15} />
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: AI MODELS & PROVIDERS */}
      {activeTab === 'models' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Provider Settings Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">AI Provider & Privacy Settings</h2>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.localOnlyMode}
                  onChange={(e) => saveConfig({ ...config, localOnlyMode: e.target.checked })}
                  className="accent-[#0052FF]"
                />
                Local-Only Privacy Mode
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Primary Provider</label>
                <select
                  value={config.primaryProvider}
                  onChange={(e) => {
                    const nextProvider = e.target.value as AiProviderId;
                    let nextModel = config.defaultModel;
                    let nextLocalOnly = config.localOnlyMode;
                    if (nextProvider === 'groq') {
                      nextLocalOnly = false;
                      if (!nextModel || nextModel === 'qwen2.5:3b') {
                        nextModel = 'openai/gpt-oss-20b';
                      }
                    } else if (
                      nextProvider === 'ollama' &&
                      ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'].includes(nextModel)
                    ) {
                      nextModel = 'qwen2.5:3b';
                    }
                    saveConfig({
                      ...config,
                      primaryProvider: nextProvider,
                      defaultModel: nextModel,
                      localOnlyMode: nextLocalOnly,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="ollama">Ollama (Local Free)</option>
                  <option value="groq">Groq Cloud (GPT-OSS / Qwen)</option>
                  <option value="local-gguf">Local GGUF / MLX Server</option>
                  <option value="huggingface">Hugging Face Inference Providers</option>
                  <option value="openai-compatible">OpenAI-Compatible Endpoint</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Default Model</label>
                <input
                  type="text"
                  value={config.defaultModel}
                  onChange={(e) => saveConfig({ ...config, defaultModel: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Ollama Endpoint</label>
                <input
                  type="text"
                  value={config.ollamaEndpoint}
                  onChange={(e) => saveConfig({ ...config, ollamaEndpoint: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Temperature ({config.temperature})</label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={config.temperature}
                  onChange={(e) => saveConfig({ ...config, temperature: Number(e.target.value) })}
                  className="w-full accent-[#0052FF]"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Max Tokens</label>
                <input
                  type="number"
                  value={config.maxTokens}
                  onChange={(e) => saveConfig({ ...config, maxTokens: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Context Window</label>
                <input
                  type="number"
                  value={config.contextSize}
                  onChange={(e) => saveConfig({ ...config, contextSize: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            {config.primaryProvider === 'groq' && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-2">
                <div className="font-medium">Groq Cloud Provider Selected</div>
                <p>
                  Uses server-side <code className="bg-blue-100 px-1 rounded">GROQ_API_KEY</code> (never exposed to the browser).
                  {config.localOnlyMode
                    ? ' Local-Only Privacy Mode is currently blocking Groq.'
                    : ' Groq Cloud inference is active.'}
                </p>
                {config.localOnlyMode && (
                  <button
                    type="button"
                    onClick={() => saveConfig({ ...config, localOnlyMode: false })}
                    className="px-3 py-1 rounded-lg bg-[#0052FF] text-white font-semibold hover:bg-blue-700"
                  >
                    Enable Groq Cloud (Disable Local-Only Mode)
                  </button>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => saveConfig({ ...config, defaultModel: m })}
                      className={`px-2 py-1 rounded-lg border text-[11px] ${
                        config.defaultModel === m
                          ? 'bg-[#0052FF] text-white border-[#0052FF]'
                          : 'bg-white text-blue-800 border-blue-200 hover:bg-blue-100'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!config.localOnlyMode && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                <div className="font-medium">External Cloud Inference Enabled</div>
                <p>Data will only be sent to your explicitly selected external provider. Never silently switched from local.</p>
                <input
                  type="text"
                  placeholder="OpenAI-compatible Base URL (optional)"
                  value={config.openaiBaseUrl || ''}
                  onChange={(e) => saveConfig({ ...config, openaiBaseUrl: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-amber-200 bg-white"
                />
              </div>
            )}
          </div>

          {/* Ollama Local Runtime Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Ollama Local AI Runtime</h2>
              <button
                type="button"
                onClick={loadProviders}
                className="inline-flex items-center gap-1 text-xs text-[#0052FF] hover:underline"
              >
                <RefreshCw size={12} /> Refresh Diagnostics
              </button>
            </div>

            {providerMsg && (
              <div className="p-2.5 rounded-xl bg-blue-50 text-[#0052FF] text-xs">{providerMsg}</div>
            )}

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
              <span>
                Status:{' '}
                <strong className={ollamaStatus?.running ? 'text-emerald-600' : 'text-amber-600'}>
                  {ollamaStatus?.running ? `Running (${ollamaStatus.version})` : 'Not Detected / Offline'}
                </strong>
              </span>
              {ollamaStatus?.latencyMs !== undefined && (
                <span className="text-slate-400">{ollamaStatus.latencyMs}ms</span>
              )}
            </div>
            {ollamaStatus?.error && <p className="text-xs text-slate-500">{ollamaStatus.error}</p>}

            <div className="flex gap-2">
              <input
                type="text"
                value={pullModelName}
                onChange={(e) => setPullModelName(e.target.value)}
                placeholder="Model name e.g. qwen2.5:7b"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                type="button"
                disabled={pulling}
                onClick={handlePullOllama}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0052FF] text-white text-xs font-medium disabled:opacity-50"
              >
                <Download size={13} /> {pulling ? 'Pulling...' : 'Pull Model'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-600">Installed Ollama Models</div>
              {(ollamaStatus?.models || []).length === 0 ? (
                <p className="text-xs text-slate-400">No local Ollama models detected yet.</p>
              ) : (
                ollamaStatus.models.map((m: any) => (
                  <div key={m.name} className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 text-xs">
                    <div>
                      <span className="font-medium">{m.name}</span>
                      <span className="text-slate-400 ml-2">{m.sizeGb} GB</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => saveConfig({ ...config, primaryProvider: 'ollama', defaultModel: m.name })}
                        className="text-[#0052FF] hover:underline"
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOllama(m.name)}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-600">Hardware-Recommended Models</div>
              {recommendations.map((rec) => (
                <div key={rec.model} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50">
                  <div>
                    <span className="font-medium">{rec.displayName}</span>
                    <span className="text-slate-400 ml-2">{rec.minRamGb}GB RAM · {rec.approxDiskGb}GB</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPullModelName(rec.model)}
                    className="text-[#0052FF] hover:underline"
                  >
                    Select
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Hugging Face Integration Card */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Hugging Face Integration</h2>
                <p className="text-xs text-slate-500">
                  Discover compatible open-weight GGUF models for free local execution, or connect Inference Providers (metered/rate-limited).
                </p>
              </div>
              {hfAccount?.valid && (
                <button
                  type="button"
                  onClick={() => {
                    saveConfig({ ...config, hfToken: '' });
                    setHfAccount(null);
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Disconnect Account
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                value={config.hfToken || ''}
                onChange={(e) => saveConfig({ ...config, hfToken: e.target.value })}
                placeholder="Hugging Face Access Token (hf_...)"
                className="flex-1 min-w-[240px] px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={handleValidateHf}
                className="px-4 py-2 rounded-xl bg-[#0052FF] text-white text-xs font-medium"
              >
                Validate Token
              </button>
            </div>

            {hfAccount && (
              <div className={`p-3 rounded-xl text-xs ${hfAccount.valid ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-800'}`}>
                {hfAccount.valid
                  ? `Connected as @${hfAccount.username} (${hfAccount.plan}). ${hfAccount.billingNote}`
                  : `Validation failed: ${hfAccount.error}`}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={hfSearchQuery}
                onChange={(e) => setHfSearchQuery(e.target.value)}
                placeholder="Search Hugging Face GGUF models..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={handleSearchHf}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium hover:border-[#0052FF]"
              >
                Search Models
              </button>
            </div>

            {hfModels.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {hfModels.map((m) => (
                  <div key={m.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{m.id}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">{m.license}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">{m.hostedInferenceNotice}</p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-slate-400">
                        {m.downloads.toLocaleString()} downloads · {m.supportsToolCallingHeuristic ? 'Tool-calling ready' : 'General'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleInspectHf(m.id)}
                        className="text-[#0052FF] font-medium hover:underline"
                      >
                        Inspect GGUF Files
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {hfInspectResult && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="font-semibold">
                  {hfInspectResult.repoId} · License: {hfInspectResult.license}
                </div>
                <div className="space-y-1">
                  {(hfInspectResult.ggufFiles || []).slice(0, 6).map((f: any) => (
                    <div key={f.filename} className="flex flex-wrap items-center justify-between gap-2 bg-white p-2 rounded-lg border border-slate-200">
                      <span>
                        <strong>{f.filename}</strong> ({f.quantization} · {f.sizeGb} GB · Est. {f.estimatedRamGb} GB RAM)
                      </span>
                      <a
                        href={f.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#0052FF] hover:underline inline-flex items-center gap-1"
                      >
                        Download GGUF <ArrowUpRight size={11} />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: AUTOMATIONS & AUDIT TRAIL */}
      {activeTab === 'automations' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-semibold">Controlled Automations</h2>
            <p className="text-xs text-slate-500">
              Automations execute verified read-only operational checks. Autonomous destructive production changes are prohibited.
            </p>

            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <input
                type="text"
                value={newAutoName}
                onChange={(e) => setNewAutoName(e.target.value)}
                placeholder="Automation name..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
              />
              <input
                type="text"
                value={newAutoDesc}
                onChange={(e) => setNewAutoDesc(e.target.value)}
                placeholder="Description..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
              />
              <div className="flex gap-2">
                <select
                  value={newAutoTool}
                  onChange={(e) => setNewAutoTool(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="get_platform_overview">get_platform_overview</option>
                  <option value="get_user_statistics">get_user_statistics</option>
                  <option value="get_security_events">get_security_events</option>
                  <option value="get_support_tickets">get_support_tickets</option>
                  <option value="get_system_health">get_system_health</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    if (!newAutoName.trim() || !newAutoDesc.trim()) return;
                    await apiFetch('/api/admin/intelligence/automations', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'create',
                        name: newAutoName,
                        description: newAutoDesc,
                        actionTool: newAutoTool,
                      }),
                    });
                    setNewAutoName('');
                    setNewAutoDesc('');
                    loadAutomationsAndAudit();
                  }}
                  className="px-4 py-2 rounded-lg bg-[#0052FF] text-white font-medium"
                >
                  Add Rule
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {automations.map((rule) => (
                <div key={rule.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{rule.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/admin/intelligence/automations', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ action: 'run', ruleId: rule.id }),
                        });
                        loadAutomationsAndAudit();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-[#0052FF] font-medium hover:bg-blue-100"
                    >
                      <Play size={11} /> Run Now
                    </button>
                  </div>
                  <p className="text-slate-500">{rule.description}</p>
                  {rule.runs?.[0] && (
                    <div className="p-2 rounded bg-slate-50 text-[11px] text-slate-600">
                      Last Run ({rule.runs[0].status}): {rule.runs[0].summary}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield size={16} className="text-[#0052FF]" />
              <h2 className="text-base font-semibold">Immutable AI Tool Audit Trail</h2>
            </div>
            <div className="space-y-2 max-h-[540px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{log.toolName}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      L{log.approvalLevel} · {log.approvalStatus}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Actor: {log.actorEmail} ({log.actorRole}) · {log.source}
                  </div>
                </div>
              ))}
              {auditLogs.length === 0 && <p className="text-xs text-slate-400">No tool audit records yet.</p>}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: KNOWLEDGE BASE (RAG) */}
      {activeTab === 'knowledge' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-semibold">Add Verified Knowledge</h2>
            <select
              value={kbCategory}
              onChange={(e) => setKbCategory(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="PLATFORM_DOCS">Platform Docs</option>
              <option value="BUSINESS_RULES">Business Rules</option>
              <option value="ADMIN_PREFERENCE">Admin Preference</option>
              <option value="OPERATIONAL_NOTE">Operational Note</option>
            </select>
            <input
              type="text"
              value={kbTitle}
              onChange={(e) => setKbTitle(e.target.value)}
              placeholder="Document title..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <textarea
              rows={5}
              value={kbContent}
              onChange={(e) => setKbContent(e.target.value)}
              placeholder="Verified business rule or operational documentation..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                if (!kbTitle.trim() || !kbContent.trim()) return;
                await apiFetch('/api/admin/intelligence/knowledge', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ category: kbCategory, title: kbTitle, content: kbContent }),
                });
                setKbTitle('');
                setKbContent('');
                loadKnowledge();
              }}
              className="w-full py-2.5 rounded-xl bg-[#0052FF] text-white text-xs font-medium"
            >
              Save to Knowledge Base
            </button>
          </div>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-semibold">Indexed Platform Knowledge ({knowledgeDocs.length})</h2>
            <div className="space-y-2.5">
              {knowledgeDocs.map((doc) => (
                <div key={doc.id} className="p-4 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{doc.title}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-[#0052FF] font-medium">
                      {doc.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{doc.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
