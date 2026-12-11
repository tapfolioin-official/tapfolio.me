import React, { useState } from 'react';
import { CheckCircle2, Cpu, Download, Lock, RefreshCw, Shield, Sparkles, XCircle } from 'lucide-react';

export interface HardwareModelRec {
  model: string;
  label: string;
  minRamGb: number;
  diskGb: number;
  toolCalling: string;
  note: string;
}

export const HARDWARE_MODEL_CATALOG: HardwareModelRec[] = [
  {
    model: 'qwen2.5:3b',
    label: 'Qwen 2.5 3B (Instruct)',
    minRamGb: 4,
    diskGb: 2.0,
    toolCalling: 'Supported (Recommended for 8–16 GB)',
    note: 'Fast local tool-calling & summaries.',
  },
  {
    model: 'qwen2.5:7b',
    label: 'Qwen 2.5 7B (Instruct)',
    minRamGb: 8,
    diskGb: 4.7,
    toolCalling: 'Strong (Recommended for 16 GB+)',
    note: 'Higher reasoning accuracy for multi-step admin queries.',
  },
  {
    model: 'llama3.1:8b',
    label: 'Llama 3.1 8B (Instruct)',
    minRamGb: 8,
    diskGb: 4.9,
    toolCalling: 'Supported',
    note: 'Balanced general reasoning & incident triage.',
  },
  {
    model: 'qwen2.5:14b',
    label: 'Qwen 2.5 14B (Instruct)',
    minRamGb: 16,
    diskGb: 9.0,
    toolCalling: 'Strong (Requires 24+ GB RAM)',
    note: 'Heavyweight workstation model.',
  },
];

interface OnboardingModalProps {
  systemInfo: any;
  ollamaModels: any[];
  ollamaRunning: boolean;
  ollamaEndpoint: string;
  selectedModel: string;
  onSelectModel: (model: string) => void;
  onRefreshOllama: () => Promise<void>;
  onPullModel: (model: string) => Promise<void>;
  onCancelPull: () => void;
  pullState: { active: boolean; model: string; status: string; percent: number; error: string | null };
  onTestInference: (model: string) => Promise<{ ok: boolean; text: string }>;
  serverUrl: string;
  onChangeServerUrl: (url: string) => void;
  onAdminLogin: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  adminConnected: boolean;
  adminEmail?: string;
  onComplete: () => void;
}

