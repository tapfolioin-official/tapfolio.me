'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles, ArrowLeft } from 'lucide-react';
import { ROUTES } from '@/config/routes';

function AdminLoginContent() {
  const searchParams = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

  const getSafeAdminRedirect = useCallback(() => {
    const redirectParam = searchParams.get('redirect') || '';
    if (
      redirectParam.startsWith('/admin') &&
      !redirectParam.startsWith('/admin/login')
    ) {
      return redirectParam;
    }
    return ROUTES.ADMIN.DASHBOARD;
  }, [searchParams]);

  const verifyAdminAndRedirect = useCallback(
    async (data: {
      admin?: { isAdmin?: boolean };
      user?: { isAdmin?: boolean };
    }) => {
      const isAdmin = Boolean(data?.admin?.isAdmin || data?.user?.isAdmin);
      if (!isAdmin) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
        }).catch(() => {});
        throw new Error(
          'Access denied: This account does not have Tapfolio Administrator privileges.'
        );
      }

      setStatusMessage('Administrator verified. Entering Tapfolio Admin...');
      const target = getSafeAdminRedirect();
      window.location.assign(target);
    },
    [getSafeAdminRedirect]
  );

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || googleLoading) return;
    setLoading(true);
    setError('');
    setStatusMessage('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }

      await verifyAdminAndRedirect(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(
    async (response: { credential?: string }) => {
      if (!response?.credential) {
        setError('Google Sign-In did not return a valid credential.');
        return;
      }

      setGoogleLoading(true);
      setError('');
      setStatusMessage('');

      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ idToken: response.credential }),
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(data.error || 'Google Sign-In failed.');
        }

        await verifyAdminAndRedirect(data);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
        setGoogleLoading(false);
      }
    },
    [verifyAdminAndRedirect]
  );

  const initializeGoogleGIS = useCallback(() => {
    if (
      googleClientId &&
      typeof window !== 'undefined' &&
      (window as unknown as { google?: { accounts?: { id?: any } } }).google?.accounts?.id
    ) {
      const gis = (window as unknown as { google: { accounts: { id: any } } }).google.accounts.id;
      gis.initialize({
        client_id: googleClientId,
        callback: handleGoogleCredential,
        cancel_on_tap_outside: true,
      });

      const btnElement = document.getElementById('admin-google-signin-btn');
      if (btnElement) {
        btnElement.innerHTML = '';
        gis.renderButton(btnElement, {
          theme: 'outline',
          size: 'large',
          width: btnElement.offsetWidth || 360,
          text: 'continue_with',
          shape: 'pill',
        });
      }
    }
  }, [googleClientId, handleGoogleCredential]);

  useEffect(() => {
    initializeGoogleGIS();
  }, [initializeGoogleGIS]);

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col justify-center items-center px-4 py-10">
      {googleClientId && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={initializeGoogleGIS}
        />
      )}

      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-12 h-12 rounded-2xl bg-[#0052ff] text-white flex items-center justify-center shadow-lg shadow-blue-500/20 mb-3">
            <Sparkles size={22} />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-100 text-[#0052ff] text-xs font-semibold mb-2">
            <ShieldCheck size={13} />
            <span>Tapfolio Admin Console</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Administrator Sign In
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Sign in with an authorized Tapfolio administrator account.
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-6 sm:p-7">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700"
            >
              {statusMessage}
            </div>
          )}

          {/* Google Sign-In */}
          {googleClientId ? (
            <div className="mb-5">
              <div
                id="admin-google-signin-btn"
                className="w-full flex justify-center min-h-[42px]"
              />
              {googleLoading && (
                <p className="text-center text-xs text-slate-500 mt-2">
                  Verifying Google administrator credentials...
                </p>
              )}
            </div>
          ) : (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              Google Sign-In is unavailable (`NEXT_PUBLIC_GOOGLE_CLIENT_ID` not configured).
            </div>
          )}

          <div className="relative flex items-center my-5">
            <div className="flex-grow border-t border-slate-200" />
            <span className="mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              or with email
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Email & Password Form */}
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Administrator Email
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@tapfolio.me"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0052ff] focus:ring-2 focus:ring-blue-500/15 transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0052ff] focus:ring-2 focus:ring-blue-500/15 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0052ff] hover:bg-blue-700 text-white text-sm font-semibold shadow-sm shadow-blue-500/20 disabled:opacity-60 transition cursor-pointer"
            >
              {loading ? 'Verifying Administrator...' : 'Sign In to Admin Panel'}
            </button>
          </form>
        </div>

        {/* Footer links */}
        <div className="mt-5 flex items-center justify-between text-xs text-slate-500 px-1">
          <Link
            href={ROUTES.LOGIN}
            className="inline-flex items-center gap-1 hover:text-slate-800 transition"
          >
            <ArrowLeft size={13} />
            <span>Standard User Login</span>
          </Link>
          <span>RBAC &amp; Session Revocation Protected</span>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center text-sm text-slate-500">
          Loading Tapfolio Admin Sign In...
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}
