import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Sparkles,
  Users,
  Smartphone,
  Gamepad2,
  BarChart3,
  Shield,
  Headphones,
  Workflow,
  Cpu,
  Plug,
  Settings,
  Send,
  Lock,
  CheckCircle2,
  XCircle,
  Download,
  Trash2,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import OnboardingModal, { HARDWARE_MODEL_CATALOG } from './components/OnboardingModal';

type NavKey =
  | 'overview'
  | 'assistant'
  | 'users'
  | 'nfc'
  | 'games'
  | 'analytics'
  | 'security'
  | 'support'
  | 'automations'
  | 'models'
  | 'integrations'
  | 'settings';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ size?: number }> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'assistant', label: 'AI Assistant', icon: Sparkles },
  { key: 'users', label: 'Users', icon: Users },
  { key: 'nfc', label: 'NFC Management', icon: Smartphone },
  { key: 'games', label: 'Tapfolio Games', icon: Gamepad2 },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'security', label: 'Security', icon: Shield },
  { key: 'support', label: 'Support', icon: Headphones },
  { key: 'automations', label: 'Automations', icon: Workflow },
  { key: 'models', label: 'AI Models', icon: Cpu },
  { key: 'integrations', label: 'Integrations', icon: Plug },
  { key: 'settings', label: 'Settings', icon: Settings },
];

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
  pendingApproval?: any;
  executionOutcome?: string;
}