export default function OnboardingModal(props: OnboardingModalProps) {
  const [step, setStep] = useState(1);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const ramGb = props.systemInfo?.total_ram_gb ?? 16;
  const diskGb = props.systemInfo?.available_disk_gb ?? 32;

  const isInstalled = (name: string) =>
    props.ollamaModels.some((m: any) => m.name === name || m.name.startsWith(`${name}:`));

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 640,
          background: '#FFFFFF',
          borderRadius: 20,
          border: '1px solid #E2E8F0',
          boxShadow: '0 24px 48px rgba(15, 23, 42, 0.16)',
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: '#0052FF',
                color: '#FFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Sparkles size={18} />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>Welcome to Tapfolio Intelligence</div>
              <div style={{ fontSize: 12, color: '#64748B' }}>Step {step} of 5 · Public Beta Setup</div>
            </div>
          </div>
          <button
            type="button"
            onClick={props.onComplete}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748B',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Skip Setup
          </button>
        </div>

        {/* Step 1: Privacy & Local AI */}
        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13, color: '#334155', lineHeight: 1.6 }}>
            <div style={{ padding: 14, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: '#0F172A' }}>
                <Lock size={15} color="#059669" /> Local-First AI Privacy
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12, color: '#475569' }}>
                Tapfolio Intelligence defaults to <strong>Local-Only Privacy Mode</strong> using Ollama on your Mac.
                No Hugging Face token is required, and your data is never silently sent to external cloud providers.
              </p>
            </div>
            <div style={{ padding: 14, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: '#0F172A' }}>
                <Shield size={15} color="#0052FF" /> Online vs Offline Capabilities
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12, color: '#475569' }}>
                Local AI inference and conversation history work offline once a model is downloaded. Querying live Tapfolio users,
                NFC cards, or security events requires internet connectivity and an authorized Tapfolio Admin account.
              </p>
            </div>
          </div>
        )}

        {/* Step 2: Ollama Runtime & Hardware */}
        {step === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <div style={{ padding: 14, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600 }}>Ollama Runtime ({props.ollamaEndpoint})</span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: props.ollamaRunning ? '#059669' : '#D97706',
                  }}
                >
                  {props.ollamaRunning ? 'Online' : 'Not Detected'}
                </span>
              </div>
              {!props.ollamaRunning && (
                <p style={{ margin: '8px 0 0', fontSize: 12, color: '#475569' }}>
                  Install Ollama from <strong>https://ollama.com/</strong> (or run <code>brew install ollama &amp;&amp; ollama serve</code>), then click Refresh.
                </p>
              )}
              <button
                type="button"
                onClick={props.onRefreshOllama}
                style={{
                  marginTop: 10,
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
                <RefreshCw size={12} /> Re-check Ollama
              </button>
            </div>

            <div style={{ padding: 14, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 6 }}>
                <Cpu size={14} color="#0052FF" /> Detected Hardware
              </div>
              <div>Memory: <strong>{ramGb} GB RAM</strong> · Free Disk: <strong>{diskGb} GB</strong> · Arch: <strong>{props.systemInfo?.os_arch || 'arm64'}</strong></div>
            </div>
          </div>
        )}

        {/* Step 3: Model Selection & Explicit Download */}
        {step === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
            <div style={{ color: '#475569' }}>
              Choose a hardware-compatible model. Downloads require explicit confirmation and check available disk space ({diskGb} GB free).
            </div>
            {HARDWARE_MODEL_CATALOG.map((rec) => {
              const installed = isInstalled(rec.model);
              const fitsRam = ramGb >= rec.minRamGb;
              const fitsDisk = diskGb >= rec.diskGb + 1;
              const selected = props.selectedModel === rec.model;
              return (
                <div
                  key={rec.model}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    border: selected ? '1.5px solid #0052FF' : '1px solid #E2E8F0',
                    background: selected ? '#EFF6FF' : '#FFF',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, color: '#0F172A' }}>
                      {rec.label} {installed && <span style={{ color: '#059669' }}>· Installed</span>}
                    </div>
                    <div style={{ color: '#64748B', marginTop: 2 }}>
                      {rec.diskGb} GB disk · {rec.minRamGb} GB+ RAM · Tools: {rec.toolCalling}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {installed ? (
                      <button
                        type="button"
                        onClick={() => props.onSelectModel(rec.model)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: 'none',
                          background: selected ? '#059669' : '#0052FF',
                          color: '#FFF',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        {selected ? 'Selected' : 'Use Model'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!fitsRam || !fitsDisk || props.pullState.active}
                        onClick={() => props.onPullModel(rec.model)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: '1px solid #CBD5E1',
                          background: '#FFF',
                          color: fitsRam && fitsDisk ? '#0052FF' : '#94A3B8',
                          fontSize: 12,
                          cursor: fitsRam && fitsDisk ? 'pointer' : 'not-allowed',
                        }}
                      >
                        <Download size={12} /> Download ({rec.diskGb} GB)
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {props.pullState.active && (
              <div style={{ padding: 12, borderRadius: 10, background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                  <span>Downloading {props.pullState.model} ({props.pullState.status})</span>
                  <span>{props.pullState.percent.toFixed(0)}%</span>
                </div>
                <div style={{ height: 6, background: '#DBEAFE', borderRadius: 4, marginTop: 6, overflow: 'hidden' }}>
                  <div style={{ width: `${props.pullState.percent}%`, height: '100%', background: '#0052FF' }} />
                </div>
                <button
                  type="button"
                  onClick={props.onCancelPull}
                  style={{ marginTop: 8, fontSize: 11, color: '#DC2626', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Cancel Download
                </button>
              </div>
            )}
            {props.pullState.error && (
              <div style={{ padding: 10, borderRadius: 10, background: '#FEF2F2', color: '#B91C1C' }}>
                {props.pullState.error}
              </div>
            )}
          </div>
        )}

        {/* Step 4: Test Local Inference */}
        {step === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <p style={{ margin: 0, color: '#475569', fontSize: 12 }}>
              Verify that <strong>{props.selectedModel}</strong> responds locally through Ollama.
            </p>
            <button
              type="button"
              disabled={testing}
              onClick={async () => {
                setTesting(true);
                const res = await props.onTestInference(props.selectedModel);
                setTestResult(res);
                setTesting(false);
              }}
              style={{
                alignSelf: 'flex-start',
                padding: '9px 16px',
                borderRadius: 10,
                border: 'none',
                background: '#0052FF',
                color: '#FFF',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              {testing ? 'Testing Local Inference...' : `Test ${props.selectedModel}`}
            </button>
            {testResult && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: testResult.ok ? '#ECFDF5' : '#FEF2F2',
                  color: testResult.ok ? '#065F46' : '#991B1B',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                {testResult.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                <span>{testResult.text}</span>
              </div>
            )}
          </div>
        )}

        {/* Step 5: Optional Tapfolio Admin Connection */}
        {step === 5 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12 }}>
            <div style={{ color: '#475569' }}>
              Optionally sign in with your Tapfolio administrator account (stored in macOS Keychain). You can also finish in Local-Only offline mode and connect later.
            </div>
            {props.adminConnected ? (
              <div style={{ padding: 12, borderRadius: 10, background: '#ECFDF5', color: '#065F46', fontWeight: 500 }}>
                Connected as {props.adminEmail}. Ready to launch Tapfolio Intelligence.
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setLoggingIn(true);
                  setLoginError(null);
                  const res = await props.onAdminLogin(email, password);
                  if (!res.ok) setLoginError(res.error || 'Authentication failed.');
                  setLoggingIn(false);
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <input
                  value={props.serverUrl}
                  onChange={(e) => props.onChangeServerUrl(e.target.value)}
                  placeholder="https://www.tapfolio.me or http://localhost:3000"
                  style={{ padding: 9, borderRadius: 8, border: '1px solid #CBD5E1' }}
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Admin email"
                  style={{ padding: 9, borderRadius: 8, border: '1px solid #CBD5E1' }}
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  style={{ padding: 9, borderRadius: 8, border: '1px solid #CBD5E1' }}
                />
                {loginError && <div style={{ color: '#DC2626' }}>{loginError}</div>}
                <button
                  type="submit"
                  disabled={loggingIn}
                  style={{
                    alignSelf: 'flex-start',
                    padding: '8px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#0052FF',
                    color: '#FFF',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {loggingIn ? 'Connecting...' : 'Connect & Verify Permissions'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Footer Controls */}
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid #E2E8F0' }}>
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid #CBD5E1',
              background: '#FFF',
              color: step === 1 ? '#94A3B8' : '#334155',
              fontSize: 12,
              cursor: step === 1 ? 'default' : 'pointer',
            }}
          >
            Back
          </button>
          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(5, s + 1))}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: '#0052FF',
                color: '#FFF',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              onClick={props.onComplete}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: '#059669',
                color: '#FFF',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Finish Setup
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
