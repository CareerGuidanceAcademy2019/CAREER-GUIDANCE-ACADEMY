'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  LogIn,
  ShieldCheck,
  GraduationCap,
  Presentation,
  Lock,
  Mail,
  AlertCircle,
  KeyRound,
  Eye,
  EyeOff,
  UserPlus,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { useCga } from '@/context/CgaContext';
import { cgaService, PORTAL_HOME, type PortalRole } from '@/services/cgaService';
import { isEmail } from '@/lib/names';

type Tab = PortalRole;

const TABS: {
  id: Tab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: string;
  title: string;
  subtitle: string;
  createHref?: string;
  createLabel?: string;
  createPrompt?: string;
}[] = [
  {
    id: 'STUDENT',
    label: 'Student',
    icon: GraduationCap,
    active: 'bg-[#0056b3] text-white shadow-md',
    title: 'Sign In to Student Portal',
    subtitle: 'Enter your registered email address and password.',
    createHref: '/register',
    createLabel: 'Register as a New Student',
    createPrompt: 'New to C.G.A?',
  },
  {
    id: 'FACULTY',
    label: 'Faculty',
    icon: Presentation,
    active: 'bg-[#ea580c] text-white shadow-md',
    title: 'Sign In to Faculty Portal',
    subtitle: 'Faculty accounts can sign in once approved by the C.G.A administrator.',
    createHref: '/register/faculty',
    createLabel: 'Register as Faculty',
    createPrompt: 'Joining the C.G.A teaching team?',
  },
  {
    id: 'ADMIN',
    label: 'Admin',
    icon: ShieldCheck,
    active: 'bg-[#0a0e2a] text-white shadow-md',
    title: 'Sign In to Admin Control Panel',
    subtitle: 'Restricted to authorised Career Guidance Academy administrators.',
  },
];