export default function App() {
  const [nav, setNav] = useState<NavKey>('assistant');
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Server & Admin Auth State (JWT stored strictly in OS Keychain when in Tauri)
  const [serverUrl, setServerUrl] = useState('https://www.tapfolio.me');
  const [authToken, setAuthToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'disconnected' | 'connected'>('disconnected');
  const [adminIdentity, setAdminIdentity] = useState<{
    email: string;
    role: string;
    permissions: Record<string, boolean>;
    lastVerifiedAt: string;
  } | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [keychainError, setKeychainError] = useState<string | null>(null);

  // AI Provider & Model State
  const [localOnlyMode, setLocalOnlyMode] = useState(true);
  const [primaryProvider, setPrimaryProvider] = useState<'ollama' | 'local-gguf' | 'huggingface' | 'openai-compatible'>('ollama');
  const [defaultModel, setDefaultModel] = useState('qwen2.5:3b');
  const [ollamaEndpoint, setOllamaEndpoint] = useState('http://127.0.0.1:11434');
  const [hfToken, setHfToken] = useState('');
  const [systemInfo, setSystemInfo] = useState<any>(null);
  const [ollamaRunning, setOllamaRunning] = useState(false);
  const [ollamaVersion, setOllamaVersion] = useState<string>('');
  const [ollamaModels, setOllamaModels] = useState<any[]>([]);
  const [pullState, setPullState] = useState<{
    active: boolean;
    model: string;
    status: string;
    percent: number;
    error: string | null;
  }>({ active: false, model: '', status: '', percent: 0, error: null });
  const [confirmDeleteModel, setConfirmDeleteModel] = useState<string | null>(null);

  // Chat Workspace
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [loading, setLoading] = useState(false);

  const isTauri = typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__);

  const nativeFetchJson = async (
    url: string,
    options: { method?: string; headers?: Record<string, string>; body?: string } = {}
  ): Promise<{ ok: boolean; status: number; data: any; tokenHeader?: string | null }> => {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{ status: number; body: string; token_header?: string | null }>(
        'tapfolio_http_request',
        {
          url,
          method: options.method || 'GET',
          headers: options.headers || {},
          body: options.body ?? null,
        }
      );
      let data: any = {};
      try {
        data = JSON.parse(res.body || '{}');
      } catch {
        data = { raw: res.body };
      }
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        data,
        tokenHeader: res.token_header,
      };
    }

    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      data,
      tokenHeader: res.headers.get('x-pertap-token'),
    };
  };

  const apiFetch = async (
    path: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
    explicitToken?: string
  ) => {
    const base = serverUrl.trim().replace(/\/+$/, '');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    };
    const tok = explicitToken ?? authToken;
    if (tok) headers.Authorization = `Bearer ${tok}`;
    return nativeFetchJson(`${base}${path}`, { ...init, headers });
  };

  const refreshOllama = async () => {
    try {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        const res = await invoke<any>('detect_ollama_runtime', { endpoint: ollamaEndpoint });
        const models = Array.isArray(res?.models) ? res.models : [];
        setOllamaRunning(true);
        setOllamaVersion(res?.version || 'detected');
        setOllamaModels(models);
        if (models.length > 0 && !models.some((m: any) => m.name === defaultModel)) {
          setDefaultModel(models[0].name);
        }
      } else {
        const res = await nativeFetchJson(`${ollamaEndpoint.replace(/\/+$/, '')}/api/tags`);
        if (res.ok) {
          const models = Array.isArray(res.data?.models) ? res.data.models : [];
          setOllamaRunning(true);
          setOllamaModels(models);
        } else {
          setOllamaRunning(false);
        }
      }
    } catch {
      setOllamaRunning(false);
      setOllamaModels([]);
    }
  };

  const verifyAdminSession = async (tok: string) => {
    try {
      const res = await apiFetch(
        `/api/admin/intelligence/status?endpoint=${encodeURIComponent(ollamaEndpoint)}`,
        { method: 'GET' },
        tok
      );
      if (res.ok && res.data?.connected) {
        setConnectionStatus('connected');
        setConnectionError(null);
        setAdminIdentity({
          email: res.data.admin?.email || '',
          role: res.data.admin?.role || 'ADMIN',
          permissions: res.data.admin?.permissions || {},
          lastVerifiedAt: res.data.serverTime || new Date().toISOString(),
        });
        return { ok: true };
      }
      setConnectionStatus('disconnected');
      setAdminIdentity(null);
      setConnectionError(res.data?.error || `Session invalid (HTTP ${res.status})`);
      return { ok: false, error: res.data?.error || `HTTP ${res.status}` };
    } catch (err: any) {
      setConnectionStatus('disconnected');
      setConnectionError(err?.message || 'Unable to reach Tapfolio server.');
      return { ok: false, error: err?.message || 'Network error' };
    }
  };

  useEffect(() => {
    try {
      const onboardingDone = localStorage.getItem('ti_onboarding_done');
      if (!onboardingDone) setShowOnboarding(true);
      const savedUrl = localStorage.getItem('ti_server_url');
      if (savedUrl) setServerUrl(savedUrl);
      const savedHistory = localStorage.getItem('ti_local_messages');
      if (savedHistory) setMessages(JSON.parse(savedHistory));
    } catch {}

    refreshOllama();

    if (isTauri) {
      let unlisten: (() => void) | undefined;
      import('@tauri-apps/api/event')
        .then(({ listen }) =>
          listen<any>('ollama-pull-progress', (ev) => {
            setPullState((prev) => ({
              ...prev,
              status: ev.payload.status,
              percent: ev.payload.percent || 0,
            }));
          })
        )
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});

      import('@tauri-apps/api/core')
        .then(async ({ invoke }) => {
          const sysInfo = await invoke('check_local_system_resources').catch(() => null);
          if (sysInfo) setSystemInfo(sysInfo);

          try {
            const savedJwt = await invoke<string | null>('get_secure_credential', { key: 'tapfolio_jwt' });
            if (savedJwt) {
              setAuthToken(savedJwt);
              await verifyAdminSession(savedJwt);
            }
          } catch (kcErr: any) {
            setKeychainError(String(kcErr));
          }
        })
        .catch(() => {});

      return () => {
        if (unlisten) unlisten();
      };
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('ti_local_messages', JSON.stringify(messages.slice(-40)));
    } catch {}
  }, [messages]);

  const handleLoginWithCredentials = async (loginEmail: string, loginPass: string) => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPass }),
      });
      const token = res.data?.token || res.tokenHeader || '';
      if (res.ok && token) {
        if (isTauri) {
          const { invoke } = await import('@tauri-apps/api/core');
          // Strictly fail-closed if Keychain fails — never downgrade to localStorage/sessionStorage
          await invoke('store_secure_credential', { key: 'tapfolio_jwt', value: token });
          setKeychainError(null);
        }
        setAuthToken(token);
        localStorage.setItem('ti_server_url', serverUrl);
        return await verifyAdminSession(token);
      }
      return { ok: false, error: res.data?.error || 'Invalid credentials.' };
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  };

  const handlePullModel = async (model: string) => {
    const rec = HARDWARE_MODEL_CATALOG.find((r) => r.model === model);
    const availDisk = systemInfo?.available_disk_gb ?? 32;
    if (rec && availDisk < rec.diskGb + 1) {
      setPullState({
        active: false,
        model,
        status: 'error',
        percent: 0,
        error: `Insufficient disk space: ${rec.diskGb} GB required, ${availDisk} GB free.`,
      });
      return;
    }

    setPullState({ active: true, model, status: 'starting', percent: 0, error: null });
    try {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('ollama_pull_model', { model, endpoint: ollamaEndpoint });
      } else {
        await nativeFetchJson(`${ollamaEndpoint.replace(/\/+$/, '')}/api/pull`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: model, stream: false }),
        });
      }
      setPullState({ active: false, model, status: 'completed', percent: 100, error: null });
      setDefaultModel(model);
      await refreshOllama();
    } catch (err: any) {
      setPullState({
        active: false,
        model,
        status: 'failed',
        percent: 0,
        error: String(err?.message || err),
      });
    }
  };

  const handleCancelPull = async () => {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('cancel_ollama_pull').catch(() => {});
    }
    setPullState((p) => ({ ...p, active: false, error: 'Download cancelled.' }));
  };

  const handleDeleteModel = async (model: string) => {
    try {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('ollama_delete_model', { model, endpoint: ollamaEndpoint });
      }
      setConfirmDeleteModel(null);
      await refreshOllama();
    } catch (err: any) {
      alert(`Failed to delete ${model}: ${err}`);
    }
  };

  const testLocalInference = async (model: string) => {
    try {
      const res = await nativeFetchJson(`${ollamaEndpoint.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          messages: [{ role: 'user', content: 'Reply with READY' }],
        }),
      });
      if (res.ok) {
        return { ok: true, text: `Model responded: "${res.data?.message?.content?.trim() || 'OK'}"` };
      }
      return { ok: false, text: `Ollama error (HTTP ${res.status})` };
    } catch (err: any) {
      return { ok: false, text: `Failed to reach Ollama: ${err?.message || err}` };
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? prompt).trim();
    if (!text || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text }]);
    if (!textOverride) setPrompt('');
    setLoading(true);

    try {
      if (connectionStatus === 'disconnected' && localOnlyMode && primaryProvider === 'ollama') {
        const olRes = await nativeFetchJson(`${ollamaEndpoint.replace(/\/+$/, '')}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: defaultModel,
            stream: false,
            messages: [{ role: 'user', content: text }],
          }),
        });
        if (olRes.ok) {
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              text: `${olRes.data?.message?.content || ''}\n\n[Local Ollama (${defaultModel}) — Connect Tapfolio Admin in Settings for live database queries.]`,
            },
          ]);
          return;
        }
      }

      const res = await apiFetch('/api/admin/intelligence/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          source: 'DESKTOP_TAURI',
          config: {
            primaryProvider,
            defaultModel,
            localOnlyMode,
            ollamaEndpoint,
            hfToken: hfToken || undefined,
          },
        }),
      });
      if (res.status === 401 || res.status === 403) {
        setConnectionStatus('disconnected');
        setConnectionError(res.data?.error || 'Administrator session expired.');
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.data?.reply || res.data?.error || `Server returned HTTP ${res.status}`,
          pendingApproval: res.data?.pendingApproval,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Error: ${err?.message || err}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleApproval = async (auditId: string, decision: 'APPROVE' | 'REJECT') => {
    const res = await apiFetch('/api/admin/intelligence/tools/execute', {
      method: 'POST',
      body: JSON.stringify({ auditId, decision }),
    });
    setMessages((prev) =>
      prev.map((m) =>
        m.pendingApproval?.auditId === auditId
          ? {
              ...m,
              pendingApproval: null,
              executionOutcome:
                decision === 'APPROVE'
                  ? `Approved & Executed: ${res.data?.summary || 'Success'}`
                  : 'Rejected by administrator.',
            }
          : m
      )
    );
  };

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#F8FAFC', color: '#0F172A' }}>
      {showOnboarding && (
        <OnboardingModal
          systemInfo={systemInfo}
          ollamaModels={ollamaModels}
          ollamaRunning={ollamaRunning}
          ollamaEndpoint={ollamaEndpoint}
          selectedModel={defaultModel}
          onSelectModel={setDefaultModel}
          onRefreshOllama={refreshOllama}
          onPullModel={handlePullModel}
          onCancelPull={handleCancelPull}
          pullState={pullState}
          onTestInference={testLocalInference}
          serverUrl={serverUrl}
          onChangeServerUrl={setServerUrl}
          onAdminLogin={handleLoginWithCredentials}
          adminConnected={connectionStatus === 'connected'}
          adminEmail={adminIdentity?.email}
          onComplete={() => {
            localStorage.setItem('ti_onboarding_done', '1');
            setShowOnboarding(false);
          }}
        />
      )}

      {/* Sidebar */}
      <aside
        style={{
          width: 240,
          background: '#FFFFFF',
          borderRight: '1px solid #E2E8F0',
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 8px 16px' }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: '#0052FF',
              color: '#FFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Sparkles size={16} />
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Tapfolio Intelligence</div>
            <div style={{ fontSize: 11, color: '#64748B' }}>Desktop Beta v1.0</div>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = nav === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setNav(item.key)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  background: active ? '#EFF6FF' : 'transparent',
                  color: active ? '#0052FF' : '#334155',
                  textAlign: 'left',
                }}
              >
                <Icon size={15} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          style={{
            padding: 10,
            borderRadius: 10,
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            fontSize: 11,
            color: '#475569',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <Lock size={12} color={localOnlyMode ? '#059669' : '#D97706'} />
            {localOnlyMode ? 'Local-Only Privacy' : 'Cloud Inference'}
          </div>
          <div>Ollama: {ollamaRunning ? `Online (${ollamaVersion})` : 'Offline'}</div>
          <div>Admin: {connectionStatus === 'connected' ? adminIdentity?.email : 'Disconnected'}</div>
        </div>
      </aside>

      {/* Main Content */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <header
          style={{
            background: '#FFFFFF',
            borderBottom: '1px solid #E2E8F0',
            padding: '14px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 600 }}>
            {NAV_ITEMS.find((i) => i.key === nav)?.label}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, color: '#64748B' }}>
            <span>
              {primaryProvider} · {defaultModel}
              {systemInfo ? ` · ${systemInfo.total_ram_gb} GB RAM · ${systemInfo.available_disk_gb} GB free` : ''}
            </span>
            <button
              onClick={() => setShowOnboarding(true)}
              style={{
                padding: '5px 10px',
                borderRadius: 8,
                border: '1px solid #E2E8F0',
                background: '#FFF',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Setup Wizard
            </button>
          </div>
        </header>

        <div style={{ flex: 1, padding: 24, overflowY: 'auto' }}>
          {keychainError && (
            <div
              style={{
                marginBottom: 14,
                padding: 12,
                borderRadius: 12,
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#991B1B',
                fontSize: 12,
              }}
            >
              macOS Keychain Error: {keychainError} (Credentials are not stored insecurely.)
            </div>
          )}

          {nav === 'assistant' && (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', maxWidth: 900, margin: '0 auto' }}>
              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 16 }}>
                {messages.length === 0 && (
                  <div style={{ padding: 24, background: '#FFF', border: '1px solid #E2E8F0', borderRadius: 16 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Tapfolio Intelligence Workspace</div>
                    <p style={{ fontSize: 13, color: '#64748B', margin: 0 }}>
                      {connectionStatus === 'connected'
                        ? `Connected as ${adminIdentity?.email} (${adminIdentity?.role}). Ask about users, NFC cards, security events, or analytics.`
                        : 'Running in Local-Only mode. Connect your Tapfolio Admin account in Settings for live database queries.'}
                    </p>
                  </div>
                )}

                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                      maxWidth: '82%',
                      padding: '12px 16px',
                      borderRadius: 14,
                      background: m.role === 'user' ? '#0052FF' : '#FFFFFF',
                      color: m.role === 'user' ? '#FFFFFF' : '#0F172A',
                      border: m.role === 'user' ? 'none' : '1px solid #E2E8F0',
                      fontSize: 13,
                      lineHeight: 1.5,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {m.text}

                    {m.pendingApproval && (
                      <div
                        style={{
                          marginTop: 12,
                          padding: 12,
                          borderRadius: 10,
                          background: '#FFFBEB',
                          border: '1px solid #FDE68A',
                          fontSize: 12,
                          color: '#78350F',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                          <AlertTriangle size={14} /> Approval Required · {m.pendingApproval.toolName}
                        </div>
                        <div style={{ marginTop: 6 }}>
                          <strong>Action:</strong> Mutating (Level {m.pendingApproval.approvalLevel}) ·{' '}
                          <strong>Module:</strong> {m.pendingApproval.requiredModule}
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <strong>Details:</strong> {m.pendingApproval.previewSummary}
                        </div>
                        <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                          <button
                            onClick={() => handleApproval(m.pendingApproval.auditId, 'APPROVE')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 12px',
                              borderRadius: 8,
                              border: 'none',
                              background: '#0052FF',
                              color: '#FFF',
                              fontSize: 12,
                              cursor: 'pointer',
                            }}
                          >
                            <CheckCircle2 size={13} /> Approve & Execute
                          </button>
                          <button
                            onClick={() => handleApproval(m.pendingApproval.auditId, 'REJECT')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 12px',
                              borderRadius: 8,
                              border: '1px solid #CBD5E1',
                              background: '#FFF',
                              color: '#334155',
                              fontSize: 12,
                              cursor: 'pointer',
                            }}
                          >
                            <XCircle size={13} /> Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {m.executionOutcome && (
                      <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: '#059669' }}>
                        {m.executionOutcome}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                style={{ display: 'flex', gap: 10, paddingTop: 12, borderTop: '1px solid #E2E8F0' }}
              >
                <input
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask Tapfolio Intelligence..."
                  style={{
                    flex: 1,
                    padding: '12px 16px',
                    borderRadius: 12,
                    border: '1px solid #CBD5E1',
                    fontSize: 13,
                  }}
                />
                <button
                  type="submit"
                  disabled={loading || !prompt.trim()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '0 18px',
                    borderRadius: 12,
                    border: 'none',
                    background: '#0052FF',
                    color: '#FFF',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <Send size={14} /> Send
                </button>
              </form>
            </div>
          )}

          {nav === 'models' && (
            <div style={{ maxWidth: 820, display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ background: '#FFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
                    Local Ollama Models ({ollamaRunning ? `Online ${ollamaVersion}` : 'Offline'})
                  </h2>
                  <button
                    onClick={refreshOllama}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: '1px solid #CBD5E1',
                      background: '#FFF',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <RefreshCw size={12} /> Refresh
                  </button>
                </div>

                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {ollamaModels.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#64748B' }}>No installed Ollama models detected.</div>
                  ) : (
                    ollamaModels.map((m: any) => (
                      <div
                        key={m.name}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: 12,
                          borderRadius: 10,
                          border: '1px solid #E2E8F0',
                          fontSize: 12,
                        }}
                      >
                        <div>
                          <strong>{m.name}</strong> · {((m.size || 0) / 1024 ** 3).toFixed(2)} GB
                          {m.details?.quantization_level ? ` · ${m.details.quantization_level}` : ''}
                        </div>
                        <div style={{ display: 'flex', gap: 10 }}>
                          <button
                            onClick={() => setDefaultModel(m.name)}
                            style={{
                              border: 'none',
                              background: defaultModel === m.name ? '#059669' : '#0052FF',
                              color: '#FFF',
                              padding: '5px 10px',
                              borderRadius: 6,
                              cursor: 'pointer',
                            }}
                          >
                            {defaultModel === m.name ? 'Active' : 'Select'}
                          </button>
                          {confirmDeleteModel === m.name ? (
                            <button
                              onClick={() => handleDeleteModel(m.name)}
                              style={{
                                border: 'none',
                                background: '#DC2626',
                                color: '#FFF',
                                padding: '5px 10px',
                                borderRadius: 6,
                                cursor: 'pointer',
                              }}
                            >
                              Confirm Delete
                            </button>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteModel(m.name)}
                              style={{
                                border: '1px solid #FECACA',
                                background: '#FFF',
                                color: '#DC2626',
                                padding: '5px 8px',
                                borderRadius: 6,
                                cursor: 'pointer',
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div style={{ background: '#FFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: 20 }}>
                <h3 style={{ fontSize: 14, fontWeight: 600, marginTop: 0 }}>Hardware-Recommended Catalog</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                  {HARDWARE_MODEL_CATALOG.map((rec) => (
                    <div
                      key={rec.model}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: 10,
                        borderRadius: 10,
                        background: '#F8FAFC',
                      }}
                    >
                      <div>
                        <strong>{rec.label}</strong> ({rec.diskGb} GB · {rec.minRamGb} GB+ RAM · Tools: {rec.toolCalling})
                      </div>
                      <button
                        disabled={pullState.active}
                        onClick={() => handlePullModel(rec.model)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: '1px solid #CBD5E1',
                          background: '#FFF',
                          color: '#0052FF',
                          cursor: 'pointer',
                        }}
                      >
                        <Download size={12} /> Pull
                      </button>
                    </div>
                  ))}
                </div>
                {pullState.active && (
                  <div style={{ marginTop: 12, fontSize: 12 }}>
                    Downloading {pullState.model}: {pullState.percent.toFixed(0)}% ({pullState.status}){' '}
                    <button onClick={handleCancelPull} style={{ color: '#DC2626', marginLeft: 8 }}>
                      Cancel
                    </button>
                  </div>
                )}
                {pullState.error && <div style={{ marginTop: 8, color: '#DC2626', fontSize: 12 }}>{pullState.error}</div>}
              </div>
            </div>
          )}

          {(nav === 'settings' || nav === 'integrations') && (
            <div style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Connection & Permissions Card */}
              <div style={{ background: '#FFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: 24 }}>
                <h2 style={{ fontSize: 16, fontWeight: 600, marginTop: 0 }}>Tapfolio Admin Connection & Permissions</h2>
                {connectionStatus === 'connected' && adminIdentity ? (
                  <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ color: '#059669', fontWeight: 600 }}>
                      Connected as {adminIdentity.email} ({adminIdentity.role})
                    </div>
                    <div style={{ color: '#64748B' }}>Last Verified: {adminIdentity.lastVerifiedAt}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                      {Object.entries(adminIdentity.permissions || {})
                        .filter(([, v]) => Boolean(v))
                        .map(([mod]) => (
                          <span
                            key={mod}
                            style={{
                              padding: '3px 8px',
                              borderRadius: 6,
                              background: '#EFF6FF',
                              color: '#0052FF',
                              fontSize: 11,
                              fontWeight: 500,
                            }}
                          >
                            {mod}
                          </span>
                        ))}
                    </div>
                    <button
                      onClick={async () => {
                        await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
                        setAuthToken('');
                        setConnectionStatus('disconnected');
                        setAdminIdentity(null);
                        if (isTauri) {
                          const { invoke } = await import('@tauri-apps/api/core');
                          await invoke('delete_secure_credential', { key: 'tapfolio_jwt' }).catch(() => {});
                        }
                      }}
                      style={{
                        alignSelf: 'flex-start',
                        marginTop: 8,
                        padding: '8px 14px',
                        borderRadius: 8,
                        border: '1px solid #CBD5E1',
                        background: '#FFF',
                        cursor: 'pointer',
                      }}
                    >
                      Disconnect & Revoke Keychain Session
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await handleLoginWithCredentials(email, password);
                      if (!res.ok) alert(res.error || 'Login failed');
                      else setPassword('');
                    }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}
                  >
                    {connectionError && <div style={{ color: '#DC2626' }}>{connectionError}</div>}
                    <input
                      value={serverUrl}
                      onChange={(e) => setServerUrl(e.target.value)}
                      placeholder="Tapfolio URL"
                      style={{ padding: 10, borderRadius: 8, border: '1px solid #CBD5E1' }}
                    />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Admin email"
                      style={{ padding: 10, borderRadius: 8, border: '1px solid #CBD5E1' }}
                    />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      style={{ padding: 10, borderRadius: 8, border: '1px solid #CBD5E1' }}
                    />
                    <button
                      type="submit"
                      style={{
                        alignSelf: 'flex-start',
                        padding: '10px 16px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#0052FF',
                        color: '#FFF',
                        fontWeight: 500,
                        cursor: 'pointer',
                      }}
                    >
                      Connect & Store in macOS Keychain
                    </button>
                  </form>
                )}
              </div>

              {/* Privacy & Transparency Dashboard */}
              <div style={{ background: '#FFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: 24, fontSize: 12 }}>
                <h2 style={{ fontSize: 16, fontWeight: 600, marginTop: 0 }}>Privacy & Transparency</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, color: '#334155' }}>
                  <div>
                    <strong>Active Provider:</strong> {primaryProvider} ({defaultModel})
                  </div>
                  <div>
                    <strong>Execution Mode:</strong>{' '}
                    {localOnlyMode ? 'Local-Only (Requests never sent to external AI clouds)' : 'External Cloud Enabled'}
                  </div>
                  <div>
                    <strong>Local Conversation History:</strong> {messages.length} message(s) stored locally
                  </div>
                  <label style={{ marginTop: 6 }}>
                    <input
                      type="checkbox"
                      checked={localOnlyMode}
                      onChange={(e) => setLocalOnlyMode(e.target.checked)}
                    />{' '}
                    Enforce Local-Only Privacy Mode
                  </label>
                  <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                    <button
                      onClick={() => {
                        setMessages([]);
                        localStorage.removeItem('ti_local_messages');
                      }}
                      style={{
                        padding: '8px 14px',
                        borderRadius: 8,
                        border: '1px solid #FECACA',
                        background: '#FFF',
                        color: '#DC2626',
                        cursor: 'pointer',
                      }}
                    >
                      Clear Local Conversation History
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {nav !== 'assistant' && nav !== 'models' && nav !== 'settings' && nav !== 'integrations' && (
            <div style={{ maxWidth: 820, background: '#FFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: 24 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginTop: 0 }}>
                {NAV_ITEMS.find((i) => i.key === nav)?.label}
              </h2>
              <p style={{ fontSize: 13, color: '#64748B' }}>
                Query verified live Tapfolio telemetry for this module via the AI Assistant:
              </p>
              <button
                onClick={() => {
                  setNav('assistant');
                  sendMessage(`Show me the latest ${nav} summary and metrics from Tapfolio.`);
                }}
                style={{
                  padding: '10px 16px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#0052FF',
                  color: '#FFF',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Query {NAV_ITEMS.find((i) => i.key === nav)?.label}
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
