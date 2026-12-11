import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { RwaLogo } from '../components/RwaLogo';
import { useAuth } from '../context/AuthContext';
import { getAppwriteServices } from '../lib/appwrite';

function SetupNotice() {
  const { config, loading } = useAuth();
  if (loading || (config && config.configured)) return null;
  return (
    <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-100">
      <p className="font-semibold text-white">Seriveri ntishoboye kuboneka kuri iyi domain</p>
      <p className="mt-1 text-xs text-amber-100/80">
        Fungura urubuga rwa RwaCinema ku murongo nyakuri wa seriveri kugira ngo winjire cyangwa wiyandikishe.
      </p>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const profile = await login(email.trim(), password);
      navigate(profile.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kwinjira ntibyakunze.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />
      <div className="mx-auto max-w-md px-4 py-14 sm:py-20">
        <SetupNotice />
        <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-7 sm:p-8">
          <RwaLogo className="mb-4" />
          <h1 className="font-display text-2xl font-extrabold text-white">Injira muri RwaCinema</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Reba filime na series zisobanuwe, cunga Wallet yawe na VIP Plans.
          </p>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-950/30 p-3.5 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-300">
                Imeyili (Email)
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="izina@gmail.com"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-300">
                  Ijambo ry&apos;ibanga (Password)
                </label>
                <Link to="/forgot-password" className="text-xs font-semibold text-[#FF5C00] hover:underline">
                  Wibagiwe ijambo ry&apos;ibanga?
                </Link>
              </div>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label={showPass ? 'Hisha password' : 'Erekana password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF5C00] px-4 py-2.5 text-sm font-extrabold uppercase text-black transition-colors hover:bg-[#FF7020] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? 'Birimo kwinjira...' : 'Injira'}</span>
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">
            Nta konti ufite?{' '}
            <Link to="/register" className="font-bold text-[#FF5C00] hover:underline">
              Fungura konti nshya
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError("Ijambo ry'ibanga rigomba kugira inyuguti nibura 8.");
      return;
    }
    setSubmitting(true);
    try {
      const profile = await register(name.trim(), email.trim(), password);
      navigate(profile.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gufungura konti ntibyakunze.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />
      <div className="mx-auto max-w-md px-4 py-14 sm:py-20">
        <SetupNotice />
        <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-7 sm:p-8">
          <RwaLogo className="mb-4" />
          <h1 className="font-display text-2xl font-extrabold text-white">Iyandikishe kuri RwaCinema</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Fungura konti yawe utangire kureba filime na series zisobanuwe mu Kinyarwanda.
          </p>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-950/30 p-3.5 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-300">
                Amazina yawe yose
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Amazina yawe"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-300">
                Imeyili (Email)
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="izina@gmail.com"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-300">
                Ijambo ry&apos;ibanga (nibura inyuguti 8)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF5C00] px-4 py-2.5 text-sm font-extrabold uppercase text-black transition-colors hover:bg-[#FF7020] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? 'Birimo gukorwa...' : 'Iyandikishe'}</span>
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">
            Usanzwe ufite konti?{' '}
            <Link to="/login" className="font-bold text-[#FF5C00] hover:underline">
              Injira hano
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { sendPasswordRecovery } = useAuth();
  const [searchParams] = useSearchParams();
  const userId = searchParams.get('userId') || '';
  const secret = searchParams.get('secret') || '';

  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    setSubmitting(true);
    try {
      await sendPasswordRecovery(email.trim());
      setStatus({ type: 'ok', msg: 'Ibaruwa yo guhindura ijambo ry’ibanga yoherejwe kuri imeyili yawe.' });
    } catch (err) {
      setStatus({ type: 'err', msg: err instanceof Error ? err.message : 'Kohereza ntibyakunze.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteReset(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    setSubmitting(true);
    try {
      const { account } = getAppwriteServices();
      if (!account) throw new Error('Serivisi ntiboneka kuri iyi domain.');
      await account.updateRecovery({ userId, secret, password: newPassword });
      setStatus({ type: 'ok', msg: 'Ijambo ry’ibanga ryahinduwe! Ubu ushobora kwinjira.' });
    } catch (err) {
      setStatus({ type: 'err', msg: err instanceof Error ? err.message : 'Token yararangiye cyangwa ntiyemewe.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />
      <div className="mx-auto max-w-md px-4 py-16 sm:py-24">
        <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-7 sm:p-8">
          <h1 className="font-display text-2xl font-extrabold text-white">
            {userId && secret ? 'Shyiraho ijambo rishya' : "Hindura ijambo ry'ibanga"}
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            {userId && secret
              ? "Andika ijambo ry'ibanga rishya rya konti yawe."
              : 'Andika imeyili yawe tukoherereze link yo gusubiza ijambo ry’ibanga.'}
          </p>

          {status && (
            <div
              className={`mt-5 flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
                status.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                  : 'border-red-500/30 bg-red-950/30 text-red-200'
              }`}
            >
              {status.type === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              )}
              <span>{status.msg}</span>
            </div>
          )}

          {userId && secret ? (
            <form onSubmit={handleCompleteReset} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300">Ijambo rishya</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#FF5C00] px-4 py-2.5 text-sm font-extrabold uppercase text-black hover:bg-[#FF7020]"
              >
                {submitting ? 'Birimo gukorwa...' : 'Emeza Ijambo Rishya'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRequestReset} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300">Imeyili (Email)</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="izina@gmail.com"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#FF5C00] px-4 py-2.5 text-sm font-extrabold uppercase text-black hover:bg-[#FF7020]"
              >
                {submitting ? 'Birimo koherezwa...' : 'Ohereza Link'}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-slate-400">
            <Link to="/login" className="font-bold text-[#FF5C00] hover:underline">
              Subira kuri Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const { refreshProfile } = useAuth();
  const [state, setState] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState('Birimo gusuzuma imeyili yawe...');

  useEffect(() => {
    const userId = searchParams.get('userId') || '';
    const secret = searchParams.get('secret') || '';
    if (!userId || !secret) {
      setState('error');
      setMessage('Amakuru yo kwemeza imeyili ntabwo yuzuye.');
      return;
    }

    (async () => {
      try {
        const { account } = getAppwriteServices();
        if (!account) throw new Error('Serivisi ntiboneka.');
        await account.updateVerification({ userId, secret });
        await refreshProfile().catch(() => {});
        setState('success');
        setMessage('Imeyili yawe yemejwe neza!');
      } catch (err) {
        setState('error');
        setMessage(err instanceof Error ? err.message : 'Link yararangiye cyangwa ntiyemewe.');
      }
    })();
  }, [searchParams, refreshProfile]);

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />
      <div className="mx-auto max-w-md px-4 py-20">
        <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-8 text-center">
          {state === 'verifying' && <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#FF5C00]" />}
          {state === 'success' && <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />}
          {state === 'error' && <AlertCircle className="mx-auto h-10 w-10 text-red-400" />}
          <h1 className="mt-4 font-display text-xl font-bold text-white">Kwemeza Imeyili</h1>
          <p className="mt-2 text-sm text-slate-400">{message}</p>
          <Link
            to="/"
            className="mt-6 inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#FF5C00] px-5 py-2 text-sm font-extrabold uppercase text-black hover:bg-[#FF7020]"
          >
            Jya Ahabanza
          </Link>
        </div>
      </div>
    </div>
  );
}