const PORTAL_PREFIX: Record<PortalRole, string> = {
  ADMIN: '/admin',
  FACULTY: '/faculty-portal',
  STUDENT: '/student',
};

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { login } = useCga();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('STUDENT');

  // Email OTP confirmation state for unconfirmed students
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpSuccess, setOtpSuccess] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const otherDeviceNotice = params.get('reason') === 'other_device'
    ? 'You were signed out because your account was used on another device.'
    : null;

  const emailConfirmedNotice = params.get('confirmed') === 'true';

  useEffect(() => {
    const t = params.get('as')?.toUpperCase();
    if (t === 'FACULTY' || t === 'ADMIN' || t === 'STUDENT') setActiveTab(t);
  }, [params]);

  const tab = TABS.find((t) => t.id === activeTab)!;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (honeypot) {
      // Bot trapped: artificial delay, generic error
      setBusy(true);
      await new Promise((r) => setTimeout(r, 600));
      setBusy(false);
      setError('Invalid email or password.');
      return;
    }

    const cleanEmail = identifier.trim().toLowerCase();
    if (!isEmail(cleanEmail)) {
      setError('Please enter a valid registered email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setBusy(true);
    const res = await login(cleanEmail, password);
    if (!res.success || !res.session) {
      setBusy(false);
      if (res.isUnconfirmed) {
        setUnconfirmedEmail(res.email || cleanEmail);
        setOtpError('');
        setOtpSuccess(false);
        setResendNotice('');
      }
      setError(res.error || 'Authentication failed.');
      return;
    }

    // Keep the selected tab honest, but allow ADMIN superuser and multi-role user (Angat Saha) to sign in from any tab
    const isMultiRoleUser = res.session.role === 'ADMIN' || res.session.email === 'angatsaha825@gmail.com';
    if (res.session.role !== activeTab && !isMultiRoleUser) {
      await cgaService.logout();
      setBusy(false);
      const actual = TABS.find((t) => t.id === res.session!.role)?.label ?? 'another';
      setError(`This is a ${actual} account. Please use the ${actual} tab to sign in.`);
      return;
    }

    const next = params.get('next') || params.get('redirect');
    // If multi-role user signs in on a specific portal tab, direct them to that portal
    const targetRole = isMultiRoleUser ? activeTab : res.session.role;
    router.push(next && next.startsWith(PORTAL_PREFIX[targetRole]) ? next : PORTAL_HOME[targetRole]);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unconfirmedEmail) return;
    setOtpError('');

    const cleanOtp = otpCode.replace(/\D/g, '').trim();
    if (cleanOtp.length < 6) {
      setOtpError('Please enter the full 6-digit confirmation code.');
      return;
    }

    setOtpBusy(true);
    try {
      const res = await cgaService.verifySignupOtp(unconfirmedEmail, cleanOtp);
      if (!res.success) {
        setOtpError(res.error || 'Invalid or expired confirmation code.');
        setOtpBusy(false);
        return;
      }

      setOtpSuccess(true);
      setOtpBusy(false);

      // If user had typed their password, automatically sign them in
      if (password) {
        const loginRes = await login(unconfirmedEmail, password);
        if (loginRes.success && loginRes.session) {
          const next = params.get('next') || params.get('redirect');
          const role = loginRes.session.role;
          router.push(next && next.startsWith(PORTAL_PREFIX[role]) ? next : PORTAL_HOME[role]);
          return;
        }
      }
    } catch {
      setOtpError('Network error during confirmation. Please try again.');
      setOtpBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || !unconfirmedEmail) return;
    setOtpError('');
    setResendNotice('');
    try {
      const res = await cgaService.resendSignupOtp(unconfirmedEmail);
      if (res.success) {
        setResendCooldown(60);
        setResendNotice('A new verification code has been dispatched to your email.');
      } else {
        setOtpError(res.error || 'Could not resend verification code.');
      }
    } catch {
      setOtpError('Error requesting new code. Please try again.');
    }
  };


  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <PublicHeader variant="auth" />

      <main className="flex-1 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
          {/* Left Branding Panel */}
          <div className="lg:col-span-5 cga-gradient-hero text-white p-8 flex flex-col justify-between">
            <div>
              <div className="bg-white w-20 h-20 rounded-full p-1.5 shadow-lg mb-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/cga-logo.webp?v=2" alt="Career Guidance Academy (C.G.A) Logo" width={80} height={80} decoding="async" className="w-full h-full object-contain" />
              </div>
              <span className="inline-block px-2.5 py-0.5 rounded bg-white/15 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                Udaipur Digital Campus
              </span>
              <h1 className="text-2xl font-extrabold mt-2 leading-snug">Career Guidance Academy (C.G.A) Portal</h1>
              <p className="text-xs text-blue-100 mt-2 leading-relaxed">
                One sign-in for students, faculty and administrators. Use your registered email address with your password.
              </p>
            </div>

            <ul className="mt-8 space-y-2.5 text-[11px] text-blue-100">
              {TABS.map((t) => (
                <li key={t.id} className="flex items-start gap-2.5 bg-white/10 border border-white/15 rounded-xl p-3">
                  <t.icon className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">{t.label}:</strong> {t.subtitle}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
            <div role="tablist" aria-label="Choose portal" className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-2xl mb-6">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  id={`login-tab-${t.id.toLowerCase()}`}
                  role="tab"
                  aria-selected={activeTab === t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setError('');
                  }}
                  className={`py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === t.id ? t.active : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <t.icon className="w-4 h-4" />
                  {t.label}
                </button>
              ))}
            </div>

            <h2 className="text-2xl font-extrabold text-[#0a0e2a]">{tab.title}</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 mb-6">{tab.subtitle}</p>

            {emailConfirmedNotice && (
              <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-300 flex items-center gap-3 text-xs font-semibold text-emerald-900 shadow-2xs">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <strong className="block text-emerald-950 font-bold">Email Confirmed Successfully!</strong>
                  <span>Your account is now activated. Please enter your password to sign in.</span>
                </div>
              </div>
            )}

            {unconfirmedEmail ? (
              <div className="space-y-5">
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2">
                  <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
                    <Mail className="w-5 h-5 text-amber-600" />
                    <span>Email Verification Required</span>
                  </div>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    Your account registration is almost complete. Please enter the 6-digit confirmation code sent to <strong className="text-amber-950">{unconfirmedEmail}</strong> to activate your account.
                  </p>
                </div>

                {otpSuccess ? (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
                    <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-emerald-900">Email Verified Successfully!</h3>
                      <p className="text-xs text-emerald-700 mt-1">
                        Your account is now activated. You can proceed directly to sign in.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUnconfirmedEmail(null)}
                      className="w-full py-3 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
                    >
                      Sign In Now →
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4" noValidate>
                    {otpError && (
                      <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-semibold text-[#dc2626]">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{otpError}</span>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        6-Digit Email OTP Code
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={8}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                          placeholder="e.g. 123456"
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tracking-widest font-bold focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                          autoComplete="one-time-code"
                          required
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={otpBusy}
                      className="w-full py-3 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] disabled:opacity-60 text-white font-bold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {otpBusy ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Verifying &amp; Signing In…</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 text-amber-300" />
                          <span>Verify Email &amp; Complete Sign In</span>
                        </>
                      )}
                    </button>

                    {resendNotice && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 text-center">
                        {resendNotice}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="text-slate-500">Didn&apos;t receive code?</span>
                      <button
                        type="button"
                        disabled={resendCooldown > 0}
                        onClick={handleResendOtp}
                        className="font-bold text-[#0056b3] hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                      >
                        {resendCooldown > 0 ? `Resend Code in ${resendCooldown}s` : 'Resend Code'}
                      </button>
                    </div>

                    <div className="pt-2 text-center border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setUnconfirmedEmail(null)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" /> Back to Password Sign In
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {/* Anti-bot honeypot field */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="login-hp">Security Verification Field</label>
                  <input
                    id="login-hp"
                    type="text"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                  />
                </div>

                {otherDeviceNotice && (
                  <div role="status" className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs font-semibold text-amber-900">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-px" />
                    <span>{otherDeviceNotice}</span>
                  </div>
                )}

                {error && (
                  <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-[#dc2626] flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-identifier"
                      type="email"
                      inputMode="email"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="student@example.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-bold text-slate-700">
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-xs font-bold text-[#0056b3] hover:underline inline-flex items-center gap-1"
                    >
                      <KeyRound className="w-3 h-3" /> Forgot Password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type={showPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                    />
                    <button
                      type="button"
                      id="login-toggle-password"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  id="login-submit-btn"
                  type="submit"
                  disabled={busy}
                  className="w-full py-3.5 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] disabled:opacity-60 text-white font-bold text-sm shadow-md inline-flex items-center justify-center gap-2 transition-all cursor-pointer mt-2"
                >
                  <LogIn className="w-4 h-4" />
                  {busy ? 'Signing in…' : `Sign In as ${tab.label}`}
                </button>
              </form>
            )}

            {tab.createHref && tab.createLabel ? (
              <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-600">
                {tab.createPrompt}{' '}
                <Link
                  id={`login-create-${tab.id.toLowerCase()}`}
                  href={
                    params.get('next')
                      ? `${tab.createHref}?next=${encodeURIComponent(params.get('next')!)}`
                      : tab.createHref
                  }
                  className="font-extrabold text-[#0056b3] hover:underline inline-flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" /> {tab.createLabel}
                </Link>
              </div>
            ) : (
              <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
                {!unconfirmedEmail && (
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5">
                    <span>Added as a new Administrator?</span>
                    <button
                      type="button"
                      onClick={() => {
                        const cleanEmail = identifier.trim().toLowerCase();
                        if (!isEmail(cleanEmail)) {
                          setError('Enter your registered administrator email address above first, then click Verify Email by OTP.');
                          return;
                        }
                        setError('');
                        setUnconfirmedEmail(cleanEmail);
                        setOtpError('');
                        setOtpSuccess(false);
                        setResendNotice('');
                      }}
                      className="font-extrabold text-[#0056b3] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Verify Email by OTP
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <PublicFooter variant="auth" />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
